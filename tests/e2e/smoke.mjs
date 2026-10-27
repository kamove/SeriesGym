import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SESSION_KEY, SESSION_VERSION, STORAGE_KEY } from '../../src/js/config.js';
import { createStaticServer } from '../../tools/serve.mjs';

const CHROMIUM_CANDIDATES = [
  process.env.CHROME_BIN,
  '/usr/bin/chromium-browser',
  '/usr/bin/chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);

const delay = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

function findChromium() {
  for (const candidate of CHROMIUM_CANDIDATES) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error(
    'No se encontró Chromium/Chrome. Define CHROME_BIN con la ruta al ejecutable.',
  );
}

class CdpConnection {
  constructor(socket) {
    this.socket = socket;
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.id) {
        const pending = this.pending.get(message.id);
        if (!pending) return;
        this.pending.delete(message.id);
        if (message.error) {
          pending.reject(new Error(`${message.error.message} (${message.error.code})`));
        } else {
          pending.resolve(message.result);
        }
        return;
      }
      this.events.push(message);
    });
  }

  static async connect(url) {
    const socket = new WebSocket(url);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timeout conectando a CDP')), 10000);
      socket.addEventListener('open', () => {
        clearTimeout(timer);
        resolve();
      });
      socket.addEventListener('error', () => {
        clearTimeout(timer);
        reject(new Error('Error conectando a CDP'));
      });
    });
    return new CdpConnection(socket);
  }

  send(method, params = {}, sessionId) {
    const id = this.nextId++;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    this.socket.send(JSON.stringify(payload));
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
    });
  }

  consoleErrors(sessionId) {
    return this.events.filter(
      (event) =>
        event.sessionId === sessionId &&
        (event.method === 'Runtime.exceptionThrown' ||
          (event.method === 'Runtime.consoleAPICalled' && event.params.type === 'error')),
    );
  }

  close() {
    this.socket.close();
  }
}

async function launchChromium() {
  const binary = findChromium();
  const userDataDir = await mkdtemp(join(tmpdir(), 'seriesgym-chromium-'));
  const child = spawn(
    binary,
    [
      '--headless=new',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      '--no-sandbox',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-background-networking',
      '--remote-debugging-port=0',
      `--user-data-dir=${userDataDir}`,
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );

  let stderr = '';
  child.stderr.on('data', (chunk) => {
    stderr += chunk.toString();
  });

  const portFile = join(userDataDir, 'DevToolsActivePort');
  for (let attempt = 0; attempt < 300; attempt++) {
    if (existsSync(portFile)) break;
    if (child.exitCode !== null) {
      throw new Error(`Chromium terminó al arrancar (código ${child.exitCode}):\n${stderr}`);
    }
    await delay(50);
  }

  if (!existsSync(portFile)) {
    throw new Error(`Chromium no expuso el puerto de depuración:\n${stderr}`);
  }

  const [port, path] = (await readFile(portFile, 'utf8')).split('\n');
  return { child, userDataDir, wsUrl: `ws://127.0.0.1:${port}${path}` };
}

async function evaluate(connection, sessionId, expression) {
  const result = await connection.send(
    'Runtime.evaluate',
    { expression, awaitPromise: true, returnByValue: true },
    sessionId,
  );
  if (result.exceptionDetails) {
    const detail =
      result.exceptionDetails.exception?.description ?? result.exceptionDetails.text;
    throw new Error(`Error evaluando en la página: ${detail}`);
  }
  return result.result.value;
}

async function waitFor(check, { timeout = 5000, interval = 50, message = 'espera agotada' } = {}) {
  const deadline = Date.now() + timeout;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const value = await check();
      if (value) return value;
    } catch (error) {
      lastError = error;
    }
    await delay(interval);
  }
  throw new Error(`${message}${lastError ? `: ${lastError.message}` : ''}`);
}

function textOf(connection, sessionId, selector) {
  return evaluate(
    connection,
    sessionId,
    `document.querySelector(${JSON.stringify(selector)})?.textContent.trim() ?? null`,
  );
}

function click(connection, sessionId, selector) {
  return evaluate(
    connection,
    sessionId,
    `document.querySelector(${JSON.stringify(selector)}).click()`,
  );
}

