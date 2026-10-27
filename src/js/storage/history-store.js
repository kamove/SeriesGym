const DB_NAME = 'seriesgym';
const DB_VERSION = 1;
const STORE_NAME = 'sessions';
const FALLBACK_KEY = 'seriesgym-history';
const MAX_SESSIONS = 1000;

let databasePromise = null;

function openDatabase() {
  if (databasePromise) return databasePromise;

  databasePromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB no disponible'));
      return;
    }

    let request;
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (error) {
      reject(error);
      return;
    }

    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        const store = database.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('startedAt', 'startedAt');
      }
    };

    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => database.close();
      resolve(database);
    };

    request.onerror = () => reject(request.error ?? new Error('No se pudo abrir IndexedDB'));
    request.onblocked = () => reject(new Error('IndexedDB bloqueada'));
  });

  return databasePromise;
}

async function withStore(mode, executor) {
  const database = await openDatabase();

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, mode);
    const store = transaction.objectStore(STORE_NAME);

    let request;
    try {
      request = executor(store);
    } catch (error) {
      reject(error);
      return;
    }

    transaction.oncomplete = () => resolve(request ? request.result : undefined);
    transaction.onerror = () => reject(transaction.error ?? new Error('Error de IndexedDB'));
    transaction.onabort = () => reject(transaction.error ?? new Error('Transacción cancelada'));
  });
}

function readLocal() {
  try {
    const raw = localStorage.getItem(FALLBACK_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    return [];
  }
}

function writeLocal(sessions) {
  try {
    localStorage.setItem(FALLBACK_KEY, JSON.stringify(sessions.slice(0, MAX_SESSIONS)));
  } catch (error) {
    // Sin persistencia (modo privado o cuota llena): se mantiene en memoria.
  }
}

function toInteger(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
}

function normalizeSeriesEntry(raw, totalSeries) {
  if (!raw || typeof raw !== 'object') return null;

  const index = toInteger(raw.index, 1, totalSeries, 0);
  const startedAt = Number(raw.startedAt);
  const endedAt = Number(raw.endedAt);
  if (!index || !Number.isFinite(startedAt) || !Number.isFinite(endedAt)) return null;
  if (endedAt < startedAt) return null;

  return {
    index,
    startedAt,
    endedAt,
    seconds:
      Number.isFinite(raw.seconds) && raw.seconds >= 0
        ? Math.round(raw.seconds)
        : Math.max(0, Math.round((endedAt - startedAt) / 1000)),
  };
}

export function normalizeSession(raw) {
  if (!raw || typeof raw !== 'object') return null;

  const startedAt = Number(raw.startedAt);
  const endedAt = Number(raw.endedAt);
  if (!Number.isFinite(startedAt) || !Number.isFinite(endedAt) || endedAt < startedAt) {
    return null;
  }

  const totalSeries = toInteger(raw.totalSeries, 1, 20, 1);
  const seriesMap = new Map();

  if (Array.isArray(raw.series)) {
    for (const entry of raw.series) {
      const normalized = normalizeSeriesEntry(entry, totalSeries);
      if (normalized) seriesMap.set(normalized.index, normalized);
    }
  }

  const series = [...seriesMap.values()].sort((a, b) => a.index - b.index);
  const completedSeries = toInteger(raw.completedSeries, 0, totalSeries, series.length);

  return {
    id:
      typeof raw.id === 'string' && raw.id.trim()
        ? raw.id
        : `${startedAt}-${endedAt}-${Math.random().toString(36).slice(2, 7)}`,
    startedAt,
    endedAt,
    workSeconds: toInteger(raw.workSeconds, 1, 6000, 180),
    restSeconds: toInteger(raw.restSeconds, 0, 600, 60),
    totalSeries,
    completedSeries,
    series,
  };
}

function mergeSessions(sessions) {
  const unique = new Map();
  for (const session of sessions) {
    const normalized = normalizeSession(session);
    if (normalized) unique.set(normalized.id, normalized);
  }
  return [...unique.values()]
    .sort((a, b) => b.startedAt - a.startedAt)
    .slice(0, MAX_SESSIONS);
}

export async function listSessions() {
  let fromDatabase = [];
  try {
    fromDatabase = (await withStore('readonly', (store) => store.getAll())) ?? [];
  } catch (error) {
    // Sin IndexedDB se usa el almacenamiento local.
  }
  return mergeSessions([...fromDatabase, ...readLocal()]);
}

export async function addSession(raw) {
  const session = normalizeSession(raw);
  if (!session) return false;

  try {
    await withStore('readwrite', (store) => store.put(session));
    return true;
  } catch (error) {
    writeLocal(mergeSessions([session, ...readLocal()]));
    return true;
  }
}

export async function clearHistory() {
  try {
    await withStore('readwrite', (store) => store.clear());
  } catch (error) {
    // Sin IndexedDB; se limpia el fallback local igualmente.
  }
  try {
    localStorage.removeItem(FALLBACK_KEY);
  } catch (error) {
    // Sin almacenamiento disponible.
  }
}

export async function exportHistory(now = new Date()) {
  return {
    version: 1,
    exportedAt: now.toISOString(),
    sessions: await listSessions(),
  };
}

export async function importHistory(payload) {
  let candidates;
  if (Array.isArray(payload)) {
    candidates = payload;
  } else if (payload && Array.isArray(payload.sessions)) {
    candidates = payload.sessions;
  } else {
    throw new Error('Formato de historial no válido');
  }

  const existing = await listSessions();
  const ids = new Set(existing.map((session) => session.id));
  const added = [];

  for (const candidate of candidates) {
    const session = normalizeSession(candidate);
    if (!session || ids.has(session.id)) continue;
    ids.add(session.id);
    added.push(session);
  }

  for (const session of added) {
    await addSession(session);
  }

  return { added: added.length, total: ids.size };
}
