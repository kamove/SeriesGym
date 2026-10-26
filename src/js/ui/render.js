import { CIRCUMFERENCE } from '../config.js';
import { formatTime } from '../core/format.js';

export function updateDisplay(els, state) {
  els.timer.textContent = formatTime(state.timeLeft);
  const label = state.isRunning
    ? `Faltan ${formatTime(state.timeLeft)}, toca para detener`
    : `Temporizador ${formatTime(state.timeLeft)}, toca para iniciar`;
  els.timer.setAttribute('aria-label', label);
}

export function updateProgress(els, state) {
  const progress = state.timeLeft / state.totalTime;
  els.progressFill.setAttribute('stroke-dashoffset', CIRCUMFERENCE * (1 - progress));
}

export function updateTheme(els, state) {
  document.documentElement.setAttribute('data-theme', state.theme);
  els.themeBtn.textContent = state.theme === 'dark' ? '🌙' : '☀️';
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

export function syncSettingsUI(els, state) {
  els.durationInput.value = state.duration;
  els.seriesInput.value = state.seriesCount;
  els.soundToggle.checked = state.sound;
  els.soundBtn.textContent = state.sound ? '🔊' : '🔇';
}

export function showModal(els) {
  els.modal.classList.add('open');
  els.modalClose.focus();
}

export function hideModal(els) {
  els.modal.classList.remove('open');
  els.timer.focus();
}
