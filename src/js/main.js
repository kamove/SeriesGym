import { CIRCUMFERENCE } from './config.js';
import { loadSavedState, saveState } from './storage/settings-store.js';
import { initAudio, playBeep } from './platform/audio.js';
import { vibrate } from './platform/haptics.js';
import * as ui from './ui/render.js';

const els = {};
let state = null;
let intervalId = null;

function start() {
  if (state.isRunning || state.timeLeft <= 0) return;
  state.isRunning = true;
  ui.setRunningVisual(els, true);
  ui.updateDisplay(els, state);
  initAudio();
  intervalId = setInterval(() => {
    state.timeLeft--;
    ui.updateDisplay(els, state);
    ui.updateProgress(els, state);
    if (state.timeLeft <= 0) {
      stop();
      onTimerEnd();
    }
  }, 1000);
}

function stop() {
  state.isRunning = false;
  ui.setRunningVisual(els, false);
  ui.updateDisplay(els, state);
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }
}

function onTimerEnd() {
  if (state.sound) playBeep();
  vibrate();
  ui.showModal(els);
}

function resetAll() {
  stop();
  state.completed.clear();
  state.timeLeft = state.totalTime;
  ui.renderSeries(els, state);
  ui.updateDisplay(els, state);
  ui.updateProgress(els, state);
  saveState(state);
}

function handleTimerClick() {
  if (state.isRunning) {
    stop();
  } else {
    start();
  }
}

function handleSerieClick(button) {
  const number = Number(button.dataset.serie);
  if (state.completed.has(number)) {
    state.completed.delete(number);
    stop();
    state.timeLeft = state.totalTime;
    button.classList.remove('completed');
    ui.updateDisplay(els, state);
    ui.updateProgress(els, state);
  } else {
    state.completed.add(number);
    button.classList.add('completed');
    state.timeLeft = state.totalTime;
    ui.updateDisplay(els, state);
    ui.updateProgress(els, state);
    if (!state.isRunning) start();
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
    state.totalTime = newDuration * 60;
    state.timeLeft = state.totalTime;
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
    stop();
    ui.updateDisplay(els, state);
    ui.updateProgress(els, state);
  }
  saveState(state);
}

function toggleSound() {
  state.sound = !state.sound;
  els.soundToggle.checked = state.sound;
  els.soundBtn.textContent = state.sound ? '🔊' : '🔇';
  saveState(state);
}

function onKeyDown(event) {
  if (event.key === 'Escape' && els.modal.classList.contains('open')) {
    ui.hideModal(els);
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
  els.modalClose.addEventListener('click', () => ui.hideModal(els));
  els.modal.addEventListener('click', (event) => {
    if (event.target === els.modal) ui.hideModal(els);
  });
  els.durationInput.addEventListener('change', applySettings);
  els.seriesInput.addEventListener('change', applySettings);
  els.soundToggle.addEventListener('change', applySettings);
  els.series.addEventListener('click', (event) => {
    const button = event.target.closest('.serie-btn');
    if (button && els.series.contains(button)) handleSerieClick(button);
  });
  document.addEventListener('keydown', onKeyDown);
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

  ui.updateTheme(els, state);
  ui.updateDisplay(els, state);
  ui.updateProgress(els, state);
  ui.renderSeries(els, state);
  ui.syncSettingsUI(els, state);
  bindEvents();
}

init();
