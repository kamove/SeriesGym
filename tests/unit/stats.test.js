import assert from 'node:assert/strict';
import test from 'node:test';
import { buildStats, dayKey, startOfWeek } from '../../src/js/core/stats.js';

const MINUTE = 60000;

function session(year, month, day, hour, minutes, series = 3, total = 3) {
  const startedAt = new Date(year, month - 1, day, hour, 0, 0).getTime();
  return {
    id: `${year}-${month}-${day}-${hour}`,
    startedAt,
    endedAt: startedAt + minutes * MINUTE,
    completedSeries: series,
    totalSeries: total,
  };
}

const NOW = new Date(2026, 2, 4, 12, 0, 0); // miércoles 4 de marzo de 2026

const sessions = [
  session(2026, 3, 4, 10, 20, 3), // hoy
  session(2026, 3, 3, 18, 30, 2), // ayer
  session(2026, 3, 2, 9, 45, 4), // lunes
  session(2026, 2, 25, 17, 20, 1), // semana pasada
  session(2026, 2, 24, 8, 10, 2), // hace 8 días
];

test('calcula las series y minutos de hoy', () => {
  const stats = buildStats(sessions, NOW);
  assert.equal(stats.today.sessions, 1);
  assert.equal(stats.today.series, 3);
  assert.equal(stats.today.minutes, 20);
});

test('calcula la semana empezando en lunes', () => {
  const stats = buildStats(sessions, NOW);
  assert.equal(stats.week.sessions, 3);
  assert.equal(stats.week.series, 9);
  assert.equal(stats.week.minutes, 95);
});

test('calcula la racha de días consecutivos', () => {
  assert.equal(buildStats(sessions, NOW).streak, 3);
});

test('si hoy no hay sesión, la racha puede venir de ayer', () => {
  const withoutToday = sessions.filter(
    (entry) => entry.startedAt < new Date(2026, 2, 4, 0, 0, 0).getTime(),
  );
  assert.equal(buildStats(withoutToday, NOW).streak, 2);
});

test('sin sesiones no hay racha', () => {
  const stats = buildStats([], NOW);
  assert.equal(stats.streak, 0);
  assert.equal(stats.totals.sessions, 0);
});

test('devuelve los últimos 7 días en orden', () => {
  const stats = buildStats(sessions, NOW);
  assert.equal(stats.days.length, 7);
  assert.equal(stats.days[6].key, dayKey(NOW));
  assert.equal(stats.days[6].series, 3);
  assert.equal(stats.days[5].series, 2);
  assert.equal(stats.days[4].series, 4);
  assert.equal(stats.days[0].series, 0);
  assert.equal(stats.days[6].weekday, 'X');
});

test('suma los totales y ordena los recientes', () => {
  const stats = buildStats(sessions, NOW);
  assert.equal(stats.totals.sessions, 5);
  assert.equal(stats.totals.series, 12);
  assert.equal(stats.totals.minutes, 125);
  assert.equal(stats.recent[0].startedAt, sessions[0].startedAt);
  assert.equal(stats.recent.length, 5);
});

test('la semana empieza el lunes', () => {
  const monday = startOfWeek(new Date(2026, 2, 4, 12));
  assert.equal(monday.getDay(), 1);
  assert.equal(monday.getDate(), 2);
  assert.equal(monday.getHours(), 0);
});
