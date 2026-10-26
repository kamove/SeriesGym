import { CIRCUMFERENCE } from '../config.js';
import { formatTime } from '../core/format.js';
import { nextTheme, resolveTheme } from '../core/settings.js';

const THEME_ICONS = { auto: '🌗', dark: '🌙', light: '☀️' };
const THEME_LABELS = { auto: 'automático', dark: 'oscuro', light: 'claro' };
const SOUND_LABELS = { on: 'Sonido activado', off: 'Sonido desactivado' };

export function updateDisplay(els, state) {
  els.timer.textContent = formatTime(state.timeLeft);
  const label = state.isRunning
    ? `Faltan ${formatTime(state.timeLeft)}, toca para detener`
    : `Temporizador ${formatTime(state.timeLeft)}, toca para iniciar`;
  els.timer.setAttribute('aria-label', label);
}

export function updateProgress(els, ratio) {
  const clamped = Math.min(1, Math.max(0, ratio));
  els.progressFill.style.strokeDashoffset = String(CIRCUMFERENCE * (1 - clamped));
}

export function updateTheme(els, state, prefersDark) {
  document.documentElement.setAttribute('data-theme', resolveTheme(state.theme, prefersDark));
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
    button.className = 'serie-btn';
    button.textContent = index;
    button.dataset.serie = index;
    button.setAttribute(
      'aria-label',
      `Serie ${index} ${state.completed.has(index) ? 'completada' : 'pendiente'}`,
    );
    if (state.completed.has(index)) {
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
  els.soundToggle.checked = state.sound;
  els.soundBtn.textContent = state.sound ? '🔊' : '🔇';
  els.soundBtn.setAttribute('aria-label', state.sound ? SOUND_LABELS.on : SOUND_LABELS.off);
  updateVolumeLabel(els, state.volume * 100);
}

export function updateSettingsHint(els, visible) {
  els.settingsHint.hidden = !visible;
}

export function showModal(els) {
  els.modal.classList.add('open');
  els.modalClose.focus();
}

export function hideModal(els) {
  els.modal.classList.remove('open');
  els.timer.focus();
}
