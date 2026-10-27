# Plan de evolución — SeriesGym

Hoja de ruta para convertir el temporizador actual (un único `index.html` de ~400 líneas) en una app de entrenamiento instalable, fiable y con historial.

**Restricción de proyecto: cero dependencias.** HTML, CSS y JavaScript nativos; sin frameworks, sin bundler, sin `node_modules`, sin librerías de test. Todo se sirve estático y se ejecuta tal cual. Las herramientas que se usen (Chromium, ImageMagick) son del sistema, no dependencias del proyecto.

Cada fase es un PR independiente y desplegable: al final de cada una la app funciona y está publicada.

> **Estado:** Fase 0 ✅ · Fase 1 ✅ · Fase 2 ✅ · Fase 3 ✅ · Fase 4 ✅ · Fase 5 ✅ · Fase 6 ✅ · Fase 7 pendiente.

---

## Estado de partida

| Aspecto | Situación |
|---|---|
| Código | `index.html` con CSS y JS embebidos, ES5, IIFE |
| Estado | `setInterval` decrementando un contador → se congela en segundo plano |
| Persistencia | `localStorage` solo de ajustes y series completadas; la sesión en curso se pierde al recargar |
| Tests | Ninguno |
| Distribución | Estático; sin PWA ni offline |
| Accesibilidad | ARIA básico, `aria-live` en el botón, modal sin focus trap |
| README | Desactualizado respecto a la funcionalidad real |

---

## Decisiones técnicas

- **Módulos ES nativos** servidos directamente; sin build ni transpilación.
- **Lógica pura separada de la UI**: motor de temporizador y máquina de sesión sin DOM, con reloj inyectable → testeables con `node:test`.
- **`node:test`** (incluido en Node 18+) para tests unitarios.
- **E2E sin librerías**: script propio sobre el protocolo CDP de Chromium usando el `WebSocket` nativo de Node (`tests/e2e/smoke.mjs`).
- **Servidor local propio** de ~60 líneas con `node:http` (`tools/serve.mjs`): necesario porque los módulos ES no funcionan con `file://`.
- **localStorage** para ajustes; **IndexedDB** para historial (con fallback y export/import JSON).
- **Service worker escrito a mano**: precache del shell, versión de caché y aviso de actualización.
- **Sin backend**: todo local.
- **Sistema de diseño por variables CSS**; tipografía del sistema (sin fuentes externas).

### Estructura objetivo

```
SeriesGym/
├─ index.html
├─ manifest.webmanifest
├─ sw.js
├─ package.json                # solo scripts; sin dependencias
├─ vercel.json                 # cabeceras de sw.js y manifest
├─ .vercelignore
├─ src/
│  ├─ css/
│  │  ├─ tokens.css            # variables de tema (dark/light)
│  │  ├─ base.css              # reset, layout, controles, ajustes
│  │  └─ components.css        # anillo, series, modal, historial, stats
│  └─ js/
│     ├─ config.js             # constantes y valores por defecto
│     ├─ main.js               # arranque y cableado
│     ├─ core/
│     │  ├─ timer.js           # motor por timestamps, reloj inyectable
│     │  ├─ workout.js         # máquina de estados: serie → descanso → serie
│     │  ├─ settings.js        # defaults, validación, migración
│     │  └─ format.js          # formateo de tiempo/fechas
│     ├─ storage/
│     │  ├─ settings-store.js  # localStorage
│     │  └─ history-store.js   # IndexedDB + export/import
│     ├─ platform/
│     │  ├─ audio.js           # WebAudio desbloqueado, volumen, chimes
│     │  ├─ wake-lock.js       # Screen Wake Lock con re-adquisición
│     │  ├─ notifications.js   # permiso + aviso en segundo plano
│     │  └─ haptics.js         # vibración con fallback
│     ├─ ui/
│     │  ├─ render.js          # pintado del temporizador y progreso
│     │  ├─ dialog.js          # <dialog> nativo + focus trap
│     │  ├─ settings-panel.js
│     │  └─ history-view.js
│     └─ pwa/register-sw.js
├─ assets/icons/               # 192, 512, maskable, apple-touch
├─ tests/
│  ├─ unit/*.test.js
│  └─ e2e/smoke.mjs
├─ tools/serve.mjs
└─ .github/workflows/ci.yml
```

