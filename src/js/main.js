import { CIRCUMFERENCE } from './config.js';
import { createTimer } from './core/timer.js';
import { loadSavedState, saveState } from './storage/settings-store.js';
import { loadSession, saveSession } from './storage/session-store.js';
import { initAudio, playBeep } from './platform/audio.js';
import { vibrate } from './platform/haptics.js';
import * as ui from './ui/render.js';

const els = {};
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
  scheduleFrame();
}

function pauseTimer() {
  if (!timer.running) return;
  timer.pause();
  cancelFrame();
  syncView(true);
  saveSession(timer);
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
    if (state.sound) playBeep();
    vibrate();
  }

  ui.showModal(els);

  if (restored) {
    // El aviso ya se ha mostrado: se deja el temporizador listo para repetir
    // y se persiste para no volver a avisar en la siguiente recarga.
    timer.reset();
    lastSecond = null;
    lastRunning = null;
    syncView(true);
  }

  saveSession(timer);
}

function closeModal() {
  ui.hideModal(els);
  if (timer.remainingMs <= 0) {
    timer.reset();
    cancelFrame();
    syncView(true);
    saveSession(timer);
  }
}

function resetAll() {
  timer.pause();
  cancelFrame();
  timer.reset();
  state.completed.clear();
  ui.renderSeries(els, state);
  syncView(true);
  saveSession(timer);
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
    timer.reset();
    cancelFrame();
    button.classList.remove('completed');
    syncView(true);
    saveSession(timer);
  } else {
    state.completed.add(number);
    button.classList.add('completed');
    timer.reset();
    startTimer();
  }

  button.setAttribute(
    'aria-label',
    `Serie ${number} ${state.completed.has(number) ? 'completada' : 'pendiente'}`,
  );
  ui.updateSeriesInfo(els, state);
  saveState(state);
}

function toggleTheme() {
  state.theme = state.theme === 'dark' ? 'light' : 'dark';
  ui.updateTheme(els, state);
  saveState(state);
}

function toggleSettings() {
  const isOpen = els.settingsBtn.getAttribute('aria-expanded') === 'true';
  els.settingsBtn.setAttribute('aria-expanded', String(!isOpen));
  els.settingsPanel.classList.toggle('open');
  if (!isOpen) els.durationInput.focus();
}

function applySettings() {
  const newDuration = Math.max(1, parseInt(els.durationInput.value, 10) || 3);
  const newCount = Math.max(1, Math.min(20, parseInt(els.seriesInput.value, 10) || 3));
  let changed = false;

  if (newDuration !== state.duration) {
    state.duration = newDuration;
    timer.setDuration(newDuration * 60000);
    cancelFrame();
    changed = true;
  }

  if (newCount !== state.seriesCount) {
    state.seriesCount = newCount;
    state.completed.clear();
    ui.renderSeries(els, state);
    changed = true;
  }

  state.sound = els.soundToggle.checked;
  els.soundBtn.textContent = state.sound ? '🔊' : '🔇';

  if (changed) {
    syncView(true);
    saveSession(timer);
  }

  saveState(state);
}

function toggleSound() {
  state.sound = !state.sound;
  els.soundToggle.checked = state.sound;
  els.soundBtn.textContent = state.sound ? '🔊' : '🔇';
  saveState(state);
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
  if (event.key === 'Escape' && els.modal.classList.contains('open')) {
    closeModal();
    return;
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
  els.themeBtn.addEventListener('click', toggleTheme);
  els.settingsBtn.addEventListener('click', toggleSettings);
  els.soundBtn.addEventListener('click', toggleSound);
  els.modalClose.addEventListener('click', closeModal);
  els.modal.addEventListener('click', (event) => {
    if (event.target === els.modal) closeModal();
  });
  els.durationInput.addEventListener('change', applySettings);
  els.seriesInput.addEventListener('change', applySettings);
  els.soundToggle.addEventListener('change', applySettings);
  els.series.addEventListener('click', (event) => {
    const button = event.target.closest('.serie-btn');
    if (button && els.series.contains(button)) handleSerieClick(button);
  });
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pageshow', resync);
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
    theme: saved.theme,
    completed: new Set(saved.completed || []),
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

  ui.updateTheme(els, state);
  ui.renderSeries(els, state);
  ui.syncSettingsUI(els, state);
  syncView(true);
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
    timer.reset();
    syncView(true);
    saveSession(timer);
  }
}

init();
