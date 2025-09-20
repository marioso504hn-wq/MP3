/* Reproductor Simple
   - IndexedDB para almacenar blobs de audio (biblioteca local)
   - localStorage para favoritos (URLs)
   - Soporta importar archivos index: .m3u / .m3u8 / .txt / .json
*/

(() => {
  // -------------------------
  // Helpers: IndexedDB simple
  // -------------------------
  const DB_NAME = 'music-player-db';
  const DB_VERSION = 1;
  const STORE = 'songs';

  function openDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function dbPut(song) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(song);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function dbGetAll() {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).getAll();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function dbDelete(id) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(id);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  }

  // -------------------------
  // Favoritos (URLs) en localStorage
  // -------------------------
  const FAV_KEY = 'mp_favorites_v1';

  function loadFavorites() {
    try {
      const raw = localStorage.getItem(FAV_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }
  function saveFavorites(list) {
    localStorage.setItem(FAV_KEY, JSON.stringify(list));
  }

  // -------------------------
  // UI refs
  // -------------------------
  const localFilesInput = document.getElementById('localFilesInput');
  const indexFileInput = document.getElementById('indexFileInput');
  const dropZone = document.getElementById('dropZone');
  const localList = document.getElementById('localList');
  const favList = document.getElementById('favList');
  const urlInput = document.getElementById('urlInput');
  const addUrlBtn = document.getElementById('addUrlBtn');
  const searchFavs = document.getElementById('searchFavs');
  const audio = document.getElementById('audio');
  const nowPlaying = document.getElementById('nowPlaying');
  const playPauseBtn = document.getElementById('playPauseBtn');
  const prevBtn = document.getElementById('prevBtn');
  const nextBtn = document.getElementById('nextBtn');
  const seek = document.getElementById('seek');
  const time = document.getElementById('time');
  const scanLocalBtn = document.getElementById('scanLocalBtn');
  const exportFavsBtn = document.getElementById('exportFavsBtn');
  const exportLibraryBtn = document.getElementById('exportLibraryBtn');

  // -------------------------
  // App state
  // -------------------------
  let library = []; // local songs: {id, name, blob, type, size, addedAt}
  let favorites = loadFavorites(); // online URLs: {id, title, url, addedAt}
  let playlist = []; // queue of items {type:'local'|'url', id, url, title}
  let currentIndex = -1;

  // -------------------------
  // Utility functions
  // -------------------------
  function uid(prefix = '') {
    return prefix + Math.random().toString(36).slice(2, 9);
  }

  function formatTime(sec) {
    if (!isFinite(sec)) return '00:00';
    const s = Math.floor(sec % 60).toString().padStart(2, '0');
    const m = Math.floor(sec / 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  }

  // -------------------------
  // Library functions
  // -------------------------
  async function addLocalFile(file) {
    const id = uid('loc_');
    const blob = file.slice(0, file.size, file.type); // clone
    const song = {
      id,
      name: file.name,
      blob,
      type: file.type,
      size: file.size,
      addedAt: Date.now()
    };
    await dbPut(song);
    library.push(song);
    renderLibrary();
  }

  async function loadLibraryFromDB() {
    library = await dbGetAll();
    // ensure sorted by addedAt desc
    library.sort((a,b)=>b.addedAt - a.addedAt);
    renderLibrary();
  }

  async function removeLocalSong(id) {
    await dbDelete(id);
    library = library.filter(s => s.id !== id);
    renderLibrary();
  }

  // -------------------------
  // Favorites functions
  // -------------------------
  function addFavorite(title, url) {
    const id = uid('fav_');
    const item = { id, title: title || url, url, addedAt: Date.now() };
    favorites.unshift(item);
    saveFavorites(favorites);
    renderFavorites();
  }

  function removeFavorite(id) {
    favorites = favorites.filter(f => f.id !== id);
    saveFavorites(favorites);
    renderFavorites();
  }

  // -------------------------
  // Index (m3u/txt/json) parsing
  // -------------------------
  async function parseIndexFile(file) {
    const txt = await file.text();
    const name = file.name.toLowerCase();
    let urls = [];

    if (name.endsWith('.json')) {
      try {
        const data = JSON.parse(txt);
        // Accept either array of strings or array of {title,url}
        if (Array.isArray(data)) {
          data.forEach(it => {
            if (typeof it === 'string') urls.push({title: it, url: it});
            else if (it && it.url) urls.push({title: it.title || it.url, url: it.url});
          });
        }
      } catch(err){
        console.warn('JSON parse failed', err);
      }
    } else {
      // treat as m3u / txt: lines with URLs ignoring comments starting with #
      const lines = txt.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      for (const l of lines) {
        if (l.startsWith('#')) {
          // m3u may have metadata lines like #EXTINF:123,Title - Artist
          // try to extract title
          const ext = l.match(/^#EXTINF:[^,]*,(.*)$/i);
          if (ext && ext[1]) {
            // store as pending title for next url (but we'll do simple approach)
            // (we won't implement multi-line mapping to keep code compact)
          }
          continue;
        }
        // if looks like URL or file path
        if (/^(https?:\/\/|\/\/)/i.test(l) || /^[\w\-\.\/\\:]+$/i.test(l)) {
          urls.push({title: l, url: l});
        }
      }
    }
    // Add parsed urls to favorites
    urls.forEach(u => addFavorite(u.title, u.url));
    return urls;
  }

  // -------------------------
  // Rendering
  // -------------------------
  function renderLibrary() {
    localList.innerHTML = '';
    if (library.length === 0) {
      localList.innerHTML = '<li class="muted">Tu biblioteca local está vacía.</li>';
      return;
    }
    library.forEach(song => {
      const li = document.createElement('li');
      const meta = document.createElement('div');
      meta.className = 'media-meta';
      const title = document.createElement('div');
      title.className = 'title';
      title.textContent = song.name;
      const sub = document.createElement('div');
      sub.className = 'sub';
      sub.textContent = `${Math.round(song.size/1024)} KB • ${new Date(song.addedAt).toLocaleString()}`;
      meta.appendChild(title);
      meta.appendChild(sub);

      const actions = document.createElement('div');
      actions.className = 'actions';
      const playBtn = makeBtn('▶', 'Reproducir', async () => {
        // Create object URL and queue/play
        const url = URL.createObjectURL(song.blob);
        queueAndPlay({type:'local', id: song.id, url, title: song.name});
      });
      const favBtn = makeBtn('♡', 'Añadir a favoritos (subir en línea)', async () => {
        // can't upload blob as url; but allow user to export -> they can host it and add URL.
        alert('Para usar esta canción como "online" sube el archivo a un host y luego pega la URL en "Agregar URL".');
      });
      const delBtn = makeBtn('🗑', 'Eliminar', async () => {
        if (confirm('Eliminar canción local de la biblioteca?')) {
          await removeLocalSong(song.id);
        }
      });
      actions.appendChild(playBtn);
      actions.appendChild(favBtn);
      actions.appendChild(delBtn);

      li.appendChild(meta);
      li.appendChild(actions);
      localList.appendChild(li);
    });
  }

  function renderFavorites(filter='') {
    favList.innerHTML = '';
    const list = favorites.filter(f => f.title.toLowerCase().includes(filter.toLowerCase()) || f.url.toLowerCase().includes(filter.toLowerCase()));
    if (list.length === 0) {
      favList.innerHTML = '<li class="muted">No hay favoritos.</li>';
      return;
    }
    list.forEach(item => {
      const li = document.createElement('li');
      const meta = document.createElement('div');
      meta.className = 'media-meta';
      const title = document.createElement('div');
      title.className = 'title';
      title.textContent = item.title;
      const sub = document.createElement('div');
      sub.className = 'sub';
      sub.textContent = item.url;
      meta.appendChild(title);
      meta.appendChild(sub);

      const actions = document.createElement('div');
      const playBtn = makeBtn('▶', 'Reproducir', () => {
        queueAndPlay({type:'url', id: item.id, url: item.url, title: item.title});
      });
      const copyBtn = makeBtn('🔗', 'Copiar URL', () => {
        navigator.clipboard?.writeText(item.url).then(()=>alert('URL copiada'));
      });
      const delBtn = makeBtn('🗑', 'Eliminar favorito', () => {
        if(confirm('Eliminar favorito?')) removeFavorite(item.id);
      });
      actions.appendChild(playBtn);
      actions.appendChild(copyBtn);
      actions.appendChild(delBtn);

      li.appendChild(meta);
      li.appendChild(actions);
      favList.appendChild(li);
    });
  }

  function makeBtn(text, title, onClick) {
    const b = document.createElement('button');
    b.className = 'btn';
    b.textContent = text;
    b.title = title;
    b.addEventListener('click', onClick);
    return b;
  }

  // -------------------------
  // Playback / playlist
  // -------------------------
  function queueAndPlay(item) {
    // if playing something else, put new item next
    playlist = [item]; // simple: replace queue with single item
    currentIndex = 0;
    playCurrent();
  }

  function playCurrent() {
    if (currentIndex < 0 || currentIndex >= playlist.length) return;
    const item = playlist[currentIndex];
    audio.src = item.url;
    audio.crossOrigin = "anonymous"; // for possibly remote resources
    audio.play().catch(err => {
      alert('Error al reproducir: ' + (err.message || err));
    });
    nowPlaying.textContent = `Reproduciendo: ${item.title}`;
    playPauseBtn.textContent = '⏸';
  }

  playPauseBtn.addEventListener('click', () => {
    if (audio.paused) {
      audio.play();
      playPauseBtn.textContent = '⏸';
    } else {
      audio.pause();
      playPauseBtn.textContent = '▶';
    }
  });

  prevBtn.addEventListener('click', () => {
    if (currentIndex > 0) currentIndex--;
    playCurrent();
  });
  nextBtn.addEventListener('click', () => {
    if (currentIndex < playlist.length - 1) {
      currentIndex++;
      playCurrent();
    }
  });

  audio.addEventListener('timeupdate', () => {
    if (!isFinite(audio.duration)) return;
    const pct = (audio.currentTime / audio.duration) * 100;
    seek.value = Math.min(100, pct);
    time.textContent = `${formatTime(audio.currentTime)} / ${formatTime(audio.duration)}`;
  });

  seek.addEventListener('input', () => {
    if (isFinite(audio.duration)) {
      const pct = Number(seek.value) / 100;
      audio.currentTime = pct * audio.duration;
    }
  });

  audio.addEventListener('ended', () => {
    // simple: stop
    playPauseBtn.textContent = '▶';
    nowPlaying.textContent = '— Nada reproduciendo —';
  });

  // -------------------------
  // Events: inputs, drag-drop, import
  // -------------------------
  localFilesInput.addEventListener('change', async (e) => {
    const files = Array.from(e.target.files || []);
    for (const f of files) await addLocalFile(f);
    localFilesInput.value = '';
  });

  dropZone.addEventListener('dragover', (ev) => {
    ev.preventDefault();
    dropZone.style.borderColor = '#cfe3ff';
  });
  dropZone.addEventListener('dragleave', (ev) => {
    dropZone.style.borderColor = '';
  });
  dropZone.addEventListener('drop', async (ev) => {
    ev.preventDefault();
    dropZone.style.borderColor = '';
    const files = Array.from(ev.dataTransfer.files || []);
    for (const f of files) {
      if (f.type.startsWith('audio/')) await addLocalFile(f);
    }
  });

  indexFileInput.addEventListener('change', async (e) => {
    const files = Array.from(e.target.files || []);
    for (const f of files) {
      await parseIndexFile(f);
    }
    indexFileInput.value = '';
  });

  addUrlBtn.addEventListener('click', () => {
    const url = urlInput.value && urlInput.value.trim();
    if (!url) return alert('Ingresa una URL válida');
    addFavorite(url, url);
    urlInput.value = '';
  });

  searchFavs.addEventListener('input', (e) => {
    renderFavorites(e.target.value);
  });

  scanLocalBtn.addEventListener('click', async () => {
    await loadLibraryFromDB();
    alert('Biblioteca recargada desde IndexedDB.');
  });

  exportFavsBtn.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(favorites, null, 2)], {type:'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'favorites.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });

  exportLibraryBtn.addEventListener('click', async () => {
    // Export metadata, not blobs (blobs are heavy)
    const meta = library.map(s => ({id:s.id, name:s.name, size:s.size, type:s.type, addedAt:s.addedAt}));
    const blob = new Blob([JSON.stringify(meta, null, 2)], {type:'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'library-meta.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });

  // -------------------------
  // On load
  // -------------------------
  (async function init(){
    await loadLibraryFromDB();
    renderFavorites();
  })();

})();