### Modelo de datos

```js
// settings (localStorage, versionado)
{ version: 1, theme: 'dark'|'light', sound: true, volume: 0.7,
  duration: 3 /* minutos de descanso */, seriesCount: 3, notify: false }

// sesión en curso (localStorage, recuperable al recargar)
{ phase: 'rest'|'ready'|'done', restSeries, finalRest, seriesIndex,
  endsAt, remainingMs, running, completed: [1,2,3] }

// sesión histórica (IndexedDB, store 'sessions')
{ id, startedAt, endedAt, restSeconds, totalSeries, completedSeries,
  series: [{ index, startedAt, endedAt, seconds }] }
```

### Máquina de estados

El temporizador cuenta **descansos**, no series.

```
idle ──marcar serie──► rest (descanso de esa serie)
rest ──0 / saltar──► ready  (si no era la última)  → marcar siguiente serie
rest ──0 / saltar──► done   (si era el descanso final)
idle|ready ──start──► rest manual ──0──► ready
rest ──pause──► rest (pausado) ──resume──► rest
cualquier fase ──reset──► idle
```

---

## Fase 0 — Fundaciones y paridad (PR 1)

**Objetivo:** separar el proyecto en archivos nativos sin cambiar comportamiento, y montar la infraestructura de tests.

- [x] `index.html` solo con estructura; CSS en `src/css/{tokens,base,components}.css`.
- [x] JS en módulos ES: `config`, `core/format`, `storage/settings-store`, `platform/{audio,haptics}`, `ui/render`, `main`.
- [x] Eliminar código muerto (`resetTimer`).
- [x] `package.json` solo con scripts (`dev`, `test`, `check`), sin dependencias.
- [x] `tools/serve.mjs`: servidor estático con MIME correctos y sin caché.
- [x] Tests unitarios de `format` y `settings-store` con `node:test` (localStorage simulado).
- [x] `tests/e2e/smoke.mjs`: arranca Chromium headless por CDP y recorre iniciar/pausar, series, reinicio, ajustes y persistencia.
- [x] `.gitignore`, `.editorconfig`, README con requisitos y comandos.
- [x] Verificación visual en 360px, 768px y landscape.

**Criterio de aceptación:** la app se ve y se comporta igual; `npm test` y `npm run check` en verde; e2e de humo pasa; 0 errores en consola; documentado que hace falta servidor local (no `file://`).

**Riesgo:** romper detalles visuales al trocear el CSS → revisión en 3 viewports y mismas variables/valores.

---

## Fase 1 — Temporizador correcto y sesión recuperable (PR 2)

- [x] Motor `core/timer.js` basado en timestamps (`endsAt`) + `requestAnimationFrame` para el anillo; el texto cambia solo al cambiar el segundo.
- [x] Recalcular al volver a la pestaña/app (`visibilitychange`, `pageshow`).
- [x] Deriva eliminada por diseño; test con reloj falso que simula 3 min con ticks irregulares.
- [x] Al terminar, el temporizador vuelve a la duración completa (hoy queda muerto en 00:00).
- [x] Persistir la sesión en cada transición; restaurar al recargar (tiempo, fase, series).
- [x] Si al volver ya expiró, disparar el aviso una sola vez.
- [x] Tests unitarios: deriva, pausa/reanudación, expiración en background, restauración.

**Criterio de aceptación:** 3 minutos en background dan un tiempo exacto al volver; recargar a mitad conserva el estado; `core/timer.js` con cobertura > 90 %.

---

## Fase 2 — Ajustes sólidos, temas y sonido (PR 3)

- [x] Validación central en `core/settings.js`: duración 1–99 min, series 1–20, volumen 0–1; saneo de datos corruptos y migración por `version`.
- [x] Nunca resetear en silencio: con sesión activa, aplicar al siguiente ciclo o pedir confirmación.
- [x] Tema claro/oscuro; la primera visita usa `prefers-color-scheme` y el botón alterna entre ambos.
- [x] Panel de ajustes con animación por altura real, cierre con Escape y clic fuera; sin recortes.
- [x] Sonido: desbloqueo de `AudioContext` en el primer gesto, volumen, chimes distintos (descanso, descanso final, entrenamiento).
- [x] Botón de sonido y toggle unificados en una sola fuente de verdad.
- [x] Tests de validación, migración y prioridad de tema.

