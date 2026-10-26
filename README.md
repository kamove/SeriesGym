# SeriesGym 🏋️

Temporizador de entrenamiento para gimnasio con conteo de series.

Al tocar el temporizador empieza la cuenta atrás; al marcar una serie, el tiempo se reinicia y vuelve a correr. Cuando llega a cero, avisa con sonido, vibración y un modal.

**Sin dependencias:** HTML, CSS y JavaScript nativos. No hay framework, ni bundler, ni `node_modules`.

## Características

- Temporizador configurable (1–99 minutos) con inicio/pausa al tocar
- Botones de serie dinámicos (1–20) para marcar progreso
- Reinicio automático al marcar una serie
- Aviso al finalizar: sonido, vibración y notificación en pantalla
- Tema claro/oscuro, sonido y ajustes persistentes
- Diseño responsive con soporte de safe areas
- Accesible: etiquetas ARIA, foco visible y navegación por teclado

## Requisitos

- Un navegador moderno con módulos ES
- Node.js 20+ **solo** para el servidor local y los tests (la app no usa Node en producción)

## Desarrollo

```bash
npm run dev
```

Abre <http://localhost:8080>. El servidor no tiene dependencias: es `tools/serve.mjs` con `node:http`.

> No abras `index.html` con doble clic (`file://`): los módulos ES requieren servirse por HTTP. En producción basta cualquier hosting estático (GitHub Pages, Netlify…).

## Tests

```bash
npm test        # unitarios con node:test
npm run e2e     # humo en Chromium headless vía CDP (sin librerías)
npm run check   # sintaxis JS + referencias de index.html
```

Para el e2e se necesita Chromium o Chrome. Si no está en una ruta estándar:

```bash
CHROME_BIN=/ruta/al/chrome npm run e2e
```

## Estructura

```
index.html              estructura y semántica
src/css/                tokens, base y componentes
src/js/config.js        constantes y valores por defecto
src/js/core/            lógica pura (formato, y en siguientes fases timer/workout)
src/js/storage/         persistencia en localStorage
src/js/platform/        audio y vibración
src/js/ui/              pintado del DOM
src/js/main.js          arranque y cableado
tools/serve.mjs         servidor estático de desarrollo
tools/check.mjs         comprobaciones sin dependencias
tests/unit/             tests con node:test
tests/e2e/smoke.mjs     e2e con protocolo CDP
```

## Uso

1. Toca el temporizador para iniciar o detener la cuenta atrás
2. Pulsa el número de serie al completarla: el tiempo se reinicia y arranca
3. Usa ⚙️ para cambiar duración, número de series y sonido
4. Usa ↻ para reiniciar el entrenamiento completo

## Hoja de ruta

El plan de evolución (temporizador basado en timestamps, modo serie/descanso, historial, PWA y accesibilidad) está en [PLAN.md](./PLAN.md).
