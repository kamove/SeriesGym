import { buildStats } from '../core/stats.js';

const dateFormatter = new Intl.DateTimeFormat('es-ES', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

function durationMinutes(session) {
  const milliseconds = session.endedAt - session.startedAt;
  return milliseconds > 0 ? Math.max(1, Math.round(milliseconds / 60000)) : 0;
}

function renderChart(els, days) {
  const barWidth = 28;
  const gap = 9;
  const width = days.length * barWidth + (days.length - 1) * gap;
  const max = Math.max(1, ...days.map((day) => day.series));

  const bars = days
    .map((day, index) => {
      const height = day.series === 0 ? 2 : Math.max(8, Math.round((day.series / max) * 60));
      const x = index * (barWidth + gap);
      const y = 70 - height;
      const value =
        day.series > 0
          ? `<text class="chart-value" x="${x + barWidth / 2}" y="${y - 6}" text-anchor="middle">${day.series}</text>`
          : '';
      return `<g>
        <rect class="chart-bar${day.series === 0 ? ' empty' : ''}" x="${x}" y="${y}" width="${barWidth}" height="${height}" rx="5"/>
        ${value}
        <text class="chart-label" x="${x + barWidth / 2}" y="90" text-anchor="middle">${day.weekday}</text>
      </g>`;
    })
    .join('');

  const description = days.map((day) => `${day.weekdayLong}: ${day.series} series`).join('; ');
  els.chart.innerHTML = `<svg viewBox="0 0 ${width} 100" role="img" aria-label="Series por día en los últimos siete días. ${description}">${bars}</svg>`;
}

function renderList(els, sessions) {
  els.historyList.innerHTML = '';
  for (const session of sessions) {
    const item = document.createElement('li');
    const date = document.createElement('span');
    date.className = 'history-date';
    date.textContent = dateFormatter.format(new Date(session.startedAt));
    const detail = document.createElement('span');
    detail.className = 'history-detail';
    detail.textContent = `${session.completedSeries} de ${session.totalSeries} series · ${durationMinutes(session)} min`;
    item.append(date, detail);
    els.historyList.appendChild(item);
  }
}

export function renderHistory(els, sessions, now = new Date()) {
  const stats = buildStats(sessions, now);
  const empty = stats.totals.sessions === 0;

  els.statToday.textContent = String(stats.today.series);
  els.statStreak.textContent = String(stats.streak);
  els.statWeek.textContent = String(stats.week.series);
  const sessionsLabel = stats.totals.sessions === 1 ? 'entrenamiento' : 'entrenamientos';
  const seriesLabel = stats.totals.series === 1 ? 'serie' : 'series';
  els.historySummary.textContent = `${stats.totals.sessions} ${sessionsLabel} · ${stats.totals.series} ${seriesLabel} · ${stats.totals.minutes} min`;

  renderChart(els, stats.days);
  renderList(els, stats.recent);

  els.historyEmpty.hidden = !empty;
  els.historyList.hidden = empty;
  els.exportBtn.disabled = empty;
  els.clearHistoryBtn.disabled = empty;
}

export function setHistoryStatus(els, message) {
  els.historyStatus.textContent = message;
}
