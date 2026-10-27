# Desplegar en Vercel

SeriesGym es un sitio **estático** (HTML, CSS y módulos ES) sin paso de compilación. Vercel lo sirve tal cual, con HTTPS, que es lo que necesita la PWA y el service worker.

## Cómo funciona

El repositorio está conectado a Vercel y la rama de producción es **`main`**. Al hacer push a `main`, Vercel crea un despliegue nuevo automáticamente. No hace falta subir nada a mano.

```
git push origin main  →  Vercel detecta el cambio  →  despliegue en producción
```

## Configuración del proyecto (una sola vez)

En Vercel → proyecto → **Settings → Build & Development**:

| Ajuste | Valor |
|---|---|
| Framework Preset | **Other** |
| Root Directory | `.` (raíz del repo) |
| Build Command | **vacío** (sin build) |
| Output Directory | **vacío** (Vercel sirve la raíz) |
| Install Command | `npm install` (no hay dependencias) o vacío |

El `package.json` no tiene script `build` a propósito: la app no se compila. Si el proyecto tiene configurado `npm run build` de antes, **bórralo**; fallaría porque no existe.

`vercel.json` añade las cabeceras necesarias:

- `sw.js` sin caché larga, para que las actualizaciones del service worker se detecten.
- `manifest.webmanifest` con su tipo MIME correcto.

`.vercelignore` deja fuera tests, herramientas y documentación; solo se publica la app.

## Flujo recomendado con la rama actual

Los cambios están en `feature/mejoras-timer`. Antes de tocar producción:

### 1. Subir la rama y probar el preview

```bash
git push -u origin feature/mejoras-timer
```

Vercel crea automáticamente un **Preview Deployment** para esa rama (si la integración de Git está activa). Abre su URL y comprueba:

- La app carga y el temporizador funciona.
- En DevTools → Application: manifest sin errores, service worker **activated and running**.
- Sin conexión (DevTools → Network → Offline) la app sigue arrancando.
- El historial, los ajustes y las series se guardan.

Los previews tienen su propio origen: el `localStorage` e IndexedDB del preview están separados de producción.

### 2. Fusionar a main

Cuando el preview esté bien:

```bash
git checkout main
git pull origin main
git merge feature/mejoras-timer
git push origin main
```

También vale abrir un Pull Request en GitHub y fusionarlo; Vercel desplegará `main` igualmente.

### 3. Comprobar producción

- Abre la URL de producción y recarga una vez.
- Si aparece **«Nueva versión disponible · Recargar»**, pulsa Recargar (es el aviso del service worker).
- Comprueba `/manifest.webmanifest` y `/sw.js` (deben responder 200).
- Instala la PWA desde el navegador y prueba el modo offline.

## Notas y problemas típicos

**El deploy falla con `npm run build`**
→ Settings → Build & Development: borra el Build Command. Este proyecto no compila.

**La app funciona pero no se instala**
→ Debe servirse por HTTPS (Vercel lo hace) y el manifest debe responder 200. Revisa DevTools → Application → Manifest. En iOS hay que abrir en Safari y usar «Añadir a pantalla de inicio».

**Sigue apareciendo la versión anterior**
→ El service worker está sirviendo caché. Recarga con el aviso de nueva versión o, en DevTools → Application → Service Workers, pulsa *Update*. `vercel.json` ya evita que `sw.js` se cachee demasiado.

**Los datos no aparecen en producción**
→ Ajustes, sesión e historial son locales al origen. Lo que probaste en el preview no se copia a producción (puedes exportar/importar el historial desde 📈 Progreso).

**Rutas**
→ Todas las rutas de la app son relativas (`./src/...`), así que funciona en la raíz del dominio.

## Alternativa por CLI

Si alguna vez no quieres pasar por Git:

```bash
npx vercel        # preview
npx vercel --prod # producción
```

Pero el flujo normal del proyecto es el de Git: push a `main` y listo.
