import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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

    const load = async () => {
      await browser.send('Page.navigate', { url }, sessionId);
      await waitFor(
        async () =>
          (await evaluate(browser, sessionId, 'document.readyState')) === 'complete' &&
          (await evaluate(browser, sessionId, 'document.querySelectorAll(".serie-btn").length')) > 0,
        { message: 'la página no terminó de cargar' },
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
      'light',
    );

    await click(browser, sessionId, '#soundBtn');
    assert.equal(await textOf(browser, sessionId, '#soundBtn'), '🔇');
    console.log('✓ Tema y sonido conmutan');

    await evaluate(browser, sessionId, 'window.__seriesgymReloadMarker = true');
    await browser.send('Page.reload', { ignoreCache: true }, sessionId);
    await waitFor(
      async () =>
        (await evaluate(browser, sessionId, 'document.readyState')) === 'complete' &&
        (await evaluate(browser, sessionId, 'typeof window.__seriesgymReloadMarker')) === 'undefined',
      { message: 'la recarga no terminó' },
    );

    assert.equal(await textOf(browser, sessionId, '#timer'), '02:00');
    assert.equal(
      await evaluate(browser, sessionId, 'document.getElementById("durationInput").value'),
      '2',
    );
    assert.equal(
      await evaluate(browser, sessionId, 'document.documentElement.dataset.theme'),
      'light',
    );
    assert.equal(await textOf(browser, sessionId, '#soundBtn'), '🔇');
    assert.equal(await textOf(browser, sessionId, '#seriesInfo'), 'Series: 1 de 3');
    assert.equal(
      await evaluate(
        browser,
        sessionId,
        'document.querySelector("[data-serie=\\"2\\"]").classList.contains("completed")',
      ),
      true,
    );
    console.log('✓ Ajustes, tema, sonido y series persisten tras recargar');

    const errors = browser.consoleErrors(sessionId);
    assert.deepEqual(
      errors.map((error) => error.params?.exceptionDetails?.text ?? error.method),
      [],
      'la consola no debe tener errores',
    );
    console.log('✓ Sin errores en consola');

    console.log('\nE2E de humo: 8 comprobaciones OK');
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
