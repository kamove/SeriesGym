import { CIRCUMFERENCE } from './config.js';
import { createTimer } from './core/timer.js';
import { createWorkout } from './core/workout.js';
import { createSessionTracker } from './core/session-tracker.js';
import {
  clampDuration,
  clampRestSeconds,
  clampSeriesCount,
  clampVolume,
  nextTheme,
} from './core/settings.js';
import { loadSavedState, saveState } from './storage/settings-store.js';
import { loadSession, saveSession } from './storage/session-store.js';
import {
  addSession,
  clearHistory,
  exportHistory,
  importHistory,
  listSessions,
} from './storage/history-store.js';
import { initAudio, playChime } from './platform/audio.js';
import { vibrate } from './platform/haptics.js';
import { requestWakeLock, releaseWakeLock } from './platform/wake-lock.js';
import {
  notificationPermission,
  notify,
  requestNotificationPermission,
  supportsNotifications,
} from './platform/notifications.js';
import { registerServiceWorker, activateUpdate } from './pwa/register-sw.js';
import * as ui from './ui/render.js';
import { renderHistory as renderHistoryView, setHistoryStatus } from './ui/history-view.js';

const els = {};
const colorScheme = window.matchMedia('(prefers-color-scheme: dark)');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let state = null;
let timer = null;
let workout = null;
let tracker = null;
let history = [];
let frameId = null;
let lastSecond = null;
let lastRunning = null;
let lastPhaseKey = null;
let lastCountdownSecond = null;
let toastTimeout = null;
let undoSnapshot = null;
let clearHistoryArmed = false;
let clearHistoryTimer = null;
let historyStatusTimer = null;
let endTimeout = null;
let swRegistration = null;

function syncView(force = false) {
  const seconds = Math.ceil(timer.remainingMs / 1000);
  const isRunning = timer.running;
  const phase = workout.phase;

  state.phase = phase;
  state.seriesIndex = workout.seriesIndex;
  state.seriesCount = workout.config.seriesCount;
  state.completed = workout.completed;
  state.totalTime = timer.totalMs / 1000;
  state.timeLeft = seconds;
  state.isRunning = isRunning;

  const displayChanged = force || seconds !== lastSecond || isRunning !== lastRunning;
  if (displayChanged) {
    lastSecond = seconds;
    lastRunning = isRunning;
    ui.updateDisplay(els, state);
    ui.setRunningVisual(els, isRunning);
  }

  const phaseKey = `${phase}|${state.seriesIndex}|${state.seriesCount}`;
  if (force || phaseKey !== lastPhaseKey) {
    lastPhaseKey = phaseKey;
    ui.updatePhase(els, state);
  }

  if (!reducedMotion.matches || displayChanged) {
    ui.updateProgress(els, timer.ratio);
  }

  if (phase === 'countdown' && seconds > 0 && seconds !== lastCountdownSecond) {
    lastCountdownSecond = seconds;
    if (state.sound) playChime('countdown', state.volume);
  } else if (phase !== 'countdown') {
    lastCountdownSecond = null;
  }
}

function applyTheme() {
  ui.updateTheme(els, state, colorScheme.matches);
}

function updateSettingsHint() {
  const pending = workout.phase === 'work' && timer.totalMs !== workout.config.workMs;
  ui.updateSettingsHint(els, pending);
}

function scheduleFrame() {
  if (frameId === null) {
    frameId = requestAnimationFrame(frameLoop);
  }
}

function cancelFrame() {
  if (frameId !== null) {
    cancelAnimationFrame(frameId);
    frameId = null;
  }
}

function clearEndAlarm() {
  if (endTimeout !== null) {
    clearTimeout(endTimeout);
    endTimeout = null;
  }
}

function handleEndAlarm() {
  endTimeout = null;
  if (!timer.running) return;

  const result = workout.tick();
  if (result.justEnded) {
    afterTransition(result.events);
  } else if (timer.running) {
    scheduleEndAlarm();
  }
}

function scheduleEndAlarm() {
  clearEndAlarm();
  if (!timer.running) return;

  const delay = Math.max(0, timer.remainingMs) + 50;
  endTimeout = setTimeout(handleEndAlarm, Math.min(delay, 2_147_000_000));
}

function showToast(message, { duration = 2500, undo = false } = {}) {
  clearTimeout(toastTimeout);
  if (!undo) undoSnapshot = null;
  ui.showToast(els, message, { undo });
  toastTimeout = setTimeout(() => {
    ui.hideToast(els);
    if (undo) undoSnapshot = null;
  }, duration);
}

