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
- **Modo entrenamiento**: descansos configurables entre series, auto-avance y cuenta atrás 3-2-1 opcional
- Al acabar una serie se marca sola y, si hay descanso, empieza automáticamente; aparece el botón **Saltar descanso** para pasar a la siguiente
- **Deshacer** el reinicio durante 5 segundos para no perder el progreso por un toque
- **Instalable como PWA** y funciona sin conexión tras la primera visita
- Mantiene la pantalla encendida durante la cuenta atrás y puede avisar con notificaciones del sistema
- **Historial local**: racha, series de hoy y de la semana, gráfico de los últimos 7 días y últimos entrenamientos
- Exportar/importar el historial en JSON y borrarlo con confirmación
- Botones de serie dinámicos (1–20) para marcar o corregir a mano
- Reinicio automático al marcar una serie
- Aviso al finalizar: sonido, vibración y notificación en pantalla
- Diseño responsive con soporte de safe areas
- Accesible: diálogo nativo con foco atrapado, anuncios solo de hitos, contraste AA y atajos (`Espacio`, `R`, `S`)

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
npm test        # unitarios con node:test (incluye contraste AA)
npm run e2e     # humo en Chromium headless vía CDP (sin librerías)
npm run a11y    # árbol de accesibilidad, diálogo y atajos
npm run pwa     # manifest, service worker, offline, wake lock y avisos
npm run check   # sintaxis JS + referencias + precache del service worker
```

Para el e2e se necesita Chromium o Chrome. Si no está en una ruta estándar:

```bash
CHROME_BIN=/ruta/al/chrome npm run e2e
```

## Datos

Los ajustes y la sesión en curso se guardan en `localStorage`; el historial en IndexedDB, con respaldo a `localStorage` en modo privado. Todo queda en el dispositivo: no hay cuentas ni servidores. Desde **📈 Progreso** puedes exportar el historial a JSON, importarlo en otro navegador o borrarlo.

## Instalación

La app se puede instalar desde el navegador y funciona sin conexión. Instrucciones para Android, iPhone/iPad y escritorio, y limitaciones de las notificaciones, en [docs/INSTALACION.md](./docs/INSTALACION.md).

## Estructura

```
index.html              estructura y semántica
manifest.webmanifest    nombre, iconos y modo standalone
sw.js                   service worker (precache y offline)
assets/icons/           iconos 192/512, maskable y apple-touch
src/css/                tokens, base y componentes
src/js/config.js        constantes y valores por defecto
src/js/core/            lógica pura (timer, entrenamiento, registro, estadísticas, ajustes)
src/js/storage/         ajustes, sesión en curso e historial (IndexedDB con fallback)
src/js/platform/        audio, vibración, wake lock y notificaciones
src/js/ui/              pintado del DOM y vista de progreso
src/js/pwa/             registro del service worker
src/js/main.js          arranque y cableado
tools/serve.mjs         servidor estático de desarrollo
tools/check.mjs         comprobaciones sin dependencias
tests/unit/             tests con node:test
tests/e2e/smoke.mjs     e2e con protocolo CDP
```

## Uso

1. Abre ⚙️ para ajustar duración de serie, número de series, descanso, auto-avance, cuenta atrás 3-2-1, sonido y volumen
2. Toca el temporizador para empezar; al llegar a cero la serie se marca automáticamente
3. Si el descanso está activo, empieza solo y verás el botón **Saltar descanso** (solo aparece durante el descanso o la cuenta atrás)
4. Al completar todas las series verás el aviso de entrenamiento completado
5. Abre 📈 **Progreso** para ver la racha, las series de la semana, el gráfico de 7 días y los últimos entrenamientos; desde ahí puedes exportar, importar o borrar el historial
6. Usa ↻ para reiniciar; tienes 5 segundos para **Deshacer**

Los botones **1**, **2**, **3**… siguen sirviendo para marcar o corregir series a mano.

## Hoja de ruta

El plan de evolución (historial, PWA y despliegue) está en [PLAN.md](./PLAN.md) y la guía de accesibilidad en [docs/ACCESIBILIDAD.md](./docs/ACCESIBILIDAD.md).