async function run() {
  const server = createStaticServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const url = `http://127.0.0.1:${port}/`;

  let browser = null;
  let chromium = null;

  try {
    chromium = await launchChromium();
    browser = await CdpConnection.connect(chromium.wsUrl);

    const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await browser.send('Target.attachToTarget', {
      targetId,
      flatten: true,
    });

    await browser.send('Page.enable', {}, sessionId);
    await browser.send('Runtime.enable', {}, sessionId);
    await browser.send(
      'Emulation.setEmulatedMedia',
      { features: [{ name: 'prefers-color-scheme', value: 'dark' }] },
      sessionId,
    );

    const load = async () => {
      await browser.send('Page.navigate', { url }, sessionId);
      await waitFor(
        async () =>
          (await evaluate(browser, sessionId, 'document.readyState')) === 'complete' &&
          (await evaluate(browser, sessionId, 'document.querySelectorAll(".serie-btn").length')) > 0,
        { message: 'la página no terminó de cargar' },
      );
    };

    const reload = async () => {
      await evaluate(browser, sessionId, 'window.__seriesgymBootMarker = true');
      await browser.send('Page.reload', { ignoreCache: true }, sessionId);
      await waitFor(
        async () =>
          (await evaluate(browser, sessionId, 'document.readyState')) === 'complete' &&
          (await evaluate(browser, sessionId, 'typeof window.__seriesgymBootMarker')) ===
            'undefined',
        { message: 'la recarga no terminó' },
      );
    };

    // Inyecta una sesión antes de que arranque la app, evitando que la página
    // anterior la sobrescriba al navegar.
    const reloadWithSession = async (session) => {
      const source = `localStorage.setItem(${JSON.stringify(SESSION_KEY)}, ${JSON.stringify(
        JSON.stringify({ version: SESSION_VERSION, ...session }),
      )});`;
      const { identifier } = await browser.send(
        'Page.addScriptToEvaluateOnNewDocument',
        { source },
        sessionId,
      );
      await reload();
      await browser.send(
        'Page.removeScriptToEvaluateOnNewDocument',
        { identifier },
        sessionId,
      );
    };

    // Igual que reloadWithSession, pero también sustituye los ajustes.
    const reloadWithStorage = async ({ settings, session }) => {
      const lines = [];
      if (settings) {
        lines.push(
          `localStorage.setItem(${JSON.stringify(STORAGE_KEY)}, ${JSON.stringify(
            JSON.stringify(settings),
          )});`,
        );
      }
      if (session) {
        lines.push(
          `localStorage.setItem(${JSON.stringify(SESSION_KEY)}, ${JSON.stringify(
            JSON.stringify({ version: SESSION_VERSION, ...session }),
          )});`,
        );
      }
      const { identifier } = await browser.send(
        'Page.addScriptToEvaluateOnNewDocument',
        { source: lines.join('\n') },
        sessionId,
      );
      await reload();
      await browser.send(
        'Page.removeScriptToEvaluateOnNewDocument',
        { identifier },
        sessionId,
      );
    };

    await load();
    console.log('✓ Carga inicial');

    assert.equal(await textOf(browser, sessionId, '#timer'), '03:00');
    assert.equal(
      await evaluate(browser, sessionId, 'document.querySelectorAll(".serie-btn").length'),
      3,
    );
    assert.equal(
      await evaluate(browser, sessionId, 'document.documentElement.dataset.theme'),
      'dark',
    );
    assert.equal(await textOf(browser, sessionId, '#themeBtn'), '🌗');

    await browser.send(
      'Emulation.setDeviceMetricsOverride',
      { width: 360, height: 740, deviceScaleFactor: 2, mobile: true },
      sessionId,
    );
    assert.equal(
      await evaluate(
        browser,
        sessionId,
        'getComputedStyle(document.querySelector(".timer-wrapper")).width',
      ),
      '180px',
    );

    await browser.send(
      'Emulation.setDeviceMetricsOverride',
      { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false },
      sessionId,
    );
    assert.equal(
      await evaluate(
        browser,
        sessionId,
        'getComputedStyle(document.querySelector(".timer-wrapper")).width',
      ),
      '250px',
    );
    console.log('✓ Media queries de 360px y 768px');

    await click(browser, sessionId, '[data-serie="1"]');
    assert.equal(
      await evaluate(
        browser,
        sessionId,
        'document.querySelector("[data-serie=\\"1\\"]").classList.contains("completed")',
      ),
      true,
    );
    assert.equal(await textOf(browser, sessionId, '#seriesInfo'), 'Series: 1 de 3');
    assert.equal(
      await evaluate(
        browser,
        sessionId,
        'document.getElementById("timer").classList.contains("running")',
      ),
      true,
    );
    console.log('✓ Marcar serie inicia la cuenta atrás');

    await click(browser, sessionId, '#timer');
    const pausedAt = await textOf(browser, sessionId, '#timer');
    await delay(1300);
    assert.equal(await textOf(browser, sessionId, '#timer'), pausedAt);
    console.log('✓ Pausa detiene la cuenta atrás');

    await click(browser, sessionId, '#resetBtn');
    assert.equal(await textOf(browser, sessionId, '#timer'), '03:00');
    assert.equal(await textOf(browser, sessionId, '#seriesInfo'), '');
    assert.equal(
      await evaluate(browser, sessionId, 'document.querySelectorAll(".serie-btn.completed").length'),
      0,
    );
    console.log('✓ Reinicio limpia series y tiempo');

    await click(browser, sessionId, '#settingsBtn');
    assert.equal(
      await evaluate(browser, sessionId, 'document.getElementById("settingsBtn").ariaExpanded'),
      'true',
    );
    assert.equal(
      await evaluate(
        browser,
        sessionId,
        'document.getElementById("settingsPanel").classList.contains("open")',
      ),
      true,
    );

    await evaluate(
      browser,
      sessionId,
      `(() => {
        const input = document.getElementById('durationInput');
        input.value = '2';
        input.dispatchEvent(new Event('change', { bubbles: true }));
      })()`,
    );
    assert.equal(await textOf(browser, sessionId, '#timer'), '02:00');
    console.log('✓ Ajustes actualizan la duración');

    await click(browser, sessionId, '[data-serie="2"]');
    assert.equal(await textOf(browser, sessionId, '#seriesInfo'), 'Series: 1 de 3');

    await click(browser, sessionId, '#themeBtn');
    assert.equal(
      await evaluate(browser, sessionId, 'document.documentElement.dataset.theme'),
      'dark',
    );
    assert.equal(await textOf(browser, sessionId, '#themeBtn'), '🌙');

    await click(browser, sessionId, '#themeBtn');
    assert.equal(
      await evaluate(browser, sessionId, 'document.documentElement.dataset.theme'),
      'light',
    );
    assert.equal(await textOf(browser, sessionId, '#themeBtn'), '☀️');

    await click(browser, sessionId, '#themeBtn');
    assert.equal(await textOf(browser, sessionId, '#themeBtn'), '🌗');
    assert.equal(
      await evaluate(browser, sessionId, 'document.documentElement.dataset.theme'),
      'dark',
    );

    await browser.send(
      'Emulation.setEmulatedMedia',
      { features: [{ name: 'prefers-color-scheme', value: 'light' }] },
      sessionId,
    );
    await waitFor(
      async () =>
        (await evaluate(browser, sessionId, 'document.documentElement.dataset.theme')) ===
        'light',
      { message: 'el tema automático no siguió al sistema' },
    );
    await browser.send(
      'Emulation.setEmulatedMedia',
      { features: [{ name: 'prefers-color-scheme', value: 'dark' }] },
      sessionId,
    );

    await click(browser, sessionId, '#soundBtn');
    assert.equal(await textOf(browser, sessionId, '#soundBtn'), '🔇');
    assert.equal(
      await evaluate(browser, sessionId, 'document.getElementById("soundToggle").checked'),
      false,
    );

    await evaluate(
      browser,
      sessionId,
      `(() => {
        const input = document.getElementById('volumeInput');
        input.value = '40';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
      })()`,
    );
    assert.equal(await textOf(browser, sessionId, '#volumeValue'), '40%');
    console.log('✓ Tema automático, sonido y volumen');

    await waitFor(async () => (await textOf(browser, sessionId, '#timer')) === '01:59', {
      message: 'la cuenta atrás no avanzó',
    });
    await click(browser, sessionId, '#timer');
    const pausedBeforeReload = await textOf(browser, sessionId, '#timer');
    assert.equal(pausedBeforeReload, '01:59');

    await reload();

    assert.equal(await textOf(browser, sessionId, '#timer'), pausedBeforeReload);
    assert.equal(
      await evaluate(
        browser,
        sessionId,
        'document.getElementById("timer").classList.contains("running")',
      ),
      false,
    );
    assert.equal(
      await evaluate(browser, sessionId, 'document.getElementById("durationInput").value'),
      '2',
    );
    assert.equal(
      await evaluate(browser, sessionId, 'document.documentElement.dataset.theme'),
      'dark',
    );
    assert.equal(await textOf(browser, sessionId, '#soundBtn'), '🔇');
    assert.equal(await textOf(browser, sessionId, '#volumeValue'), '40%');
    assert.equal(await textOf(browser, sessionId, '#seriesInfo'), 'Series: 1 de 3');
    assert.equal(
      await evaluate(
        browser,
        sessionId,
        'document.querySelector("[data-serie=\\"2\\"]").classList.contains("completed")',
      ),
      true,
    );
    console.log('✓ Sesión pausada, ajustes, tema y sonido persisten tras recargar');

    await reloadWithSession({
      totalMs: 120000,
      remainingMs: 60000,
      running: true,
      endsAt: Date.now() + 60000,
    });
    assert.equal(
      await evaluate(
        browser,
        sessionId,
        'document.getElementById("timer").classList.contains("running")',
      ),
      true,
    );
    const restoredRunningAt = await textOf(browser, sessionId, '#timer');
    assert.ok(['01:00', '00:59'].includes(restoredRunningAt), restoredRunningAt);
    await delay(1200);
    assert.notEqual(await textOf(browser, sessionId, '#timer'), restoredRunningAt);
    console.log('✓ Una sesión en marcha se restaura y sigue corriendo');

    await reloadWithSession({
      totalMs: 120000,
      remainingMs: 5000,
      running: true,
      endsAt: Date.now() - 3000,
    });
    assert.equal(
      await evaluate(
        browser,
        sessionId,
        'document.getElementById("modal").open',
      ),
      true,
    );
    assert.equal(await textOf(browser, sessionId, '#timer'), '02:00');
    const storedSession = await evaluate(
      browser,
      sessionId,
      'JSON.parse(localStorage.getItem("seriesgym-session"))',
    );
    assert.equal(storedSession.running, false);
    assert.equal(storedSession.remainingMs, 120000);
    console.log('✓ Una sesión expirada avisa una sola vez y deja el timer listo');

    await click(browser, sessionId, '#modalClose');
    await reload();
    assert.equal(
      await evaluate(
        browser,
        sessionId,
        'document.getElementById("modal").open',
      ),
      false,
    );
    assert.equal(await textOf(browser, sessionId, '#timer'), '02:00');

    // Estado limpio: con el auto-avance, marcar la última serie ya completa.
    await click(browser, sessionId, '#resetBtn');
    assert.equal(await textOf(browser, sessionId, '#timer'), '02:00');

    await click(browser, sessionId, '#timer');
    await waitFor(async () => (await textOf(browser, sessionId, '#timer')) === '01:59', {
      message: 'la cuenta atrás no avanzó',
    });
    await click(browser, sessionId, '#timer');
    const pausedBeforeSettings = await textOf(browser, sessionId, '#timer');

    await click(browser, sessionId, '#settingsBtn');
    await evaluate(
      browser,
      sessionId,
      `(() => {
        const input = document.getElementById('durationInput');
        input.value = '3';
        input.dispatchEvent(new Event('change', { bubbles: true }));
      })()`,
    );
    assert.equal(await textOf(browser, sessionId, '#timer'), pausedBeforeSettings);
    assert.equal(
      await evaluate(browser, sessionId, 'document.getElementById("settingsHint").hidden'),
      false,
    );
    console.log('✓ Cambiar la duración con una sesión en curso no reinicia');

    await click(browser, sessionId, '[data-serie="1"]');
    assert.equal(await textOf(browser, sessionId, '#timer'), '03:00');
    assert.equal(await textOf(browser, sessionId, '#seriesInfo'), 'Series: 1 de 3');
    assert.equal(
      await evaluate(browser, sessionId, 'document.getElementById("settingsHint").hidden'),
      true,
    );

    await waitFor(async () => (await textOf(browser, sessionId, '#timer')) === '02:59', {
      message: 'la cuenta atrás no avanzó',
    });
    await click(browser, sessionId, '#timer');
    const pausedAfterChange = await textOf(browser, sessionId, '#timer');

    await evaluate(
      browser,
      sessionId,
      `(() => {
        const input = document.getElementById('seriesInput');
        input.value = '2';
        input.dispatchEvent(new Event('change', { bubbles: true }));
      })()`,
    );
    assert.equal(
      await evaluate(browser, sessionId, 'document.querySelectorAll(".serie-btn").length'),
      2,
    );
    assert.equal(await textOf(browser, sessionId, '#seriesInfo'), 'Series: 1 de 2');
    assert.equal(await textOf(browser, sessionId, '#timer'), pausedAfterChange);

    await evaluate(
      browser,
      sessionId,
      `(() => {
        const input = document.getElementById('durationInput');
        input.value = '4';
        input.dispatchEvent(new Event('change', { bubbles: true }));
      })()`,
    );
    assert.equal(await textOf(browser, sessionId, '#timer'), pausedAfterChange);
    assert.equal(
      await evaluate(browser, sessionId, 'document.getElementById("settingsHint").hidden'),
      false,
    );

    await click(browser, sessionId, '#resetBtn');
    assert.equal(await textOf(browser, sessionId, '#timer'), '04:00');
    assert.equal(await textOf(browser, sessionId, '#seriesInfo'), '');
    assert.equal(
      await evaluate(browser, sessionId, 'document.getElementById("settingsHint").hidden'),
      true,
    );
    console.log('✓ Series y duración se aplican sin perder progreso');

    await reload();
    assert.equal(await textOf(browser, sessionId, '#timer'), '04:00');
    assert.equal(
      await evaluate(browser, sessionId, 'document.querySelectorAll(".serie-btn").length'),
      2,
    );

    const workoutSettings = {
      version: 1,
      theme: 'dark',
      sound: false,
      volume: 0,
      duration: 1,
      seriesCount: 2,
      restEnabled: true,
      restSeconds: 5,
      autoAdvance: true,
      countdownEnabled: false,
      completed: [],
    };

    await reloadWithStorage({
      settings: workoutSettings,
      session: {
        phase: 'work',
        seriesIndex: 1,
        completed: [],
        totalMs: 1200,
        remainingMs: 1200,
        running: true,
        endsAt: Date.now() + 1200,
      },
    });

    await waitFor(async () => (await textOf(browser, sessionId, '#phaseBadge')) === 'Descanso', {
      message: 'la serie no pasó a descanso',
      timeout: 6000,
    });
    assert.equal(
      await evaluate(browser, sessionId, 'document.documentElement.dataset.phase'),
      'rest',
    );
    assert.match(await textOf(browser, sessionId, '#timer'), /^00:0[45]$/);
    assert.equal(await textOf(browser, sessionId, '#seriesInfo'), 'Series: 1 de 2');
    assert.equal(
      await evaluate(browser, sessionId, 'document.getElementById("skipBtn").hidden'),
      false,
    );
    assert.equal(await textOf(browser, sessionId, '#skipBtn'), 'Saltar descanso');
    console.log('✓ La serie pasa a descanso automáticamente');

    await click(browser, sessionId, '#skipBtn');
    assert.equal(await textOf(browser, sessionId, '#phaseBadge'), 'Serie 2 de 2');
    assert.equal(await textOf(browser, sessionId, '#timer'), '01:00');
    assert.equal(
      await evaluate(browser, sessionId, 'document.getElementById("skipBtn").hidden'),
      true,
    );
    console.log('✓ Saltar el descanso arranca la siguiente serie');

    await reloadWithStorage({
      settings: { ...workoutSettings, countdownEnabled: true },
      session: {
        phase: 'rest',
        seriesIndex: 1,
        completed: [1],
        totalMs: 5000,
        remainingMs: 700,
        running: true,
        endsAt: Date.now() + 700,
      },
    });

    await waitFor(
      async () => (await textOf(browser, sessionId, '#phaseBadge')) === 'Preparado',
      { message: 'no apareció la cuenta atrás', timeout: 6000 },
    );
    assert.match(await textOf(browser, sessionId, '#timer'), /^[123]$/);
    assert.equal(await textOf(browser, sessionId, '#skipBtn'), 'Saltar cuenta atrás');
    assert.equal(
      await evaluate(browser, sessionId, 'document.getElementById("skipBtn").ariaLabel'),
      'Saltar cuenta atrás',
    );

    await waitFor(
      async () => (await textOf(browser, sessionId, '#phaseBadge')) === 'Serie 2 de 2',
      { message: 'la cuenta atrás no terminó', timeout: 6000 },
    );
    assert.match(await textOf(browser, sessionId, '#timer'), /^(01:00|00:59)$/);
    console.log('✓ La cuenta atrás 3-2-1 precede a la siguiente serie');

    await click(browser, sessionId, '#resetBtn');
    assert.equal(await textOf(browser, sessionId, '#timer'), '01:00');
    assert.equal(await textOf(browser, sessionId, '#seriesInfo'), '');
    assert.equal(
      await evaluate(browser, sessionId, 'document.getElementById("toast").hidden'),
      false,
    );
    assert.equal(await textOf(browser, sessionId, '#toastMsg'), 'Entrenamiento reiniciado');

    await click(browser, sessionId, '#undoBtn');
    assert.equal(await textOf(browser, sessionId, '#seriesInfo'), 'Series: 1 de 2');
    assert.equal(
      await evaluate(browser, sessionId, 'document.getElementById("toast").hidden'),
      true,
    );
    assert.equal(
      await evaluate(
        browser,
        sessionId,
        'document.getElementById("timer").classList.contains("running")',
      ),
      true,
    );
    console.log('✓ Reiniciar se puede deshacer durante 5 segundos');

    const now = Date.now();
    await reloadWithStorage({
      settings: {
        ...workoutSettings,
        restEnabled: false,
        countdownEnabled: false,
        completed: [],
      },
      session: {
        phase: 'work',
        seriesIndex: 2,
        completed: [1],
        totalMs: 600,
        remainingMs: 600,
        running: true,
        endsAt: now + 600,
        log: {
          startedAt: now - 10000,
          currentSeries: 2,
          seriesStartedAt: now - 5000,
          series: [{ index: 1, startedAt: now - 10000, endedAt: now - 5000, seconds: 5 }],
        },
      },
    });

    await waitFor(
      async () =>
        (await evaluate(browser, sessionId, 'document.getElementById("modal").open')) === true,
      { message: 'no se completó el entrenamiento', timeout: 6000 },
    );
    assert.equal(await textOf(browser, sessionId, '#modalTitle'), '¡Entrenamiento completado!');
    await click(browser, sessionId, '#modalClose');

    await click(browser, sessionId, '#historyBtn');
    await waitFor(
      async () => (await textOf(browser, sessionId, '#statToday')) === '2',
      { message: 'el historial no cargó', timeout: 5000 },
    );
    assert.equal(await textOf(browser, sessionId, '#statStreak'), '1');
    assert.equal(
      await textOf(browser, sessionId, '#historySummary'),
      '1 entrenamiento · 2 series · 1 min',
    );
    assert.equal(
      await evaluate(browser, sessionId, 'document.querySelectorAll("#historyList li").length'),
      1,
    );
    assert.equal(
      await evaluate(browser, sessionId, 'document.querySelectorAll("#chart .chart-bar").length'),
      7,
    );
    console.log('✓ El entrenamiento se guarda en el historial');

    await click(browser, sessionId, '#historyClose');
    await reload();
    await click(browser, sessionId, '#historyBtn');
    await waitFor(
      async () => (await textOf(browser, sessionId, '#statToday')) === '2',
      { message: 'el historial no persistió', timeout: 5000 },
    );
    assert.equal(
      await evaluate(browser, sessionId, 'document.querySelectorAll("#historyList li").length'),
      1,
    );
    console.log('✓ El historial persiste tras recargar');

    const importPayload = {
      version: 1,
      sessions: [
        {
          id: 'imp-1',
          startedAt: now - 3600000,
          endedAt: now - 3300000,
          workSeconds: 180,
          restSeconds: 60,
          totalSeries: 3,
          completedSeries: 3,
          series: [],
        },
        {
          id: 'imp-2',
          startedAt: now - 2 * 86400000,
          endedAt: now - 2 * 86400000 + 1500000,
          workSeconds: 180,
          restSeconds: 60,
          totalSeries: 2,
          completedSeries: 2,
          series: [],
        },
      ],
    };

    const importFile = () =>
      evaluate(
        browser,
        sessionId,
        `(() => {
          const payload = ${JSON.stringify(JSON.stringify(importPayload))};
          const input = document.getElementById('importFile');
          const transfer = new DataTransfer();
          transfer.items.add(new File([payload], 'historial.json', { type: 'application/json' }));
          input.files = transfer.files;
          input.dispatchEvent(new Event('change', { bubbles: true }));
        })()`,
      );

    await importFile();
    await waitFor(
      async () =>
        (await textOf(browser, sessionId, '#historyStatus')) === 'Importadas 2 sesiones.',
      { message: 'no se importó el historial', timeout: 5000 },
    );
    assert.equal(
      await evaluate(browser, sessionId, 'document.querySelectorAll("#historyList li").length'),
      3,
    );
    assert.match(await textOf(browser, sessionId, '#historySummary'), /^3 entrenamientos/);

    await importFile();
    await waitFor(
      async () =>
        (await textOf(browser, sessionId, '#historyStatus')) === 'No había sesiones nuevas.',
      { message: 'no se detectaron duplicados', timeout: 5000 },
    );
    assert.equal(
      await evaluate(browser, sessionId, 'document.querySelectorAll("#historyList li").length'),
      3,
    );
    console.log('✓ Importar añade sesiones sin duplicarlas');

    await click(browser, sessionId, '#clearHistoryBtn');
    assert.equal(
      await textOf(browser, sessionId, '#clearHistoryBtn'),
      '¿Seguro? Pulsa otra vez',
    );
    await click(browser, sessionId, '#clearHistoryBtn');
    await waitFor(
      async () => (await textOf(browser, sessionId, '#historyStatus')) === 'Historial borrado.',
      { message: 'no se borró el historial', timeout: 5000 },
    );
    assert.equal(
      await evaluate(browser, sessionId, 'document.getElementById("historyEmpty").hidden'),
      false,
    );
    assert.equal(await textOf(browser, sessionId, '#statToday'), '0');

    await click(browser, sessionId, '#historyClose');
    await reload();
    await click(browser, sessionId, '#historyBtn');
    await waitFor(
      async () =>
        (await evaluate(browser, sessionId, 'document.getElementById("historyEmpty").hidden')) ===
        false,
      { message: 'el borrado no persistió', timeout: 5000 },
    );
    assert.equal(
      await evaluate(browser, sessionId, 'document.querySelectorAll("#historyList li").length'),
      0,
    );
    console.log('✓ Borrar historial deja la vista vacía');

    const errors = browser.consoleErrors(sessionId);
    assert.deepEqual(
      errors.map((error) => error.params?.exceptionDetails?.text ?? error.method),
      [],
      'la consola no debe tener errores',
    );
    console.log('✓ Sin errores en consola');

    console.log('\nE2E de humo: 20 comprobaciones OK');
  } finally {
    if (browser) {
      try {
        await browser.send('Browser.close');
      } catch {
        // La conexión puede cerrarse antes de responder.
      }
      browser.close();
    }
    if (chromium) {
      chromium.child.kill('SIGKILL');
      await rm(chromium.userDataDir, { recursive: true, force: true }).catch(() => {});
    }
    await new Promise((resolve) => server.close(resolve));
  }
}

run().catch((error) => {
  console.error(`\n✗ E2E de humo falló: ${error.message}`);
  process.exitCode = 1;
});