**Criterio de aceptación:** ajustes inválidos no rompen la app; no hay resets involuntarios; la primera visita sigue al sistema y el botón alterna claro/oscuro; el sonido funciona tras el primer toque en iOS/Android.

---

## Fase 3 — Descanso por serie (PR 4)

- [x] `core/workout.js` con la máquina de estados `idle | rest | ready | done`, sin DOM.
- [x] Ajustes: la duración es el **descanso**; número de series configurable.
- [x] Cada serie marcada inicia su descanso; el de la última serie es el descanso final.
- [x] El entrenamiento solo se completa al acabar (o saltar) el descanso final.
- [x] Marcar/desmarcar series a mano, con la siguiente resaltada.
- [x] Distinción visual y sonora entre descanso normal y final.
- [x] Reinicio con **deshacer** de 5 s (toast con acción).
- [x] Tests unitarios de la máquina completa, incluidos saltos y descanso final.

**Criterio de aceptación:** marcar la última serie no completa el entrenamiento; este termina cuando acaba su descanso.

---

## Fase 4 — Accesibilidad de verdad (PR 5)

- [x] Sustituir el modal por `<dialog>` nativo con `showModal()` → focus trap, Escape e inercia del fondo.
- [x] `aria-live="polite"` en región separada solo para hitos; quitar `aria-live` del botón del temporizador.
- [x] Anuncios no repetitivos por segundo; texto accesible coherente en el anillo.
- [x] Atajos: `Espacio` iniciar/pausar, `R` reiniciar, `S` saltar descanso; documentados en la UI.
- [x] Contraste AA en ambos temas, foco visible, `prefers-reduced-motion` respetado también por el anillo.
- [x] Prueba con lector de pantalla (VoiceOver/TalkBack) y checklist manual.
- [x] `tests/e2e/a11y.mjs`: volcado del árbol accesible vía CDP y comprobación de nombres/roles de los controles.

**Criterio de aceptación:** recorrido completo solo con teclado y solo con lector de pantalla; 0 controles sin nombre accesible; contraste AA verificado.

---

## Fase 5 — Historial y estadísticas (PR 6)

- [x] `storage/history-store.js` sobre IndexedDB con fallback a `localStorage` (modo privado) y manejo de cuota.
- [x] Guardar cada sesión completada con sus series y duraciones reales.
- [x] Vista "Progreso": hoy, racha de días, series de la semana, gráfico de barras en SVG puro, últimos entrenamientos.
- [x] Exportar/importar JSON y borrar historial con confirmación.
- [x] No bloquear el arranque si la BD falla.
- [x] Tests: esquema, migración, export/import round-trip, fallback.

**Criterio de aceptación:** tras un entrenamiento aparece en el historial y sobrevive a recargas; exportar/importar restaura los datos; en modo privado la app no se rompe.

---

## Fase 6 — PWA, pantalla encendida y avisos (PR 7)

- [x] `manifest.webmanifest`: `standalone`, `theme-color`, `lang: es`, iconos 192/512 + maskable + apple-touch.
- [x] `sw.js` a mano: precache del shell, estrategia de actualización con aviso, offline completo.
- [x] Screen Wake Lock durante la cuenta atrás, re-adquirido al volver; liberado al pausar/terminar.
- [x] Notificaciones locales al terminar en segundo plano, con permiso pedido en contexto y degradación limpia donde no exista soporte.
- [x] Instrucciones de instalación iOS/Android.
- [x] Verificación offline automatizada con Chromium (CDP).
- [ ] Instalación real en Android e iOS (prueba manual pendiente).

**Criterio de aceptación:** instalable, arranca sin red, mantiene la pantalla encendida durante la serie y avisa al terminar en segundo plano (donde la plataforma lo permita).

**Límite conocido:** iOS no permite notificaciones locales desde JS en PWA; allí el aviso será sonido + vibración + estado al volver.

---

## Fase 7 — CI, despliegue y documentación (PR 8)

