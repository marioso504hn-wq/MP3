# Reproductor Simple (Local + Online)

Proyecto: reproductor de música sencillo que:
- Guarda canciones locales en **IndexedDB** para que permanezcan entre sesiones.
- Permite importar archivos index (`.m3u`, `.m3u8`, `.txt`, `.json`) y almacenar las URLs como **favoritos** para reproducir en línea.
- Interfaz minimalista y todo en una sola página (HTML/CSS/JS).

## Archivos
- `index.html` — interfaz.
- `styles.css` — estilos.
- `app.js` — lógica (IndexedDB, parsing, reproducción).
- `LICENSE` — licencia (MIT sugerida).

## Cómo usar
1. Abre `index.html` en un navegador moderno (Chrome, Edge, Firefox).
2. Añade archivos locales con "Añadir archivos locales" o arrástralos al área.
3. Usa "Importar archivo index" para agregar múltiples URLs desde un `.m3u` o `.json`.
4. Guarda/recupera favoritos desde `localStorage`. La biblioteca local se guarda en `IndexedDB`.
5. Puedes exportar los favoritos a `favorites.json` y la metadata de la biblioteca a `library-meta.json`.

## Notas técnicas
- Los blobs de audio se guardan en IndexedDB. Algunos navegadores pueden limitar espacio.
- Para reproducir URLs remotas la URL debe permitir acceso CORS; si no, el navegador bloqueará la reproducción.
- Si quieres que archivos locales estén disponibles como URLs públicas (para añadir a favoritos como streaming), súbelos a un hosting (GitHub Pages, S3, un servidor) y agrega la URL.

## Subir a GitHub / Deploy en GitHub Pages
1. Crea repo:
   ```bash
   git init
   git add .
   git commit -m "Initial commit - simple music player"
   git branch -M main
   git remote add origin https://github.com/tu-usuario/tu-repo.git
   git push -u origin main
