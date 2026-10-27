import { execFileSync } from 'node:child_process';
import { readdir, readFile, stat } from 'node:fs/promises';
import { extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const SKIPPED_DIRS = new Set(['.git', 'node_modules', 'dist', 'test-results']);
const JS_EXTENSIONS = new Set(['.js', '.mjs']);

async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (SKIPPED_DIRS.has(entry.name)) continue;
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await walk(path)));
    } else {
      files.push(path);
    }
  }
  return files;
}

async function exists(path) {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

const failures = [];
const rootFiles = await readdir(ROOT, { withFileTypes: true });
const sourceFiles = [];

for (const directoryName of ['src', 'tools', 'tests']) {
  const directory = join(ROOT, directoryName);
  if (await exists(directory)) {
    sourceFiles.push(...(await walk(directory)));
  }
}
for (const entry of rootFiles) {
  if (entry.isFile() && JS_EXTENSIONS.has(extname(entry.name))) {
    sourceFiles.push(join(ROOT, entry.name));
  }
}

const jsFiles = sourceFiles.filter((file) => JS_EXTENSIONS.has(extname(file)));

for (const file of jsFiles) {
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  } catch (error) {
    failures.push(`Sintaxis inválida en ${relative(ROOT, file)}:\n${error.stderr?.toString() ?? error.message}`);
  }
}

const html = await readFile(join(ROOT, 'index.html'), 'utf8');
const references = [...html.matchAll(/(?:href|src)="([^"]+)"/g)]
  .map((match) => match[1])
  .filter((value) => !/^(?:[a-z]+:|\/\/|#|data:)/i.test(value));

for (const reference of references) {
  const target = reference.split(/[?#]/)[0];
  if (!(await exists(join(ROOT, target)))) {
    failures.push(`index.html referencia un archivo que no existe: ${reference}`);
  }
}

if (!references.some((reference) => reference.includes('tokens.css'))) {
  failures.push('index.html no carga src/css/tokens.css');
}

const serviceWorkerPath = join(ROOT, 'sw.js');
if (await exists(serviceWorkerPath)) {
  const serviceWorker = await readFile(serviceWorkerPath, 'utf8');
  const precacheBlock = serviceWorker.match(/const PRECACHE = \[([\s\S]*?)\];/);

  if (!precacheBlock) {
    failures.push('sw.js no define la lista PRECACHE');
  } else {
    const entries = [...precacheBlock[1].matchAll(/'([^']+)'/g)].map((match) => match[1]);
    const listed = new Set(entries.map((entry) => entry.replace(/^\.\//, '')));

    for (const entry of entries) {
      const target = entry === './' ? 'index.html' : entry.replace(/^\.\//, '');
      if (!(await exists(join(ROOT, target)))) {
        failures.push(`sw.js precarga un archivo que no existe: ${entry}`);
      }
    }

    const expected = new Set(['index.html', 'manifest.webmanifest']);
    for (const directoryName of ['src/js', 'src/css', 'assets/icons']) {
      const directory = join(ROOT, directoryName);
      if (await exists(directory)) {
        for (const file of await walk(directory)) {
          expected.add(relative(ROOT, file).split(sep).join('/'));
        }
      }
    }

    for (const file of expected) {
      if (!listed.has(file)) {
        failures.push(`sw.js no precarga ${file}`);
      }
    }

    console.log(`✓ ${entries.length} recursos en la precarga del service worker`);
  }
}

if (failures.length > 0) {
  console.error(`✗ ${failures.length} problema(s) encontrado(s):\n`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(`✓ ${jsFiles.length} archivos JS sin errores de sintaxis`);
console.log(`✓ ${references.length} referencias de index.html resueltas`);
