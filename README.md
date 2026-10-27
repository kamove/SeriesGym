# SeriesGym 🏋️

Temporizador de **descanso** para entrenamiento con series.

Marca una serie al terminarla y arranca el descanso configurado. Cuando el descanso acaba, la app te indica cuál es la siguiente serie. La última serie también tiene su descanso: el entrenamiento solo se da por completado cuando ese descanso llega a cero.

**Sin dependencias:** HTML, CSS y JavaScript nativos. No hay framework, ni bundler, ni `node_modules`.

## Características

- Temporizador de descanso configurable (1–99 minutos) con inicio/pausa al tocar
- Series dinámicas (1–20): cada serie marcada inicia su descanso y la siguiente queda resaltada
- **El entrenamiento se completa al acabar el descanso final**, no al marcar la última serie
- Botón **Saltar descanso** (también el final, si quieres cerrar el entrenamiento antes)
- **Cuenta atrás exacta** basada en marcas de tiempo: no se desvía al cambiar de pestaña ni al bloquear el móvil
- **Sesión recuperable**: al recargar se conserva el descanso en curso y las series completadas
- **Ajustes validados**: descanso 1–99 min, 1–20 series y datos antiguos migrados sin romperse
- Cambiar el descanso **no reinicia el que ya está en marcha**: se aplica al siguiente
- Tema claro u oscuro (la primera visita sigue al sistema); sonido con volumen regulable y avisos distintos
- **Deshacer** el reinicio durante 5 segundos para no perder el progreso por un toque
- **Instalable como PWA** y funciona sin conexión tras la primera visita
- Mantiene la pantalla encendida durante el descanso y puede avisar con notificaciones del sistema
- **Historial local**: racha, series de hoy y de la semana, gráfico de los últimos 7 días y últimos entrenamientos
- Exportar/importar el historial en JSON y borrarlo con confirmación
- Aviso al terminar: sonido, vibración y diálogo en pantalla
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

> No abras `index.html` con doble clic (`file://`): los módulos ES requieren servirse por HTTP. En producción basta cualquier hosting estático (Vercel, GitHub Pages, Netlify…).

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

## Despliegue

El proyecto se despliega en Vercel sin build: al hacer push a `main`, Vercel publica la app. La configuración de cabeceras del service worker y el manifest está en `vercel.json`. Pasos, ajustes del proyecto y resolución de problemas en [docs/DESPLIEGUE.md](./docs/DESPLIEGUE.md).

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

1. Abre ⚙️ y ajusta el **descanso (min)**, el número de series, los avisos, el sonido y el volumen
2. Haz la serie 1 y, al terminarla, pulsa **1**: empieza el descanso
3. Cuando el descanso acabe, la app avisa y resalta la siguiente serie. Hazla y pulsa su número para lanzar otro descanso
4. La última serie también tiene descanso. El entrenamiento se completa **al terminar ese descanso final** (o si lo saltas)
5. Abre 📈 **Progreso** para ver la racha, las series de la semana, el gráfico de 7 días y los últimos entrenamientos; desde ahí puedes exportar, importar o borrar el historial
6. Usa ↻ para reiniciar; tienes 5 segundos para **Deshacer**

Los botones **1**, **2**, **3**… sirven para marcar o corregir series a mano. Al marcar una serie, su descanso empieza automáticamente.

## Hoja de ruta

El plan de evolución y las decisiones están en [PLAN.md](./PLAN.md); la guía de accesibilidad en [docs/ACCESIBILIDAD.md](./docs/ACCESIBILIDAD.md).
