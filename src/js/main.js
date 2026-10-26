import { CIRCUMFERENCE } from './config.js';
import { createTimer } from './core/timer.js';
import {
  clampDuration,
  clampSeriesCount,
  clampVolume,
  nextTheme,
} from './core/settings.js';
import { loadSavedState, saveState } from './storage/settings-store.js';
import { loadSession, saveSession } from './storage/session-store.js';
import { initAudio, playChime } from './platform/audio.js';
import { vibrate } from './platform/haptics.js';
import * as ui from './ui/render.js';

const els = {};
const colorScheme = window.matchMedia('(prefers-color-scheme: dark)');
let state = null;
let timer = null;
let frameId = null;
let lastSecond = null;
let lastRunning = null;

function syncView(force = false) {
  const seconds = Math.ceil(timer.remainingMs / 1000);
  const isRunning = timer.running;

  state.totalTime = timer.totalMs / 1000;
  state.timeLeft = seconds;
  state.isRunning = isRunning;

  if (force || seconds !== lastSecond || isRunning !== lastRunning) {
    lastSecond = seconds;
    lastRunning = isRunning;
    ui.updateDisplay(els, state);
    ui.setRunningVisual(els, isRunning);
  }

  ui.updateProgress(els, timer.ratio);
}

function applyTheme() {
  ui.updateTheme(els, state, colorScheme.matches);
}

function hasProgress() {
  return (
    timer.running ||
    state.completed.size > 0 ||
    timer.remainingMs < timer.totalMs ||
    timer.remainingMs <= 0
  );
}

