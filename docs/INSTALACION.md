# Instalar SeriesGym

SeriesGym es una PWA (aplicación web progresiva): se instala desde el navegador, se abre sin barra de direcciones y funciona sin conexión después de la primera visita.

## Android (Chrome, Edge, Samsung Internet)

1. Abre la URL de la app.
2. Menú del navegador → **Instalar aplicación** o **Añadir a pantalla de inicio**.
3. Abre SeriesGym desde el icono nuevo.

También puede aparecer un aviso de instalación en la parte inferior.

## iPhone / iPad (Safari)

1. Abre la app **en Safari** (en iOS, Chrome no permite añadir PWA).
2. Botón Compartir → **Añadir a pantalla de inicio**.
3. Confirma y ábrela desde el icono.

Con la app añadida, la barra de estado se integra con el tema y la app arranca a pantalla completa.

## Escritorio (Chrome / Edge)

Usa el icono de instalar de la barra de direcciones o el menú → **Instalar SeriesGym**.

## Sin conexión

En la primera visita con red, el service worker precarga la app completa. A partir de ahí:

- La app arranca y funciona sin conexión.
- El historial y los ajustes siguen disponibles (son locales).
- Las peticiones se intentan primero a la red para no quedarte con una versión vieja; si fallan, se sirve la copia en caché.

Cuando hay una versión nueva aparece un aviso **«Nueva versión disponible»** con el botón **Recargar**.

## Notificaciones

1. Abre ⚙️ → activa **Avisos del sistema**.
2. Concede el permiso cuando el navegador lo pida.
3. Los avisos se envían cuando el temporizador termina **con la app en segundo plano**.

Limitaciones:

- En iOS, las PWA no permiten notificaciones locales creadas desde JavaScript. Allí el aviso es sonido, vibración y el diálogo al volver a la app.
- El navegador puede limitar los temporizadores de las pestañas ocultas: el aviso puede llegar con unos segundos de retraso. El temporizador en sí no se desvía porque usa marcas de tiempo.
- Si el sistema congela la pestaña, el aviso se muestra al volver.

## Pantalla encendida

Mientras hay una cuenta atrás en marcha, la app pide un **Screen Wake Lock** para que la pantalla no se apague. Se libera al pausar o terminar.

- Compatible con Chrome/Edge en Android y escritorio, y Safari en iOS 16.4+.
- Si el navegador no lo soporta, la app funciona igual.

## Comprobar la PWA

```bash
npm run pwa
```

El test comprueba manifest, iconos, service worker, arranque offline, wake lock y el envío de una notificación con la página oculta.
