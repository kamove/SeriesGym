import { CIRCUMFERENCE } from '../config.js';
import { formatTime } from '../core/format.js';
import { nextTheme, resolveTheme } from '../core/settings.js';

const THEME_ICONS = { auto: '🌗', dark: '🌙', light: '☀️' };
const THEME_LABELS = { auto: 'automático', dark: 'oscuro', light: 'claro' };
const THEME_COLORS = { dark: '#1a1a2e', light: '#eef0f5' };
const SOUND_LABELS = { on: 'Sonido activado', off: 'Sonido desactivado' };

export function updateDisplay(els, state) {
  const isCountdown = state.phase === 'countdown';
  els.timer.textContent = isCountdown ? String(state.timeLeft) : formatTime(state.timeLeft);

  let label;
  if (state.phase === 'done') {
    label = 'Entrenamiento completado. Toca para empezar de nuevo.';
  } else if (isCountdown) {
    label = `Preparado: ${state.timeLeft}. Toca para ${state.isRunning ? 'detener' : 'empezar'}`;
  } else {
    const context =
      state.phase === 'work'
        ? `Serie ${state.seriesIndex} de ${state.seriesCount}. `
        : state.phase === 'rest'
          ? 'Descanso. '
          : '';
    label = state.isRunning
      ? `${context}Faltan ${formatTime(state.timeLeft)}. Toca para detener`
      : `${context}Temporizador ${formatTime(state.timeLeft)}. Toca para iniciar`;
  }
  els.timer.setAttribute('aria-label', label);
}

export function updateProgress(els, ratio) {
  const clamped = Math.min(1, Math.max(0, ratio));
  els.progressFill.style.strokeDashoffset = String(CIRCUMFERENCE * (1 - clamped));
  els.progressFill.classList.toggle('is-full', clamped >= 1);
}

export function updatePhase(els, state) {
  document.documentElement.dataset.phase = state.phase;

  let text = '';
  if (state.phase === 'work') text = `Serie ${state.seriesIndex} de ${state.seriesCount}`;
  else if (state.phase === 'rest') text = 'Descanso';
  else if (state.phase === 'countdown') text = 'Preparado';
  else if (state.phase === 'done') text = 'Completado';

  els.phaseBadge.textContent = text;
  els.phaseBadge.hidden = text === '';

  const canSkip = state.phase === 'rest' || state.phase === 'countdown';
  els.skipBtn.hidden = !canSkip;
  const skipLabel = state.phase === 'countdown' ? 'Saltar cuenta atrás' : 'Saltar descanso';
  els.skipBtn.textContent = skipLabel;
  els.skipBtn.setAttribute('aria-label', skipLabel);
  els.skipBtn.title = skipLabel;
}

export function updateTheme(els, state, prefersDark) {
  const resolved = resolveTheme(state.theme, prefersDark);
  document.documentElement.setAttribute('data-theme', resolved);

  const meta = document.getElementById('themeColorMeta');
  if (meta) meta.setAttribute('content', THEME_COLORS[resolved]);

  const next = nextTheme(state.theme);
  els.themeBtn.textContent = THEME_ICONS[state.theme];
  els.themeBtn.setAttribute('aria-label', `Tema: ${THEME_LABELS[state.theme]}. Cambiar a ${THEME_LABELS[next]}`);
  els.themeBtn.title = `Tema ${THEME_LABELS[state.theme]}`;
}

export function setRunningVisual(els, isRunning) {
  els.timer.classList.toggle('running', isRunning);
  els.progressFill.classList.toggle('running', isRunning);
}

export function renderSeries(els, state) {
  els.series.innerHTML = '';
  for (let index = 1; index <= state.seriesCount; index++) {
    const button = document.createElement('button');
    const completed = state.completed.has(index);
    button.className = 'serie-btn';
    button.textContent = index;
    button.dataset.serie = index;
    button.setAttribute('aria-label', `Serie ${index}`);
    button.setAttribute('aria-pressed', String(completed));
    if (completed) {
      button.classList.add('completed');
    }
    els.series.appendChild(button);
  }
  updateSeriesInfo(els, state);
}

export function updateSeriesInfo(els, state) {
  const done = state.completed.size;
  const total = state.seriesCount;
  if (done === 0) {
    els.seriesInfo.textContent = '';
    return;
  }
  if (done >= total) {
    els.seriesInfo.innerHTML = '<span class="completion-badge">✓ Entrenamiento completado</span>';
    return;
  }
  els.seriesInfo.textContent = `Series: ${done} de ${total}`;
}

export function updateVolumeLabel(els, percent) {
  const value = Math.min(100, Math.max(0, Math.round(percent)));
  els.volumeInput.value = String(value);
  els.volumeValue.textContent = `${value}%`;
}

export function syncSettingsUI(els, state) {
  els.durationInput.value = state.duration;
  els.seriesInput.value = state.seriesCount;
  els.restToggle.checked = state.restEnabled;
  els.restInput.value = state.restSeconds;
  els.restInput.disabled = !state.restEnabled;
  els.autoAdvanceToggle.checked = state.autoAdvance;
  els.countdownToggle.checked = state.countdownEnabled;
  els.notifyToggle.checked = state.notify;
  els.soundToggle.checked = state.sound;
  els.soundBtn.textContent = state.sound ? '🔊' : '🔇';
  els.soundBtn.setAttribute('aria-label', state.sound ? SOUND_LABELS.on : SOUND_LABELS.off);
  updateVolumeLabel(els, state.volume * 100);
}

export function updateSettingsHint(els, visible) {
  els.settingsHint.hidden = !visible;
}

export function showModal(els, { title, message } = {}) {
  if (title) els.modalTitle.textContent = title;
  if (message) els.modalMsg.textContent = message;

  if (typeof els.modal.showModal === 'function') {
    if (!els.modal.open) els.modal.showModal();
  } else {
    els.modal.setAttribute('open', '');
  }
  syncModalOpenClass();
}

export function hideModal(els) {
  if (typeof els.modal.close === 'function' && els.modal.open) {
    els.modal.close();
  } else {
    els.modal.removeAttribute('open');
  }
  syncModalOpenClass();
}

export function syncModalOpenClass() {
  document.body.classList.toggle('modal-open', Boolean(document.querySelector('dialog[open]')));
}

export function announce(els, message) {
  els.liveRegion.textContent = '';
  window.setTimeout(() => {
    els.liveRegion.textContent = message;
  }, 30);
}

export function showToast(els, message, { undo = false } = {}) {
  els.toastMsg.textContent = message;
  els.undoBtn.hidden = !undo;
  els.toast.hidden = false;
}

export function hideToast(els) {
  els.toast.hidden = true;
}