function clearUndo() {
  undoSnapshot = null;
  clearTimeout(toastTimeout);
  ui.hideToast(els);
}

function hasRestStarted(events) {
  return events.some((event) => event.type === 'rest-start');
}

function restSeconds() {
  return Math.round(workout.config.restMs / 1000);
}

function maybeNotify(title, body) {
  if (!state.notify) return;
  if (document.visibilityState !== 'hidden') return;
  notify(title, body);
}

function announcementFor(events) {
  const complete = events.find((event) => event.type === 'workout-complete');
  if (complete) {
    return `Entrenamiento completado. ${workout.config.seriesCount} series.`;
  }

  const restEnd = events.find((event) => event.type === 'rest-end');
  if (restEnd) {
    if (restEnd.skipped) {
      return `Descanso saltado. Empieza la serie ${restEnd.nextSeries}.`;
    }
    return restEnd.autoStarted
      ? `Descanso terminado. Empieza la serie ${restEnd.nextSeries}.`
      : `Descanso terminado. Toca para empezar la serie ${restEnd.nextSeries}.`;
  }

  const series = events.find((event) => event.type === 'series-complete');
  if (series) {
    return hasRestStarted(events)
      ? `Serie ${series.seriesIndex} completada. Descanso de ${restSeconds()} segundos.`
      : `Serie ${series.seriesIndex} completada. Prepara la serie ${workout.seriesIndex}.`;
  }

  const marked = events.find((event) => event.type === 'series-marked');
  if (marked) {
    return hasRestStarted(events)
      ? `Serie ${marked.seriesIndex} completada. Descanso de ${restSeconds()} segundos.`
      : `Serie ${marked.seriesIndex} completada.`;
  }

  const unmarked = events.find((event) => event.type === 'series-unmarked');
  if (unmarked) {
    return `Serie ${unmarked.seriesIndex} pendiente.`;
  }

  const countdown = events.find((event) => event.type === 'countdown-start');
  if (countdown) {
    return `Cuenta atrás para la serie ${countdown.seriesIndex}.`;
  }

  return '';
}

function persistSession() {
  saveSession(workout, tracker);
}

function recordSession(record) {
  history = [record, ...history.filter((session) => session.id !== record.id)];
  addSession(record).catch(() => {});
  if (els.historyDialog && els.historyDialog.open) renderHistory();
}

function trackEvents(events) {
  for (const event of events) {
    if (event.type === 'countdown-start') {
      tracker.beginSession();
    } else if (event.type === 'work-start') {
      tracker.beginSession();
      tracker.beginSeries(event.seriesIndex);
    } else if (event.type === 'resumed' && workout.phase === 'work' && timer.running) {
      tracker.beginSession();
      tracker.beginSeries(workout.seriesIndex);
    } else if (event.type === 'series-complete' || event.type === 'series-marked') {
      tracker.endSeries(event.seriesIndex);
    } else if (event.type === 'series-unmarked') {
      tracker.removeSeries(event.seriesIndex);
    } else if (event.type === 'workout-complete') {
      const record = tracker.finish(workout);
      tracker.clear();
      if (record) recordSession(record);
    } else if (event.type === 'reset') {
      tracker.clear();
    }
  }
}

function handleEvents(events, { silent = false } = {}) {
  trackEvents(events);

  for (const event of events) {
    switch (event.type) {
      case 'series-complete': {
        if (event.allDone) break;
        if (!silent) {
          if (state.sound) playChime('set', state.volume);
          vibrate();
        }
        if (!hasRestStarted(events)) {
          ui.showModal(els, {
            title: `¡Serie ${event.seriesIndex} completada!`,
            message: `Prepara la serie ${workout.seriesIndex}.`,
          });
        }

        if (hasRestStarted(events)) {
          maybeNotify(
            `Serie ${event.seriesIndex} completada`,
            `Descanso de ${restSeconds()} segundos`,
          );
        } else {
          maybeNotify(
            `Serie ${event.seriesIndex} completada`,
            `Prepara la serie ${workout.seriesIndex}`,
          );
        }
        break;
      }
      case 'rest-end': {
        if (!silent && state.sound) playChime('rest', state.volume);
        if (event.autoStarted) {
          showToast(event.skipped ? 'Descanso saltado' : 'Descanso terminado');
        } else if (event.nextSeries) {
          ui.showModal(els, {
            title: 'Descanso terminado',
            message: `Toca para empezar la serie ${event.nextSeries}.`,
          });
        }

        if (event.nextSeries) {
          maybeNotify(
            'Descanso terminado',
            event.autoStarted
              ? `Empieza la serie ${event.nextSeries}`
              : `Toca para empezar la serie ${event.nextSeries}`,
          );
        }
        break;
      }
      case 'workout-complete': {
        if (!silent) {
          if (state.sound) playChime('complete', state.volume);
          vibrate();
        }
        ui.showModal(els, {
          title: '¡Entrenamiento completado!',
          message: `Has completado las ${workout.config.seriesCount} series.`,
        });
        maybeNotify(
          '¡Entrenamiento completado!',
          `Has completado ${workout.config.seriesCount} series`,
        );
        break;
      }
      default:
        break;
    }
  }

  const message = announcementFor(events);
  if (message) ui.announce(els, message);
}

