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
  throw new Error('No se encontró Chromium/Chrome. Define CHROME_BIN.');
}

class Cdp {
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
        message.error
          ? pending.reject(new Error(`${message.error.message} (${message.error.code})`))
          : pending.resolve(message.result);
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
    return new Cdp(socket);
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

async function launch() {
  const binary = findChromium();
  const userDataDir = await mkdtemp(join(tmpdir(), 'seriesgym-pwa-'));
  const child = spawn(
    binary,
    [
      '--headless=new',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      '--no-sandbox',
      '--no-first-run',
      '--no-default-browser-check',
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
    await delay(50);
  }
  if (!existsSync(portFile)) throw new Error(`Chromium no arrancó:\n${stderr}`);

  const [port, path] = (await readFile(portFile, 'utf8')).split('\n');
  return { child, userDataDir, wsUrl: `ws://127.0.0.1:${port}${path}` };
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

async function run() {
  const server = createStaticServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const origin = `http://127.0.0.1:${port}`;

  let browser = null;
  let chromium = null;

  try {
    chromium = await launch();
    browser = await Cdp.connect(chromium.wsUrl);
    const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await browser.send('Target.attachToTarget', {
      targetId,
      flatten: true,
    });

    const send = (method, params) => browser.send(method, params, sessionId);
    const evaluate = async (expression) => {
      const result = await send('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: true,
      });
      if (result.exceptionDetails) {
        throw new Error(result.exceptionDetails.text);
      }
      return result.result.value;
    };
    const textOf = (selector) =>
      evaluate(
        `document.querySelector(${JSON.stringify(selector)})?.textContent.trim() ?? null`,
      );

    await send('Page.enable');
    await send('Runtime.enable');
    await send('Network.enable');
    await send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-color-scheme', value: 'dark' }],
    });

    await send('Page.navigate', { url: `${origin}/` });
    await waitFor(
      async () => (await evaluate('document.readyState')) === 'complete',
      { message: 'la página no cargó' },
    );

    assert.equal(
      await evaluate('document.querySelector("link[rel=manifest]")?.getAttribute("href")'),
      './manifest.webmanifest',
    );
    const manifest = await evaluate(
      `fetch('./manifest.webmanifest').then((response) => response.json())`,
    );
    assert.match(manifest.name, /SeriesGym/);
    assert.equal(manifest.display, 'standalone');
    assert.equal(manifest.lang, 'es');
    assert.equal(manifest.start_url, './');
    assert.ok(manifest.icons.some((icon) => icon.sizes === '192x192'));
    assert.ok(manifest.icons.some((icon) => icon.sizes === '512x512'));
    assert.ok(manifest.icons.some((icon) => icon.purpose === 'maskable'));

    const iconStatuses = await evaluate(
      `Promise.all(${JSON.stringify(
        manifest.icons.map((icon) => icon.src),
      )}.map((src) => fetch(src).then((response) => response.status)))`,
    );
    assert.deepEqual(iconStatuses, manifest.icons.map(() => 200));
    assert.equal(await evaluate('document.getElementById("updateBanner").hidden'), true);
    console.log('✓ Manifest, iconos y banner de actualización');

    await waitFor(
      async () =>
        (await evaluate('navigator.serviceWorker.ready.then((registration) => Boolean(registration.active))')),
      { message: 'el service worker no se activó', timeout: 15000 },
    );
    await waitFor(
      async () => evaluate('Boolean(navigator.serviceWorker.controller)'),
      { message: 'el service worker no controla la página', timeout: 8000 },
    );
    console.log('✓ Service worker activo y controlando');

    await send('Network.emulateNetworkConditions', {
      offline: true,
      latency: 0,
      downloadThroughput: 0,
      uploadThroughput: 0,
    });
    await send('Page.reload');
    await waitFor(
      async () => (await evaluate('document.readyState')) === 'complete',
      { message: 'la recarga offline no terminó', timeout: 10000 },
    );
    assert.equal(await evaluate('navigator.onLine'), false);
    assert.match(await textOf('#timer'), /^\d{2}:\d{2}$/);
    assert.equal(
      await evaluate('document.querySelectorAll(".serie-btn").length'),
      3,
    );
    console.log('✓ La app arranca sin conexión');

    await send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 0,
      downloadThroughput: -1,
      uploadThroughput: -1,
    });

    const now = Date.now();
    const settings = {
      version: 1,
      theme: 'dark',
      sound: false,
      volume: 0,
      duration: 1,
      seriesCount: 1,
      restEnabled: false,
      restSeconds: 60,
      autoAdvance: true,
      countdownEnabled: false,
      notify: true,
      completed: [],
    };
    const session = {
      version: 1,
      phase: 'work',
      seriesIndex: 1,
      completed: [],
      totalMs: 800,
      remainingMs: 800,
      running: true,
      endsAt: now + 800,
    };
    const source = `
      Object.defineProperty(window, 'Notification', {
        configurable: true,
        value: class FakeNotification {
          static permission = 'granted';
          static requestPermission = async () => 'granted';
          constructor(title, options) {
            window.__notified = window.__notified || [];
            window.__notified.push({ title, body: options && options.body });
            this.close = () => {};
          }
        },
      });
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => 'hidden',
      });
      localStorage.setItem('seriesgym', ${JSON.stringify(JSON.stringify(settings))});
      localStorage.setItem('seriesgym-session', ${JSON.stringify(JSON.stringify(session))});
    `;
    const { identifier } = await send('Page.addScriptToEvaluateOnNewDocument', { source });
    await send('Page.reload');
    await waitFor(
      async () => (await evaluate('document.readyState')) === 'complete',
      { message: 'la recarga para avisos no terminó' },
    );
    await waitFor(
      async () => evaluate('Array.isArray(window.__notified) && window.__notified.length > 0'),
      { message: 'no se envió la notificación', timeout: 6000 },
    );
    const notified = await evaluate('window.__notified[0]');
    assert.equal(notified.title, '¡Entrenamiento completado!');
    assert.match(notified.body, /1 series/);
    await send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
    console.log('✓ Notificación al terminar con la página oculta');

    const wakeLock = await evaluate('typeof navigator.wakeLock');
    console.log(
      wakeLock === 'object'
        ? '✓ Wake Lock disponible en este navegador'
        : '· Wake Lock no disponible (la app lo omite)',
    );

    const errors = browser.consoleErrors(sessionId);
    assert.deepEqual(
      errors.map((error) => error.params?.exceptionDetails?.text ?? error.method),
      [],
      'la consola no debe tener errores',
    );
    console.log('✓ Sin errores en consola');

    console.log('\nPWA: 5 comprobaciones OK');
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
  console.error(`\n✗ PWA falló: ${error.message}`);
  process.exitCode = 1;
});
