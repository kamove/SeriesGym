# SeriesGym 🏋️

Temporizador de entrenamiento para gimnasio con conteo de series.

Al tocar el temporizador empieza la cuenta atrás; al marcar una serie, el tiempo se reinicia y vuelve a correr. Cuando llega a cero, avisa con sonido, vibración y un modal.

**Sin dependencias:** HTML, CSS y JavaScript nativos. No hay framework, ni bundler, ni `node_modules`.

## Características

- Temporizador configurable (1–99 minutos) con inicio/pausa al tocar
- **Cuenta atrás exacta** basada en marcas de tiempo: no se desvía al cambiar de pestaña ni al bloquear el móvil
- **Sesión recuperable**: al recargar se conserva el tiempo restante, si estaba en marcha y las series completadas
- Al terminar, queda listo para volver a empezar con un toque
- **Ajustes validados**: duración 1–99 min, 1–20 series y datos antiguos migrados sin romperse
- Cambiar la duración con una serie en curso **no reinicia el tiempo**: se aplica al empezar la siguiente
- Tema automático (sigue al sistema), oscuro o claro; sonido con volumen regulable y avisos distintos
- Botones de serie dinámicos (1–20) para marcar progreso
- Reinicio automático al marcar una serie
- Aviso al finalizar: sonido, vibración y notificación en pantalla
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
src/js/core/            lógica pura (timer basado en timestamps, formato)
src/js/storage/         persistencia de ajustes y de la sesión en curso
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
