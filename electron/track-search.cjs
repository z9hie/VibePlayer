const { execFile: defaultExecFile } = require('node:child_process');
const { existsSync: defaultExistsSync } = require('node:fs');
const path = require('node:path');
const { parseSoundCloudSearch } = require('./soundcloud.cjs');

const AUDIO_FORMAT = 'bestaudio[ext=m4a]/bestaudio';

function resolveBinaryPath({ isPackaged, resourcesPath, projectRoot, existsSync = defaultExistsSync }) {
  const candidates = isPackaged
    ? [path.join(resourcesPath, 'yt-dlp.exe')]
    : [path.join(projectRoot, 'public', 'yt-dlp.exe'), path.join(projectRoot, 'electron', 'bin', 'yt-dlp.exe')];
  const binary = candidates.find((candidate) => existsSync(candidate));
  if (!binary && isPackaged) {
    throw new Error('Не найден yt-dlp.exe. Полностью закрой VibePlayer через меню в трее и запусти снова. Если ошибка повторится, скачай плеер заново с vibecodrs.tech.');
  }
  if (!binary) throw new Error('Не найден yt-dlp.exe. Помести его в public/ и пересобери приложение.');
  return binary;
}

function parseTrack(stdout) {
  const line = String(stdout).split(/\r?\n/).find((value) => value.trim());
  if (!line) throw new Error('Трек не найден. Попробуй другое название или исполнителя.');
  let data;
  try {
    data = JSON.parse(line);
  } catch {
    throw new Error('yt-dlp вернул некорректный ответ. Обнови yt-dlp.exe и повтори поиск.');
  }
  if (!data || typeof data !== 'object') throw new Error('Трек не найден. Попробуй другой запрос.');
  if (data.is_live) throw new Error('Прямые эфиры не поддерживаются. Выбери обычный трек.');
  let stream;
  try {
    stream = new URL(data.url);
    if (stream.protocol !== 'https:' || stream.username || stream.password) throw new Error();
  } catch {
    throw new Error('Для этого трека нет доступного аудиопотока. Выбери другой трек.');
  }
  const id = typeof data.id === 'string' && /^[\w-]{11}$/.test(data.id) ? data.id : '';
  if (!id) throw new Error('yt-dlp не вернул идентификатор трека. Попробуй другой запрос.');
  return {
    id,
    title: data.track || data.title || 'Без названия',
    author: data.artist || data.creator || data.uploader || data.channel || 'Неизвестный исполнитель',
    cover: data.thumbnail || data.thumbnails?.at(-1)?.url || '',
    duration: Number.isFinite(data.duration) && data.duration > 0 ? data.duration : 0,
    streamUrl: stream.toString(),
  };
}

function extractionError(error, stderr, catalog, soundcloud) {
  const details = `${stderr || ''} ${error.message || ''}`;
  if (error.code === 'ENOENT') return new Error('Не удалось запустить yt-dlp.exe. Проверь наличие файла.');
  if (error.code === 'ABORT_ERR') return new Error('Предыдущий поиск отменён.');
  if (error.killed || /timed?\s*out|timeout/i.test(details)) {
    return new Error('Сервер не ответил вовремя. Проверь интернет и повтори поиск.');
  }
  if (soundcloud) {
    if (/429|too many requests/i.test(details)) return new Error('Слишком много запросов к SoundCloud. Повтори позже.');
    return new Error('Поиск SoundCloud временно недоступен. Проверь подключение или обнови yt-dlp.');
  }
  if (catalog && /network|connection|resolve|HTTP Error|unable to download/i.test(details)) {
    return new Error('Нет связи с YouTube Music. Проверь подключение и повтори поиск.');
  }
  if (/no video results|no matches|not found|unavailable|private video|removed/i.test(details)) {
    return new Error('Трек не найден или недоступен. Попробуй другой запрос.');
  }
  if (/sign in|confirm.*not a bot|not a bot|bot.?check|captcha/i.test(details)) {
    return new Error('YouTube требует входа или проверки, что запрос отправляет человек. Попробуй позже или выбери другой трек.');
  }
  if (/age.restricted/i.test(details)) return new Error('Для этого видео требуется подтвердить возраст в YouTube.');
  if (/geo.restricted|not available in your country/i.test(details)) return new Error('Это видео недоступно в твоём регионе.');
  if (/network|connection|resolve|HTTP Error|unable to download/i.test(details)) {
    return new Error('Не удалось получить аудиопоток. Проверь интернет и актуальность yt-dlp.exe.');
  }
  if (catalog) return new Error('Не удалось получить список песен. Повтори поиск или обнови yt-dlp.exe.');
  return new Error('Не удалось загрузить трек. Обнови yt-dlp.exe или попробуй другой запрос.');
}

function validateQuery(query) {
  if (typeof query !== 'string' || !query.trim() || query.trim().length > 300 || /[\u0000-\u001f]/.test(query)) {
    throw new Error('Введи название трека или исполнителя (до 300 символов).');
  }
}

