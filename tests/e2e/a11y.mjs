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
  const userDataDir = await mkdtemp(join(tmpdir(), 'seriesgym-a11y-'));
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
  if (!existsSync(portFile)) {
    throw new Error(`Chromium no arrancó:\n${stderr}`);
  }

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

    const press = async (key, code) => {
      await send('Input.dispatchKeyEvent', {
        type: 'keyDown',
        key,
        code,
        windowsVirtualKeyCode: key === 'Escape' ? 27 : key === ' ' ? 32 : key.toUpperCase().charCodeAt(0),
        text: key === ' ' || key.length === 1 ? key : undefined,
      });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code });
    };

    const load = async () => {
      await send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
      await waitFor(
        async () => (await evaluate('document.readyState')) === 'complete',
        { message: 'la página no cargó' },
      );
    };

    const ax = async () => {
      const { nodes } = await send('Accessibility.getFullAXTree');
      return nodes.filter((node) => !node.ignored);
    };

    const axNames = (nodes, role) =>
      nodes.filter((node) => node.role?.value === role).map((node) => node.name?.value ?? '');

    await send('Page.enable');
    await send('Runtime.enable');
    await send('Accessibility.enable');
    await send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-color-scheme', value: 'dark' }],
    });
    await load();

    let nodes = await ax();
    const buttons = axNames(nodes, 'button');
    assert.ok(buttons.some((name) => name.startsWith('Serie ')), 'faltan los botones de serie');
    assert.ok(buttons.includes('Ajustes'), 'falta el botón Ajustes');
    assert.ok(
      buttons.some((name) => name.startsWith('Tema:') && name.includes('Cambiar a')),
      'el botón de tema no describe el siguiente estado',
    );
    assert.ok(buttons.includes('Sonido activado'), 'falta el nombre del botón de sonido');
    assert.ok(buttons.includes('Reiniciar todo'), 'falta el nombre del botón de reinicio');
    assert.ok(
      buttons.some((name) => name.startsWith('Temporizador 03:00')),
      'el temporizador no tiene un nombre accesible con la hora',
    );

    const groups = nodes.filter((node) => node.role?.value === 'group');
    assert.ok(
      groups.some((node) => node.name?.value === 'Series de entrenamiento'),
      'las series no forman un grupo con nombre',
    );
    for (const index of [1, 2, 3]) {
      assert.equal(
        await evaluate(
          `document.querySelector('[data-serie="${index}"]').getAttribute('aria-pressed')`,
        ),
        'false',
      );
    }
    console.log('✓ Nombres accesibles en controles, series y temporizador');

    assert.ok(nodes.some((node) => node.role?.value === 'main'), 'falta el landmark main');
    assert.equal(await evaluate('document.documentElement.lang'), 'es');
    console.log('✓ Idioma y landmark principal');

    assert.equal(
      await evaluate('document.getElementById("timer").getAttribute("aria-live")'),
      null,
      'el temporizador no debe ser una región viva',
    );
    assert.equal(
      await evaluate('document.getElementById("liveRegion").getAttribute("aria-live")'),
      'polite',
    );
    assert.equal(
      await evaluate('document.getElementById("liveRegion").getAttribute("aria-atomic")'),
      'true',
    );
    console.log('✓ Anuncios solo en la región de hitos');

    await evaluate('document.getElementById("settingsBtn").click()');
    await waitFor(
      async () =>
        (await evaluate('document.getElementById("settingsPanel").inert')) === false,
      { message: 'el panel no se abrió para lectores de pantalla' },
    );
    nodes = await ax();
    const spinbuttons = axNames(nodes, 'spinbutton');
    assert.ok(spinbuttons.includes('Duración (min)'), 'falta el nombre de Duración');
    assert.ok(spinbuttons.includes('Series'), 'falta el nombre de Series');
    assert.ok(spinbuttons.includes('Descanso (s)'), 'falta el nombre de Descanso');
    assert.ok(axNames(nodes, 'slider').includes('Volumen'), 'falta el nombre de Volumen');
    assert.ok(axNames(nodes, 'checkbox').includes('Sonido'), 'falta el nombre del toggle de sonido');
    await press('Escape', 'Escape');
    assert.equal(await evaluate('document.getElementById("settingsPanel").inert'), true);
    console.log('✓ Panel de ajustes con nombres y cierre con Escape');

    await evaluate('document.activeElement.blur()');
    await press(' ', 'Space');
    assert.equal(
      await evaluate('document.getElementById("timer").classList.contains("running")'),
      true,
      'Espacio no inicia el temporizador',
    );
    await press(' ', 'Space');
    assert.equal(
      await evaluate('document.getElementById("timer").classList.contains("running")'),
      false,
      'Espacio no pausa el temporizador',
    );
    await press('r', 'KeyR');
    assert.equal(await evaluate('document.getElementById("toast").hidden'), false);
    assert.equal(
      await evaluate('document.getElementById("toastMsg").textContent'),
      'Entrenamiento reiniciado',
    );
    console.log('✓ Atajos Espacio y R');

    await evaluate('document.getElementById("historyBtn").click()');
    await waitFor(
      async () =>
        (await evaluate('document.getElementById("historyDialog").open')) === true,
      { message: 'el historial no se abrió' },
    );
    nodes = await ax();
    assert.ok(
      nodes.some(
        (node) => node.role?.value === 'dialog' && node.name?.value === 'Progreso',
      ),
      'el historial no expone un diálogo llamado Progreso',
    );
    const historyButtons = axNames(nodes, 'button');
    for (const name of ['Exportar', 'Importar', 'Borrar historial', 'Cerrar progreso']) {
      assert.ok(historyButtons.includes(name), `falta el botón ${name} en Progreso`);
    }
    assert.ok(
      nodes.some(
        (node) =>
          node.role?.value === 'image' &&
          (node.name?.value ?? '').startsWith('Series por día'),
      ),
      'el gráfico no tiene descripción accesible',
    );
    await press('Escape', 'Escape');
    await waitFor(
      async () =>
        (await evaluate('document.getElementById("historyDialog").open')) === false,
      { message: 'Escape no cerró el historial' },
    );
    console.log('✓ Diálogo de progreso accesible');

    const source = `
      localStorage.setItem('seriesgym', ${JSON.stringify(
        JSON.stringify({
          version: 1,
          theme: 'dark',
          sound: false,
          volume: 0,
          duration: 1,
          seriesCount: 3,
          restEnabled: false,
          restSeconds: 60,
          autoAdvance: true,
          countdownEnabled: false,
          completed: [],
        }),
      )});
      localStorage.setItem('seriesgym-session', ${JSON.stringify(
        JSON.stringify({
          version: 1,
          phase: 'work',
          seriesIndex: 1,
          completed: [],
          totalMs: 600,
          remainingMs: 600,
          running: true,
          endsAt: Date.now() + 600,
        }),
      )});
    `;
    const { identifier } = await send('Page.addScriptToEvaluateOnNewDocument', { source });
    await send('Page.reload', { ignoreCache: true });
    await waitFor(
      async () => (await evaluate('document.getElementById("modal").open')) === true,
      { message: 'el diálogo no se abrió', timeout: 5000 },
    );
    nodes = await ax();
    const dialogs = nodes.filter((node) => node.role?.value === 'dialog');
    assert.ok(dialogs.length >= 1, 'el diálogo no expone el rol dialog');
    assert.ok(
      dialogs.some((node) => node.name?.value === '¡Serie 1 completada!'),
      'el diálogo no toma su nombre del título',
    );
    assert.equal(await evaluate('document.activeElement.id'), 'modalClose');
    assert.equal(await evaluate('document.body.classList.contains("modal-open")'), true);

    await press('Escape', 'Escape');
    await waitFor(
      async () => (await evaluate('document.getElementById("modal").open')) === false,
      { message: 'Escape no cerró el diálogo' },
    );
    assert.equal(await evaluate('document.body.classList.contains("modal-open")'), false);
    await send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
    console.log('✓ Diálogo nativo con foco atrapado y cierre con Escape');

    await send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
    });
    assert.equal(
      await evaluate('matchMedia("(prefers-reduced-motion: reduce)").matches'),
      true,
    );
    console.log('✓ Movimiento reducido detectado');

    const errors = browser.consoleErrors(sessionId);
    assert.deepEqual(
      errors.map((error) => error.params?.exceptionDetails?.text ?? error.method),
      [],
      'la consola no debe tener errores',
    );
    console.log('✓ Sin errores en consola');

    console.log('\nAccesibilidad: 9 comprobaciones OK');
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
  console.error(`\n✗ Accesibilidad falló: ${error.message}`);
  process.exitCode = 1;
});
