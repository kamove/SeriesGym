# Accesibilidad — SeriesGym

Objetivo: que el entrenamiento completo se pueda hacer con teclado, con lector de pantalla y con movimiento reducido, en tema claro y oscuro.

## Qué se ha implementado

### Diálogo nativo
El aviso de fin de serie/entrenamiento usa `<dialog>` con `showModal()`:

- Atrapa el foco y hace inerte el resto de la página.
- `Escape` lo cierra.
- Devuelve el foco al elemento que lo abrió.
- `aria-labelledby` y `aria-describedby` enlazan título y mensaje.

### Anuncios
- El temporizador **ya no es una región viva**: no anuncia cada segundo.
- Una región `role="status"` con `aria-live="polite"` anuncia solo hitos:
  - «Serie 2 completada. Descanso de 3 minutos.»
  - «Descanso terminado. Haz la serie 3.»
  - «Entrenamiento completado. 3 series.»
  - «Serie 1 pendiente.» al desmarcar.
- El nombre accesible del temporizador incluye fase, serie y tiempo, y se puede consultar al enfocarlo.
- La insignia de fase distingue «Descanso», «Descanso final», «Serie N» y «Completado».

### Teclado
| Tecla | Acción |
|---|---|
| `Espacio` | Iniciar / pausar (cuando el foco no está en un control) |
| `R` | Reiniciar (con opción de deshacer) |
| `S` | Saltar descanso o cuenta atrás (si está disponible) |
| `Escape` | Cerrar diálogo o panel de ajustes |
| `Tab` / `Shift+Tab` | Navegar por los controles |

Los botones llevan `aria-keyshortcuts` y hay una leyenda visible en dispositivos con teclado.

### Series
- Contenedor con `role="group"` y nombre «Series de entrenamiento».
- Cada botón expone `aria-pressed` además del color, para no depender solo del color.
- Al marcar una serie no se reconstruyen los botones: el foco se conserva.

### Contraste y foco
- Paleta revisada para **AA (4.5:1)** en texto y **3:1** en bordes de controles.
- Botones rellenos usan `--primary-strong` con texto blanco; las series completadas usan texto oscuro sobre verde.
- Foco visible en botones, inputs, sliders y toggles (incluido el toggle, cuyo checkbox real es transparente).

### Movimiento reducido
Con `prefers-reduced-motion: reduce`:

- Se desactivan animaciones y transiciones CSS.
- El anillo de progreso deja de actualizarse en cada frame y solo cambia al cambiar el segundo.

## Comprobaciones automáticas

```bash
npm test        # incluye tests de contraste de la paleta (AA y 3:1)
npm run a11y    # nombres accesibles, grupo de series, live region, diálogo y atajos
```

`tests/e2e/a11y.mjs` recorre el árbol de accesibilidad real de Chromium vía CDP:

- Todos los botones tienen nombre (Ajustes, tema con siguiente estado, sonido, reinicio, series).
- El grupo de series y `aria-pressed` están presentes.
- La región viva existe y el temporizador no es `aria-live`.
- El panel de ajustes expone nombres para duración, series, descanso, volumen y sonido.
- El diálogo tiene rol `dialog`, nombre del título y el foco dentro.
- `Escape` cierra el diálogo y el panel.
- `Espacio` y `R` funcionan.

## Checklist manual (lector de pantalla)

Probar al menos en un escritorio y un móvil real.

### VoiceOver (macOS: Cmd+F5 / iOS: ajustes de accesibilidad)
- [ ] Al cargar se lee «Temporizador 03:00. Toca para iniciar» y los botones de serie.
- [ ] `Tab` recorre tema, ajustes, temporizador, series, sonido y reinicio.
- [ ] Al iniciar, no se anuncia cada segundo.
- [ ] Al terminar una serie se anuncia el hito una sola vez.
- [ ] El diálogo se lee completo y el foco no sale de él.
- [ ] `Escape` cierra y el foco vuelve al temporizador.
- [ ] Marcar una serie anuncia su estado (`aria-pressed`) sin perder el foco.

### NVDA (Windows)
- [ ] Navegación por landmarks: existe `main`.
- [ ] Los toggles se anuncian como casilla marcada/no marcada.
- [ ] El slider de volumen anuncia nombre y porcentaje.
- [ ] El temporizador no genera ruido cada segundo.

### TalkBack (Android)
- [ ] Deslizar recorre los controles en orden lógico.
- [ ] El diálogo atrapa el foco y se cierra con el gesto de atrás.
- [ ] La insignia de fase («DESCANSO», «DESCANSO FINAL», «SERIE N», «COMPLETADO») se entiende sin depender del color.

### Solo teclado
- [ ] Completar una serie y un descanso sin ratón.
- [ ] Saltar descanso con `S` y reiniciar con `R`.
- [ ] Llegar al botón «Deshacer» del toast con `Tab`.

### Movimiento reducido
- [ ] Activar la preferencia en el sistema y comprobar que no hay animaciones y que el anillo cambia por segundos.

## Limitaciones conocidas

- `inert` requiere navegadores recientes (Chrome 102+, Safari 15.5+). En versiones anteriores el panel cerrado sigue siendo enfocable aunque esté recortado.
- Los iconos son emoji con `aria-label`; algunos lectores pueden leer el emoji y la etiqueta. La etiqueta tiene prioridad.
- Las notificaciones del sistema con la app en segundo plano son limitadas en iOS; se abordan en la fase de PWA.
- El contraste se verifica sobre los tokens, no sobre capturas con antialiasing.