function afterTransition(events, { silent = false, renderSeries = true } = {}) {
  handleEvents(events, { silent });
  if (renderSeries) {
    ui.renderSeries(els, state);
  } else {
    ui.updateSeriesInfo(els, state);
  }
  syncView(true);
  persistSession();
  updateSettingsHint();

  if (timer.running) {
    requestWakeLock();
    scheduleFrame();
    scheduleEndAlarm();
  } else {
    releaseWakeLock();
    cancelFrame();
    clearEndAlarm();
  }
}

function frameLoop() {
  frameId = null;
  const result = workout.tick();

  if (result.justEnded) {
    afterTransition(result.events);
    return;
  }

  syncView();
  if (timer.running) scheduleFrame();
}

function startTimer() {
  clearUndo();
  closeSettingsIfOpen();
  const events = workout.start();
  if (!timer.running) return;

  initAudio();
  afterTransition(events);
}

function pauseTimer() {
  workout.pause();
  cancelFrame();
  clearEndAlarm();
  releaseWakeLock();
  syncView(true);
  persistSession();
}

function handleTimerClick() {
  if (timer.running) {
    pauseTimer();
  } else {
    startTimer();
  }
}

function skipPhase() {
  clearUndo();
  closeSettingsIfOpen();
  const events = workout.skip();
  afterTransition(events);
}

function resetAll() {
  clearUndo();
  cancelFrame();
  undoSnapshot = workout.snapshot();
  afterTransition(workout.reset(), { silent: true });
  saveState(state);
  showToast('Entrenamiento reiniciado', { duration: 5000, undo: true });
}

function undoReset() {
  if (!undoSnapshot) return;
  clearTimeout(toastTimeout);
  workout.restore(undoSnapshot);
  undoSnapshot = null;
  ui.hideToast(els);
  ui.renderSeries(els, state);
  syncView(true);
  persistSession();
  saveState(state);
  updateSettingsHint();
  ui.announce(els, 'Reinicio deshecho.');
  els.timer.focus();

  if (timer.running) {
    requestWakeLock();
    scheduleFrame();
    scheduleEndAlarm();
  } else {
    releaseWakeLock();
    clearEndAlarm();
  }
}

function handleSerieClick(button) {
  clearUndo();
  closeSettingsIfOpen();
  const number = Number(button.dataset.serie);
  const events = workout.markSeries(number);
  const completed = workout.completed.has(number);

  button.classList.toggle('completed', completed);
  button.setAttribute('aria-pressed', String(completed));
  button.setAttribute('aria-label', `Serie ${number}`);

  afterTransition(events, { renderSeries: false });
  saveState(state);
}

function renderHistory() {
  renderHistoryView(els, history);
}

function mergeHistory(stored) {
  const known = new Set(history.map((session) => session.id));
  history = [...history, ...stored.filter((session) => !known.has(session.id))].sort(
    (a, b) => b.startedAt - a.startedAt,
  );
}

function showHistoryStatus(message) {
  setHistoryStatus(els, message);
  clearTimeout(historyStatusTimer);
  historyStatusTimer = setTimeout(() => setHistoryStatus(els, ''), 4000);
}

async function openHistory() {
  renderHistory();
  if (!els.historyDialog.open) {
    els.historyDialog.showModal();
    ui.syncModalOpenClass();
  }
  els.historyClose.focus();

  try {
    mergeHistory(await listSessions());
  } catch (error) {
    // Se mantiene lo que haya en memoria.
  }
  renderHistory();
}

function closeHistory() {
  if (els.historyDialog.open) els.historyDialog.close();
  ui.syncModalOpenClass();
}

