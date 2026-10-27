import { CIRCUMFERENCE } from '../config.js';
import { formatTime } from '../core/format.js';
import { nextTheme, resolveTheme } from '../core/settings.js';

const THEME_ICONS = { auto: '🌗', dark: '🌙', light: '☀️' };
const THEME_LABELS = { auto: 'automático', dark: 'oscuro', light: 'claro' };
const THEME_COLORS = { dark: '#1a1a2e', light: '#eef0f5' };
const SOUND_LABELS = { on: 'Sonido activado', off: 'Sonido desactivado' };

export function updateDisplay(els, state) {
  els.timer.textContent = formatTime(state.timeLeft);

  let label;
  if (state.phase === 'done') {
    label = 'Entrenamiento completado.';
  } else {
    const context =
      state.phase === 'rest'
        ? state.finalRest
          ? 'Descanso final. '
          : 'Descanso. '
        : state.phase === 'ready'
          ? `Serie ${state.seriesIndex} de ${state.seriesCount}. `
          : '';

    label = state.isRunning
      ? `${context}Faltan ${formatTime(state.timeLeft)}. Toca para detener`
      : `${context}Temporizador ${formatTime(state.timeLeft)}. Toca para iniciar`;
  }
  els.timer.setAttribute('aria-label', label);
}

export function updateProgress(els, ratio) {
  const clamped = Math.min(1, Math.max(0, ratio));
  const dashLength = CIRCUMFERENCE + 2;
  els.progressFill.style.strokeDashoffset = String(dashLength * (1 - clamped));
}

export function updatePhase(els, state) {
  document.documentElement.dataset.phase = state.phase;

  let text = '';
  if (state.phase === 'rest') {
    text = state.finalRest ? 'Descanso final' : 'Descanso';
  } else if (state.phase === 'ready') {
    text = `Serie ${state.seriesIndex} de ${state.seriesCount}`;
  } else if (state.phase === 'done') {
    text = 'Completado';
  }

  els.phaseBadge.textContent = text;
  els.phaseBadge.hidden = text === '';

  const canSkip = state.phase === 'rest';
  els.skipBtn.hidden = !canSkip;
  const skipLabel = state.finalRest ? 'Saltar descanso final' : 'Saltar descanso';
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

export function syncSeriesButtons(els, state) {
  const buttons = els.series.querySelectorAll('.serie-btn');
  let next = 0;
  for (let index = 1; index <= state.seriesCount; index++) {
    if (!state.completed.has(index)) {
      next = index;
      break;
    }
  }

  for (const button of buttons) {
    const index = Number(button.dataset.serie);
    const completed = state.completed.has(index);
    const isNext = index === next;
    button.classList.toggle('completed', completed);
    button.classList.toggle('next', isNext);
    button.setAttribute('aria-pressed', String(completed));
    button.setAttribute('aria-label', `Serie ${index}${isNext ? ', siguiente' : ''}`);
  }

  updateSeriesInfo(els, state);
}

export function renderSeries(els, state) {
  els.series.innerHTML = '';
  for (let index = 1; index <= state.seriesCount; index++) {
    const button = document.createElement('button');
    button.className = 'serie-btn';
    button.textContent = index;
    button.dataset.serie = index;
    els.series.appendChild(button);
  }
  syncSeriesButtons(els, state);
}

export function updateSeriesInfo(els, state) {
  const done = state.completed.size;
  const total = state.seriesCount;

  if (done === 0) {
    els.seriesInfo.textContent = '';
    return;
  }

  if (done >= total) {
    if (state.phase === 'done') {
      els.seriesInfo.innerHTML = '<span class="completion-badge">✓ Entrenamiento completado</span>';
    } else {
      els.seriesInfo.textContent = `Series: ${done} de ${total} · descanso final`;
    }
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

export function showToast(els, message, { undo = false } = {}) {
  els.toastMsg.textContent = message;
  els.undoBtn.hidden = !undo;
  els.toast.hidden = false;
}

export function hideToast(els) {
  els.toast.hidden = true;
}

export function announce(els, message) {
  els.liveRegion.textContent = '';
  window.setTimeout(() => {
    els.liveRegion.textContent = message;
  }, 30);
}