function musicSearchUrl(query) {
  validateQuery(query);
  const url = new URL('https://music.youtube.com/search');
  url.searchParams.set('q', query.trim());
  url.hash = 'songs';
  return url.toString();
}

function parseMusicSearch(stdout) {
  let data;
  try {
    data = JSON.parse(String(stdout));
  } catch {
    throw new Error('yt-dlp вернул некорректный музыкальный каталог. Обнови yt-dlp.exe.');
  }
  if (!Array.isArray(data?.entries)) throw new Error('YouTube Music не вернул список песен. Повтори поиск позже.');
  const unique = new Map();
  for (const entry of data.entries) {
    if (!entry || typeof entry.id !== 'string' || !/^[\w-]{11}$/.test(entry.id) ||
        typeof entry.title !== 'string' || !entry.title.trim() || entry.is_live || entry._type === 'playlist') continue;
    if (unique.has(entry.id)) continue;
    const artists = Array.isArray(entry.artists) ? entry.artists.filter(a => typeof a === 'string').join(', ') : '';
    const author = [entry.artist, artists, entry.uploader, entry.channel].find(a => typeof a === 'string' && a.trim());
    unique.set(entry.id, {
      id: entry.id,
      title: entry.title.trim(),
      author: author?.replace(/\s*-\s*Topic$/i, '').trim() || 'YouTube Music',
      cover: entry.thumbnail || entry.thumbnails?.at(-1)?.url || `https://i.ytimg.com/vi/${entry.id}/hqdefault.jpg`,
      duration: Number.isFinite(entry.duration) && entry.duration > 0 ? entry.duration : 0,
    });
    if (unique.size === 12) break;
  }
  return [...unique.values()];
}