async function exportHistoryFile() {
  try {
    const payload = await exportHistory();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `seriesgym-historial-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showHistoryStatus(`Exportadas ${payload.sessions.length} sesiones.`);
  } catch (error) {
    showHistoryStatus('No se pudo exportar el historial.');
  }
}

async function handleImportFile() {
  const file = els.importFile.files && els.importFile.files[0];
  if (!file) return;

  try {
    const payload = JSON.parse(await file.text());
    const result = await importHistory(payload);
    history = await listSessions();
    renderHistory();
    showHistoryStatus(
      result.added > 0 ? `Importadas ${result.added} sesiones.` : 'No había sesiones nuevas.',
    );
  } catch (error) {
    showHistoryStatus('El archivo no es un historial válido.');
  } finally {
    els.importFile.value = '';
  }
}

function resetClearHistoryButton() {
  clearHistoryArmed = false;
  clearTimeout(clearHistoryTimer);
  els.clearHistoryBtn.textContent = 'Borrar historial';
}

function handleClearHistory() {
  if (!clearHistoryArmed) {
    clearHistoryArmed = true;
    els.clearHistoryBtn.textContent = '¿Seguro? Pulsa otra vez';
    clearHistoryTimer = setTimeout(resetClearHistoryButton, 4000);
    return;
  }

  resetClearHistoryButton();
  clearHistory()
    .then(() => {
      history = [];
      renderHistory();
      showHistoryStatus('Historial borrado.');
    })
    .catch(() => showHistoryStatus('No se pudo borrar el historial.'));
}

function initHistory() {
  listSessions()
    .then((sessions) => {
      mergeHistory(sessions);
      if (els.historyDialog.open) renderHistory();
    })
    .catch(() => {});
}

function cycleTheme() {
  state.theme = nextTheme(state.theme);
  applyTheme();
  saveState(state);
}

function openSettings() {
  els.settingsBtn.setAttribute('aria-expanded', 'true');
  els.settingsPanel.inert = false;
  els.settingsPanel.classList.add('open');
  els.durationInput.focus();
}

function closeSettings() {
  els.settingsBtn.setAttribute('aria-expanded', 'false');
  els.settingsPanel.classList.remove('open');
  els.settingsPanel.inert = true;
}

function closeSettingsIfOpen() {
  if (els.settingsPanel.classList.contains('open')) closeSettings();
}

function toggleSettings() {
  if (els.settingsPanel.classList.contains('open')) {
    closeSettings();
  } else {
    openSettings();
  }
}

function applySettings() {
  const previousVolume = state.volume;
  const previousSound = state.sound;

  const config = {
    workMs: clampDuration(els.durationInput.value, state.duration) * 60000,
    restMs: clampRestSeconds(els.restInput.value, state.restSeconds) * 1000,
    seriesCount: clampSeriesCount(els.seriesInput.value, state.seriesCount),
    restEnabled: els.restToggle.checked,
    autoAdvance: els.autoAdvanceToggle.checked,
    countdownEnabled: els.countdownToggle.checked,
  };
  const newVolume = clampVolume(Number(els.volumeInput.value) / 100, state.volume);
  const newSound = els.soundToggle.checked;

  state.duration = config.workMs / 60000;
  state.restSeconds = config.restMs / 1000;
  state.seriesCount = config.seriesCount;
  state.restEnabled = config.restEnabled;
  state.autoAdvance = config.autoAdvance;
  state.countdownEnabled = config.countdownEnabled;
  state.volume = newVolume;
  state.sound = newSound;

  workout.setConfig(config);
  ui.renderSeries(els, state);

  if (newSound && (!previousSound || newVolume !== previousVolume)) {
    initAudio();
    playChime('set', newVolume);
  }

  syncView(true);
  ui.syncSettingsUI(els, state);
  updateSettingsHint();
  saveState(state);
  persistSession();
}

function toggleSound() {
  state.sound = !state.sound;
  ui.syncSettingsUI(els, state);
  saveState(state);

  if (state.sound) {
    initAudio();
    playChime('set', state.volume);
  }
}

async function handleNotifyToggle() {
  if (!els.notifyToggle.checked) {
    state.notify = false;
    saveState(state);
    return;
  }

  const granted = await requestNotificationPermission();
  state.notify = granted;
  els.notifyToggle.checked = granted;

  if (!granted) {
    showToast('No se concedió permiso para los avisos');
  }
  saveState(state);
}

function setupPwa() {
  registerServiceWorker({
    onUpdateReady: (registration) => {
      swRegistration = registration;
      els.updateBanner.hidden = false;
    },
  });
}

function resync() {
  if (!workout) return;

  if (!timer.running) {
    syncView(true);
    return;
  }

  const result = workout.tick();
  if (result.justEnded) {
    afterTransition(result.events);
    return;
  }

  syncView(true);
  requestWakeLock();
  scheduleFrame();
  scheduleEndAlarm();
}

function onVisibilityChange() {
  if (document.visibilityState === 'visible') {
    resync();
  } else {
    persistSession();
    // El sistema puede liberar el wake lock al ocultar la página; se vuelve a
    // pedir al regresar (resync).
  }
}

function onKeyDown(event) {
  if (event.key === 'Escape') {
    if (els.modal.open) {
      closeModal();
      return;
    }
    if (els.settingsPanel.classList.contains('open')) {
      closeSettings();
      els.settingsBtn.focus();
      return;
    }
  }

  if (els.modal.open || els.historyDialog.open || els.settingsPanel.classList.contains('open')) {
    return;
  }
  if (event.metaKey || event.ctrlKey || event.altKey) return;

  const tag = event.target.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

  if (event.key === ' ' || event.key === 'Spacebar' || event.key === 'Space') {
    if (tag === 'BUTTON') return;
    event.preventDefault();
    handleTimerClick();
    return;
  }

  if (event.key === 'r' || event.key === 'R') {
    event.preventDefault();
    resetAll();
    return;
  }

  if ((event.key === 's' || event.key === 'S') && workout.canSkip) {
    event.preventDefault();
    skipPhase();
  }
}

function closeModal() {
  ui.hideModal(els);
}

function bindEvents() {
  els.timer.addEventListener('click', handleTimerClick);
  els.resetBtn.addEventListener('click', resetAll);
  els.skipBtn.addEventListener('click', skipPhase);
  els.undoBtn.addEventListener('click', undoReset);
  els.themeBtn.addEventListener('click', cycleTheme);
  els.settingsBtn.addEventListener('click', toggleSettings);
  els.soundBtn.addEventListener('click', toggleSound);
  els.notifyToggle.addEventListener('change', handleNotifyToggle);
  els.reloadBtn.addEventListener('click', () => {
    if (swRegistration) activateUpdate(swRegistration);
  });
  els.modalClose.addEventListener('click', closeModal);
  els.modal.addEventListener('click', (event) => {
    if (event.target === els.modal) closeModal();
  });
  els.modal.addEventListener('close', () => {
    ui.syncModalOpenClass();
  });
  els.historyBtn.addEventListener('click', openHistory);
  els.historyClose.addEventListener('click', closeHistory);
  els.historyDialog.addEventListener('click', (event) => {
    if (event.target === els.historyDialog) closeHistory();
  });
  els.historyDialog.addEventListener('close', () => {
    ui.syncModalOpenClass();
    resetClearHistoryButton();
  });
  els.exportBtn.addEventListener('click', exportHistoryFile);
  els.importBtn.addEventListener('click', () => els.importFile.click());
  els.importFile.addEventListener('change', handleImportFile);
  els.clearHistoryBtn.addEventListener('click', handleClearHistory);
  document.addEventListener('click', (event) => {
    if (!els.settingsPanel.classList.contains('open')) return;
    if (els.settingsPanel.contains(event.target) || els.settingsBtn.contains(event.target)) return;
    closeSettings();
  });
  for (const input of [
    els.durationInput,
    els.seriesInput,
    els.restInput,
    els.restToggle,
    els.autoAdvanceToggle,
    els.countdownToggle,
    els.soundToggle,
  ]) {
    input.addEventListener('change', applySettings);
  }
  els.volumeInput.addEventListener('input', () => {
    ui.updateVolumeLabel(els, Number(els.volumeInput.value));
  });
  els.volumeInput.addEventListener('change', applySettings);
  els.series.addEventListener('click', (event) => {
    const button = event.target.closest('.serie-btn');
    if (button && els.series.contains(button)) handleSerieClick(button);
  });
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pageshow', resync);
  colorScheme.addEventListener('change', () => {
    if (state && state.theme === 'auto') applyTheme();
  });
}

function cacheElements() {
  els.timer = document.getElementById('timer');
  els.resetBtn = document.getElementById('resetBtn');
  els.skipBtn = document.getElementById('skipBtn');
  els.themeBtn = document.getElementById('themeBtn');
  els.settingsBtn = document.getElementById('settingsBtn');
  els.settingsPanel = document.getElementById('settingsPanel');
  els.durationInput = document.getElementById('durationInput');
  els.seriesInput = document.getElementById('seriesInput');
  els.restInput = document.getElementById('restInput');
  els.restToggle = document.getElementById('restToggle');
  els.autoAdvanceToggle = document.getElementById('autoAdvanceToggle');
  els.countdownToggle = document.getElementById('countdownToggle');
  els.notifyToggle = document.getElementById('notifyToggle');
  els.soundToggle = document.getElementById('soundToggle');
  els.volumeInput = document.getElementById('volumeInput');
  els.volumeValue = document.getElementById('volumeValue');
  els.settingsHint = document.getElementById('settingsHint');
  els.soundBtn = document.getElementById('soundBtn');
  els.modal = document.getElementById('modal');
  els.modalTitle = document.getElementById('modalTitle');
  els.modalMsg = document.getElementById('modalMsg');
  els.modalClose = document.getElementById('modalClose');
  els.liveRegion = document.getElementById('liveRegion');
  els.toast = document.getElementById('toast');
  els.toastMsg = document.getElementById('toastMsg');
  els.undoBtn = document.getElementById('undoBtn');
  els.series = document.getElementById('seriesButtons');
  els.seriesInfo = document.getElementById('seriesInfo');
  els.phaseBadge = document.getElementById('phaseBadge');
  els.progressFill = document.getElementById('progressFill');
  els.historyBtn = document.getElementById('historyBtn');
  els.historyDialog = document.getElementById('historyDialog');
  els.historyClose = document.getElementById('historyClose');
  els.statToday = document.getElementById('statToday');
  els.statStreak = document.getElementById('statStreak');
  els.statWeek = document.getElementById('statWeek');
  els.chart = document.getElementById('chart');
  els.historySummary = document.getElementById('historySummary');
  els.historyStatus = document.getElementById('historyStatus');
  els.historyEmpty = document.getElementById('historyEmpty');
  els.historyList = document.getElementById('historyList');
  els.exportBtn = document.getElementById('exportBtn');
  els.importBtn = document.getElementById('importBtn');
  els.clearHistoryBtn = document.getElementById('clearHistoryBtn');
  els.importFile = document.getElementById('importFile');
  els.updateBanner = document.getElementById('updateBanner');
  els.reloadBtn = document.getElementById('reloadBtn');
}

function init() {
  cacheElements();
  els.progressFill.setAttribute('stroke-dasharray', CIRCUMFERENCE);

  const saved = loadSavedState();
  state = {
    duration: saved.duration,
    seriesCount: saved.seriesCount,
    restEnabled: saved.restEnabled,
    restSeconds: saved.restSeconds,
    autoAdvance: saved.autoAdvance,
    countdownEnabled: saved.countdownEnabled,
    notify: saved.notify && notificationPermission() === 'granted',
    sound: saved.sound,
    volume: saved.volume,
    theme: saved.theme,
    completed: new Set(saved.completed),
    totalTime: saved.duration * 60,
    timeLeft: saved.duration * 60,
    isRunning: false,
    phase: 'idle',
    seriesIndex: 0,
  };

  timer = createTimer(() => Date.now());
  tracker = createSessionTracker(() => Date.now());
  const config = {
    workMs: state.duration * 60000,
    restMs: state.restSeconds * 1000,
    seriesCount: state.seriesCount,
    restEnabled: state.restEnabled,
    autoAdvance: state.autoAdvance,
    countdownEnabled: state.countdownEnabled,
  };
  workout = createWorkout({ timer, config });

  const restored = loadSession();
  if (restored) {
    // Las sesiones antiguas no guardaban las series completadas: se recuperan
    // de los ajustes para no perder el progreso al actualizar.
    workout.restore({ ...restored, completed: restored.completed ?? saved.completed });
    // Si la sesión quedó en reposo, adopta la duración actual de los ajustes.
    workout.setConfig(config);
    tracker.restore(restored.log);
  }

  applyTheme();
  els.notifyToggle.disabled = !supportsNotifications();
  ui.syncSettingsUI(els, state);
  syncView(true);
  ui.renderSeries(els, state);
  updateSettingsHint();
  bindEvents();
  initHistory();
  setupPwa();

  if (!restored) return;

  // Procesa lo que ocurrió mientras la app estaba cerrada (una sola vez).
  const result = workout.tick();
  afterTransition(result.events, { silent: true });
}

init();