function updateSettingsHint() {
  const pending = state.duration * 60000 !== timer.totalMs;
  ui.updateSettingsHint(els, pending && hasProgress());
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

function frameLoop() {
  frameId = null;
  const result = timer.tick();
  if (result.justEnded) {
    handleEnd();
    return;
  }
  syncView();
  if (timer.running) scheduleFrame();
}

function startTimer() {
  if (!timer.start()) return;
  initAudio();
  syncView(true);
  saveSession(timer);
  updateSettingsHint();
  scheduleFrame();
}

function pauseTimer() {
  if (!timer.running) return;
  timer.pause();
  cancelFrame();
  syncView(true);
  saveSession(timer);
  updateSettingsHint();
}

function resetTimerToSettings() {
  timer.setDuration(state.duration * 60000);
  cancelFrame();
  syncView(true);
  saveSession(timer);
  updateSettingsHint();
}

function handleEnd({ restored = false } = {}) {
  lastSecond = 0;
  lastRunning = false;
  state.timeLeft = 0;
  state.isRunning = false;
  ui.updateDisplay(els, state);
  ui.updateProgress(els, 0);
  ui.setRunningVisual(els, false);

  if (!restored) {
    if (state.sound) playChime('set', state.volume);
    vibrate();
  }

  ui.showModal(els);

  if (restored) {
    // El aviso ya se ha mostrado: se deja el temporizador listo para repetir
    // y se persiste para no volver a avisar en la siguiente recarga.
    resetTimerToSettings();
  } else {
    saveSession(timer);
  }
}

function closeModal() {
  ui.hideModal(els);
  if (timer.remainingMs <= 0) {
    resetTimerToSettings();
  }
}

function resetAll() {
  cancelFrame();
  timer.setDuration(state.duration * 60000);
  state.completed.clear();
  ui.renderSeries(els, state);
  syncView(true);
  saveSession(timer);
  updateSettingsHint();
  saveState(state);
}

function handleTimerClick() {
  if (timer.running) {
    pauseTimer();
  } else {
    startTimer();
  }
}

function handleSerieClick(button) {
  const number = Number(button.dataset.serie);

  if (state.completed.has(number)) {
    state.completed.delete(number);
    button.classList.remove('completed');
    resetTimerToSettings();
  } else {
    state.completed.add(number);
    button.classList.add('completed');
    timer.setDuration(state.duration * 60000);
    startTimer();
  }

  button.setAttribute(
    'aria-label',
    `Serie ${number} ${state.completed.has(number) ? 'completada' : 'pendiente'}`,
  );
  ui.updateSeriesInfo(els, state);
  saveState(state);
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

function toggleSettings() {
  if (els.settingsPanel.classList.contains('open')) {
    closeSettings();
  } else {
    openSettings();
  }
}

function applySettings() {
  const previousDuration = state.duration;
  const previousCount = state.seriesCount;
  const previousVolume = state.volume;
  const previousSound = state.sound;

  const newDuration = clampDuration(els.durationInput.value, state.duration);
  const newCount = clampSeriesCount(els.seriesInput.value, state.seriesCount);
  const newVolume = clampVolume(Number(els.volumeInput.value) / 100, state.volume);
  const newSound = els.soundToggle.checked;

  state.duration = newDuration;
  state.volume = newVolume;
  state.sound = newSound;

  if (newCount !== previousCount) {
    state.seriesCount = newCount;
    for (const number of [...state.completed]) {
      if (number > newCount) state.completed.delete(number);
    }
    ui.renderSeries(els, state);
  }

  // La duración no se aplica en caliente si hay una sesión en curso: se usará
  // al empezar la próxima serie, sin resetear el tiempo que está corriendo.
  if (newDuration !== previousDuration && !hasProgress()) {
    timer.setDuration(newDuration * 60000);
    cancelFrame();
    syncView(true);
    saveSession(timer);
  }

  if (newSound && (!previousSound || newVolume !== previousVolume)) {
    initAudio();
    playChime('set', newVolume);
  }

  ui.syncSettingsUI(els, state);
  updateSettingsHint();
  saveState(state);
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

function resync() {
  if (!timer) return;

  if (!timer.running) {
    syncView(true);
    return;
  }

  const result = timer.tick();
  if (result.justEnded) {
    handleEnd();
    return;
  }

  syncView(true);
  scheduleFrame();
}

function onVisibilityChange() {
  if (document.visibilityState === 'visible') {
    resync();
  } else {
    saveSession(timer);
  }
}

function onKeyDown(event) {
  if (event.key === 'Escape') {
    if (els.modal.classList.contains('open')) {
      closeModal();
      return;
    }
    if (els.settingsPanel.classList.contains('open')) {
      closeSettings();
      els.settingsBtn.focus();
      return;
    }
  }
  if (event.key === ' ' || event.key === 'Spacebar' || event.key === 'Space') {
    if (event.target.tagName === 'INPUT') return;
    event.preventDefault();
    handleTimerClick();
  }
}

function bindEvents() {
  els.timer.addEventListener('click', handleTimerClick);
  els.resetBtn.addEventListener('click', resetAll);
  els.themeBtn.addEventListener('click', cycleTheme);
  els.settingsBtn.addEventListener('click', toggleSettings);
  els.soundBtn.addEventListener('click', toggleSound);
  els.modalClose.addEventListener('click', closeModal);
  els.modal.addEventListener('click', (event) => {
    if (event.target === els.modal) closeModal();
  });
  document.addEventListener('click', (event) => {
    if (!els.settingsPanel.classList.contains('open')) return;
    if (els.settingsPanel.contains(event.target) || els.settingsBtn.contains(event.target)) return;
    closeSettings();
  });
  els.durationInput.addEventListener('change', applySettings);
  els.seriesInput.addEventListener('change', applySettings);
  els.soundToggle.addEventListener('change', applySettings);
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
  els.themeBtn = document.getElementById('themeBtn');
  els.settingsBtn = document.getElementById('settingsBtn');
  els.settingsPanel = document.getElementById('settingsPanel');
  els.durationInput = document.getElementById('durationInput');
  els.seriesInput = document.getElementById('seriesInput');
  els.soundToggle = document.getElementById('soundToggle');
  els.volumeInput = document.getElementById('volumeInput');
  els.volumeValue = document.getElementById('volumeValue');
  els.settingsHint = document.getElementById('settingsHint');
  els.soundBtn = document.getElementById('soundBtn');
  els.modal = document.getElementById('modal');
  els.modalClose = document.getElementById('modalClose');
  els.series = document.getElementById('seriesButtons');
  els.seriesInfo = document.getElementById('seriesInfo');
  els.progressFill = document.getElementById('progressFill');
}

function init() {
  cacheElements();
  els.progressFill.setAttribute('stroke-dasharray', CIRCUMFERENCE);

  const saved = loadSavedState();
  state = {
    duration: saved.duration,
    seriesCount: saved.seriesCount,
    sound: saved.sound,
    volume: saved.volume,
    theme: saved.theme,
    completed: new Set(saved.completed),
    totalTime: saved.duration * 60,
    timeLeft: saved.duration * 60,
    isRunning: false,
  };

  timer = createTimer(() => Date.now());
  const restored = loadSession();
  if (restored) {
    timer.load(restored);
  } else {
    timer.setDuration(saved.duration * 60000);
  }

  applyTheme();
  ui.renderSeries(els, state);
  ui.syncSettingsUI(els, state);
  syncView(true);
  updateSettingsHint();
  bindEvents();

  if (!restored) return;

  if (timer.running) {
    const result = timer.tick();
    if (result.justEnded) {
      handleEnd({ restored: true });
    } else {
      syncView(true);
      scheduleFrame();
    }
    return;
  }

  if (timer.remainingMs <= 0) {
    resetTimerToSettings();
  }
}

init();