- [ ] `ci.yml`: `node --check`, tests unitarios, e2e CDP (Chromium preinstalado en `ubuntu-latest`) y verificación de que los assets del precache existen.
- [ ] Despliegue en Vercel conectado a `main` (sin build) con `vercel.json`, cabeceras de `sw.js`/manifest y `.vercelignore`.
- [ ] README final: capturas, características, instalación, desarrollo, arquitectura, tests y decisiones.
- [ ] `CHANGELOG.md` y versión en `package.json`.
- [ ] Revisión final en móvil real (Android + iOS): instalación, offline, wake lock, sonido, vibración.

**Criterio de aceptación:** un PR no se mergea con CI en rojo; `main` se despliega solo en Vercel; otra persona levanta el proyecto en < 5 min.

---

## Trazabilidad con la revisión inicial

| Mejora detectada | Fase |
|---|---|
| Timer se congela en segundo plano | 1 |
| Timer muerto en 00:00 | 1 |
| Sesión no persiste | 1 |
| Validación de ajustes | 2 |
| Reset silencioso al cambiar ajustes | 2 |
| `prefers-color-scheme` ignorado | 2 |
| Modal sin focus trap | 4 |
| `aria-live` ruidoso | 4 |
| Código muerto (`resetTimer`) | 0 |
| Descanso por serie y cierre tras el descanso final | 3 |
| Chimes distintos + volumen | 2 |
| Undo / confirmación de reinicio | 3 |
| Historial y estadísticas | 5 |
| Anillo fluido / reduced motion | 1 y 4 |
| PWA instalable + offline | 6 |
| Wake Lock | 6 |
| Notificaciones | 6 |
| Deploy + CI | 7 |
| Separar CSS/JS + módulos ES | 0 |
| Tests | 0, 1, 3, 5 |
| README desactualizado | 0 y 7 |
| Lint/format | 0 (estilo documentado + `node --check`) |
| Metadatos / Open Graph / theme-color | 6 |
| i18n | Fuera de alcance (solo español) |

---

## Estimación

| Fase | Alcance | Esfuerzo |
|---|---|---|
| 0 | Fundaciones + paridad | 1 sesión |
| 1 | Timer + sesión | 1–2 sesiones |
| 2 | Ajustes, tema, sonido | 1 sesión |
| 3 | Serie + descanso | 1–2 sesiones |
| 4 | Accesibilidad | 1 sesión |
| 5 | Historial y stats | 2 sesiones |
| 6 | PWA y móvil | 2 sesiones |
| 7 | CI, deploy, docs | 1 sesión |

**Total: ~10–12 sesiones.** Cada fase deja la app mejor y publicable.

---

## Riesgos

- **Refactor sin tests** → Fase 0 añade tests unitarios y e2e de humo antes de tocar la lógica.
- **Módulos ES y `file://`** → el proyecto requiere servidor local; se incluye `tools/serve.mjs` y se documenta.
- **Sin librerías de a11y/performance** → auditoría manual con checklist y árbol accesible vía CDP.
- **IndexedDB desalojada o bloqueada** (modo privado, iOS) → fallback + export/import.
- **Políticas de autoplay** → desbloquear audio en el primer gesto y ofrecer alternativa visual.
- **Notificaciones no soportadas en iOS PWA** → degradar y avisar en pantalla al volver.
- **Service worker sirviendo versión vieja** → caché versionada + prompt de actualización.
- **E2E casero frágil** → el script CDP se limita a flujos de humo y tolera cambios de versión de Chromium.

## Definición de "hecho" (global)

- `node --test` y `npm run check` en verde; e2e de humo pasando.
- Sin errores ni warnings en consola.
- Funciona en 360px, 768px, landscape y desktop; probado con teclado.
- Contraste AA y 0 controles sin nombre accesible (desde Fase 4); instalable (desde Fase 6).
- README actualizado en cada fase que cambie comportamiento.
- Sin regresiones de datos: la migración conserva ajustes previos.

## Preguntas abiertas

- **Compatibilidad:** navegadores objetivo → Chrome/Edge/Firefox/Safari actuales + iOS 16.4+ (propuesta).
- **Idioma:** solo español (propuesta) o preparar i18n desde ya.