function createTrackSearch({ execFile = defaultExecFile, fetch: fetchMetadata = globalThis.fetch, queryCatalog, ...options }) {
  const controllers = new Map();
  const metadataCache = new Map();
  const catalogCache = new Map();
  const playbackCache = new Map();
  let pendingPlayback;
  let pendingCatalog;

  function cancelCatalog() {
    pendingCatalog = undefined;
    controllers.get('catalog')?.abort();
  }

  function clearPlayback() {
    pendingPlayback = undefined;
    controllers.get('playback')?.abort();
    playbackCache.clear();
  }

  async function loadCatalog(query, source) {
    if (source === 'soundcloud') return extract(`scsearch12:${query}`, 'catalog', source);
    if (queryCatalog) {
      const controller = new AbortController();
      controllers.set('catalog', controller);
      try {
        const result = await queryCatalog(query, controller.signal);
        if (!controller.signal.aborted) return result;
      } catch {
        // The web catalog is not a versioned public API. Fall back to yt-dlp on schema or network errors.
      } finally {
        if (controllers.get('catalog') === controller) controllers.delete('catalog');
      }
      if (controller.signal.aborted) throw new Error('Предыдущий поиск отменён.');
    }
    return extract(musicSearchUrl(query), 'catalog', 'youtube');
  }

  async function enrichMusic(tracks, signal) {
    return Promise.all(tracks.map(async (track) => {
      if (track.author !== 'YouTube Music') return track;
      const cached = metadataCache.get(track.id);
      if (cached && cached.expires > Date.now()) return { ...track, ...cached.metadata };
      try {
        const url = new URL('https://www.youtube.com/oembed');
        url.searchParams.set('url', `https://www.youtube.com/watch?v=${track.id}`);
        url.searchParams.set('format', 'json');
        const response = await fetchMetadata(url.toString(), {
          signal: AbortSignal.any([signal, AbortSignal.timeout(1_500)]),
          headers: { Accept: 'application/json' },
        });
        if (!response.ok) return track;
        const data = await response.json();
        const metadata = {
          author: typeof data.author_name === 'string' && data.author_name.trim()
            ? data.author_name.replace(/\s*-\s*Topic$/i, '').trim() : track.author,
          cover: typeof data.thumbnail_url === 'string' && data.thumbnail_url.startsWith('https://')
            ? data.thumbnail_url : track.cover,
        };
        if (metadataCache.size >= 128) metadataCache.delete(metadataCache.keys().next().value);
        metadataCache.set(track.id, { metadata, expires: Date.now() + 60 * 60_000 });
        return { ...track, ...metadata };
      } catch {
        if (signal.aborted) throw new Error('Предыдущий поиск отменён.');
        return track;
      }
    }));
  }

  function extract(input, kind, catalog) {
    const soundcloud = catalog === 'soundcloud';
    const binary = resolveBinaryPath(options);
    controllers.get(kind)?.abort();
    const controller = new AbortController();
    controllers.set(kind, controller);
    return new Promise((resolve, reject) => {
      const args = catalog
        ? ['--ignore-config', '--flat-playlist', '--dump-single-json', '--playlist-end', '12', input]
        : ['-j', '-f', AUDIO_FORMAT, '--no-playlist', ...(kind === 'search' ? ['--playlist-items', '1'] : []), input];
      if (soundcloud) {
        const plugins = options.isPackaged ? path.join(options.resourcesPath, 'plugins')
          : path.resolve(options.projectRoot, 'electron', 'plugins');
        args.unshift('--no-plugin-dirs', '--plugin-dirs', plugins);
      }
      const proxy = options.proxyUrl?.();
      if (proxy) {
        if (!catalog) args.unshift('--ignore-config');
        args.unshift('--proxy', proxy, '--socket-timeout', '10', '--retries', '1');
      }
      execFile(binary, args, {
        windowsHide: true,
        timeout: 60_000,
        maxBuffer: 8 * 1024 * 1024,
        encoding: 'utf8',
        signal: controller.signal,
      }, async (error, stdout, stderr) => {
        if (error) {
          if (controllers.get(kind) === controller) controllers.delete(kind);
          if (proxy && error.code !== 'ABORT_ERR' && /proxy|connection refused|timed?\s*out|socks/i.test(stderr || '')) {
            reject(new Error('Нет связи через прокси. Проверь настройки сети VibePlayer.'));
          } else reject(extractionError(error, stderr, catalog, soundcloud));
          return;
        }
        try {
          const result = soundcloud ? parseSoundCloudSearch(stdout)
            : catalog ? await enrichMusic(parseMusicSearch(stdout), controller.signal) : parseTrack(stdout);
          if (controller.signal.aborted) throw new Error('Предыдущий поиск отменён.');
          resolve(result);
        } catch (reason) {
          reject(reason);
        } finally {
          if (controllers.get(kind) === controller) controllers.delete(kind);
        }
      });
    });
  }

  return {
    async searchTrack(query) {
      return extract(musicSearchUrl(query), 'search');
    },
    async searchTracks(query, source = 'youtube') {
      validateQuery(query);
      if (source !== 'youtube' && source !== 'soundcloud') throw new Error('Неизвестный каталог.');
      const key = `${source}:${query.trim().replace(/\s+/g, ' ').toLowerCase()}`;
      if (pendingCatalog?.key === key) return pendingCatalog.promise;
      cancelCatalog();
      const cached = catalogCache.get(key);
      if (cached && cached.expires > Date.now()) return cached.tracks;
      const promise = loadCatalog(query.trim(), source);
      pendingCatalog = { key, promise };
      try {
        const tracks = await promise;
        if (pendingCatalog?.promise === promise && tracks.length) {
          if (catalogCache.size >= 40) catalogCache.delete(catalogCache.keys().next().value);
          catalogCache.set(key, { tracks, expires: Date.now() + 5 * 60_000 });
        }
        return tracks;
      } finally {
        if (pendingCatalog?.promise === promise) pendingCatalog = undefined;
      }
    },
    cancelCatalog,
    resetNetwork() {
      cancelCatalog();
      controllers.get('search')?.abort();
      clearPlayback();
      catalogCache.clear();
      metadataCache.clear();
    },
    async resolveTrack(videoId, refresh = false) {
      if (typeof videoId !== 'string' || !/^[\w-]{11}$/.test(videoId)) {
        throw new Error('Некорректный идентификатор трека. Выполни поиск ещё раз.');
      }
      if (!refresh && pendingPlayback?.videoId === videoId) return pendingPlayback.promise;
      pendingPlayback = undefined;
      controllers.get('playback')?.abort();
      const cached = playbackCache.get(videoId);
      if (!refresh && cached?.expires > Date.now() + 60_000) return cached.track;
      playbackCache.delete(videoId);
      const promise = extract(`https://www.youtube.com/watch?v=${videoId}`, 'playback');
      pendingPlayback = { videoId, promise };
      try {
        const track = await promise;
        const expires = Number(new URL(track.streamUrl).searchParams.get('expire')) * 1000;
        // Reuse only explicitly dated URLs, in memory and on the same network.
        if (pendingPlayback?.promise === promise && track.id === videoId && Number.isFinite(expires) && expires > Date.now() + 60_000) {
          if (playbackCache.size >= 12) playbackCache.delete(playbackCache.keys().next().value);
          playbackCache.set(videoId, { track, expires: Math.min(expires, Date.now() + 10 * 60_000) });
        }
        return track;
      } finally {
        if (pendingPlayback?.promise === promise) pendingPlayback = undefined;
      }
    },
    dispose() {
      cancelCatalog();
      clearPlayback();
      catalogCache.clear();
      for (const controller of controllers.values()) controller.abort();
      controllers.clear();
      metadataCache.clear();
    },
  };
}

module.exports = { createTrackSearch, resolveBinaryPath, parseTrack, parseMusicSearch };
