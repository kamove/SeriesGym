const WEEKDAYS_SHORT = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];
const WEEKDAYS_LONG = [
  'Domingo',
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
];

export function dayKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function startOfDay(date) {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

export function startOfWeek(date) {
  const copy = startOfDay(date);
  const offset = (copy.getDay() + 6) % 7; // lunes = 0
  copy.setDate(copy.getDate() - offset);
  return copy;
}

function sumSeries(sessions) {
  return sessions.reduce((total, session) => total + session.completedSeries, 0);
}

function sumMinutes(sessions) {
  const milliseconds = sessions.reduce(
    (total, session) => total + (session.endedAt - session.startedAt),
    0,
  );
  return milliseconds > 0 ? Math.max(1, Math.round(milliseconds / 60000)) : 0;
}

export function buildStats(sessions, now = new Date()) {
  const sorted = [...sessions].sort((a, b) => b.startedAt - a.startedAt);
  const activeDays = new Set(sorted.map((session) => dayKey(new Date(session.startedAt))));

  const today = startOfDay(now);
  const todaySessions = sorted.filter(
    (session) => dayKey(new Date(session.startedAt)) === dayKey(today),
  );

  const weekStart = startOfWeek(now).getTime();
  const weekEnd = weekStart + 7 * 24 * 60 * 60 * 1000;
  const weekSessions = sorted.filter(
    (session) => session.startedAt >= weekStart && session.startedAt < weekEnd,
  );

  let streak = 0;
  const cursor = new Date(today);
  if (!activeDays.has(dayKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (activeDays.has(dayKey(cursor))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }

  const days = [];
  for (let offset = 6; offset >= 0; offset--) {
    const date = startOfDay(now);
    date.setDate(date.getDate() - offset);
    const key = dayKey(date);
    const daySessions = sorted.filter(
      (session) => dayKey(new Date(session.startedAt)) === key,
    );
    days.push({
      key,
      weekday: WEEKDAYS_SHORT[date.getDay()],
      weekdayLong: WEEKDAYS_LONG[date.getDay()],
      sessions: daySessions.length,
      series: sumSeries(daySessions),
      minutes: sumMinutes(daySessions),
    });
  }

  return {
    today: {
      sessions: todaySessions.length,
      series: sumSeries(todaySessions),
      minutes: sumMinutes(todaySessions),
    },
    week: {
      sessions: weekSessions.length,
      series: sumSeries(weekSessions),
      minutes: sumMinutes(weekSessions),
    },
    streak,
    totals: {
      sessions: sorted.length,
      series: sumSeries(sorted),
      minutes: sumMinutes(sorted),
    },
    days,
    recent: sorted.slice(0, 5),
  };
}
