import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import {
  AudioLines,
  ArrowUpLeft,
  Check,
  ChevronDown,
  Compass,
  ExternalLink,
  GripVertical,
  Heart,
  History,
  ListMusic,
  LoaderCircle,
  Network,
  Pause,
  Play,
  Plus,
  Repeat,
  Repeat1,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { DEMO_TRACKS } from './demo';
import { suggestions } from './catalog';
import { useCatalog } from './useCatalog';
import { useAudioPlayer } from './useAudioPlayer';
import type { MusicProxy, RepeatMode, Track, View } from './types';
import { ProxySettings } from './ProxySettings';

const EMPTY_TRACK: Track = {
  id: 'empty', title: 'Выбери трек', artist: 'Найди любимую музыку', album: 'YouTube Music',
  duration: 0, cover: '', audio: '', shareUrl: 'https://music.youtube.com/', license: '',
  tags: ['music'], accent: '#c7f36b', source: 'youtube',
};

const GENRES = [
  ['electronic', 'Electronic'],
  ['pop', 'Pop'],
  ['rock', 'Rock'],
  ['hiphop', 'Hip-hop'],
  ['ambient', 'Ambient'],
  ['jazz', 'Jazz'],
] as const;

const TABS = [
  ['discover', 'Обзор', Compass], ['search', 'Поиск', Search],
  ['queue', 'Очередь', ListMusic], ['favorites', 'Любимое', Heart],
] as const;

function Artwork({ id }: { id: string }) {
  const variant = id === 'demo-2' ? 1 : id === 'demo-3' ? 2 : 0;
  return (
    <svg className="artwork" viewBox="0 0 100 100" fill="none" stroke="currentColor" aria-hidden="true">
      <g transform={`rotate(${[-28, 35, -65][variant]} 50 50)`}>
        {Array.from({ length: 26 }, (_, i) => (
          <ellipse key={i} cx={27 + i * 1.84} cy={50 + Math.sin(i * .25) * 8} rx={14 + variant * 3} ry={33 - 10 * Math.sin(i * .14)}
            transform={`rotate(${(i - 12) * (variant + 1) * 2} ${27 + i * 1.84} 50)`} strokeWidth=".83" opacity={.45 + i * .022} />
        ))}
      </g>
    </svg>
  );
}

type SavedFavorite = Track | (Omit<Track, 'source'> & { source: 'yandex' });

function readFavorites(): SavedFavorite[] {
  try {
    const items = JSON.parse(localStorage.getItem('vibe:favorites') || '[]');
    return Array.isArray(items) ? items.filter(item => typeof item?.id === 'string') : [];
  } catch {
    return [];
  }
}

function formatTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${Math.floor(seconds % 60).toString().padStart(2, '0')}`;
}

function Cover({ track, className = '' }: { track: Track; className?: string }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => setFailed(false), [track.id, track.cover]);

  return (
    <div
      className={`cover ${className}`}
      style={{ '--cover-accent': track.accent } as CSSProperties}
    >
      {track.cover && !failed ? (
        <img
          src={track.cover}
          decoding="async"
          loading={className === 'track-cover' ? 'lazy' : 'eager'}
          alt=""
          draggable={false}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      ) : (
        <div className="cover-fallback"><Artwork id={track.id} /></div>
      )}
    </div>
  );
}

function Visualizer({ playing, accent }: { playing: boolean; accent: string }) {
  return (
    <div className={`visualizer ${playing ? 'is-playing' : ''}`} style={{ color: accent }} aria-hidden="true">
      {[0, 1, 2, 3].map((bar) => <span key={bar} />)}
    </div>
  );
}

export default function App() {
  const isElectron = Boolean(window.vibe);
  const toastTimer = useRef<number | undefined>(undefined);
  const searchRef = useRef<HTMLInputElement>(null);

  const [expanded, setExpanded] = useState(false);
  const [proxy, setProxy] = useState<MusicProxy | null | undefined>();
  const [networkOpen, setNetworkOpen] = useState(false);
  const [networkVersion, setNetworkVersion] = useState(0);
  useEffect(() => {
    window.vibe?.getProxy?.().then(setProxy).catch(() => setProxy(null));
    return window.vibe?.onProxyOpen?.(() => setNetworkOpen(true));
  }, []);
  const online = Boolean(window.vibe?.searchTracks);
  const [queue, setQueue] = useState<Track[]>(online ? [] : DEMO_TRACKS);
  const [current, setCurrent] = useState<Track>(online ? EMPTY_TRACK : DEMO_TRACKS[0]);
  const [savedFavorites, setSavedFavorites] = useState(readFavorites);
  // Keep legacy entries on disk, outside playback, suggestions and queue creation.
  const favorites = useMemo(() => savedFavorites.filter((item): item is Track =>
    item.source !== 'yandex' && !item.id.startsWith('yandex:')), [savedFavorites]);
  const [view, setView] = useState<View>('discover');
  const [activeTag, setActiveTag] = useState('');
  const { source, setSource, tracks, query, setQuery, idle, loading, error, history, setHistory, remember, submit, reload } = useCatalog(view, activeTag, expanded);
  const [choice, setChoice] = useState(-1);
  const [showHints, setShowHints] = useState(true);
  const hints = useMemo(() => suggestions(query, history, [...favorites, ...queue, ...tracks],
    online ? ['Lo-fi', 'Инди', 'Jazz', 'Фонк', 'Synthwave', 'Рок'] : []), [query, history, favorites, queue, tracks, online]);
  const options = idle && history.length ? history : hints;
  const visibleOptions = idle ? options : showHints ? hints.slice(0, 3) : [];
  const choose = (text: string) => {
    submit(text);
    setShowHints(false);
    setChoice(-1);
    searchRef.current?.focus();
  };
  const changeQuery = (text: string) => {
    setQuery(text);
    setChoice(-1);
    setShowHints(true);
  };
  const [volume, setVolume] = useState(() => {
    const current = localStorage.getItem('vibe:volume-v2');
    const saved = current ?? localStorage.getItem('vibe:volume');
    const stored = saved === null ? NaN : Number(saved);
    if (!Number.isFinite(stored) || stored < 0 || stored > 1) return 0.3;
    // Limit the old linear setting once, then respect the user's new slider position.
    return current === null ? Math.min(stored, 0.3) : stored;
  });
  const [muted, setMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>('off');
  const [toast, setToast] = useState('');

  const isFavorite = favorites.some((track) => track.id === current.id);
  const hasTrack = current.id !== EMPTY_TRACK.id;
  const activeList = view === 'queue' ? queue : view === 'favorites' ? favorites : tracks;
  const currentIndex = queue.findIndex((track) => track.id === current.id);

  const notify = useCallback((message: string) => {
    window.clearTimeout(toastTimer.current);
    setToast(message);
    toastTimer.current = window.setTimeout(() => setToast(''), 2400);
  }, []);

  const { audioRef, playing, setPlaying, buffering, currentTime, duration, seek: seekTo, restart, soundcloud } =
    useAudioPlayer(current, volume ** 2, muted, notify, networkVersion);

  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  const toggleExpanded = useCallback((value?: boolean) => {
    const next = value ?? !expanded;
    setExpanded(next);
    setChoice(-1);
    if (next) window.vibe?.setExpanded(true).catch(() => undefined);
  }, [expanded]);

  useEffect(() => {
    if (choice >= 0) document.getElementById(`hint-${choice}`)?.scrollIntoView?.({ block: 'nearest' });
  }, [choice]);

  useEffect(() => {
    localStorage.setItem('vibe:favorites', JSON.stringify(savedFavorites.map((track) =>
      track.source && track.source !== 'demo' ? { ...track, audio: '', streamExpiresAt: undefined } : track)));
  }, [savedFavorites]);

  useEffect(() => {
    localStorage.setItem('vibe:volume-v2', String(volume));
  }, [volume]);

  useEffect(() => {
    return window.vibe?.onExpanded((value) => setExpanded(value));
  }, []);

  const playTrack = useCallback((track: Track, list: Track[]) => {
    if (view === 'search') remember(query);
    setQueue(list);
    if (track.id === current.id) {
      setPlaying((value) => !value);
      return;
    }
    setCurrent(track);
    setPlaying(true);
  }, [current.id, query, remember, setPlaying, view]);

  const togglePlay = useCallback(() => {
    if (!hasTrack) {
      if (!queue.length) return;
      setCurrent(queue[0]);
    }
    setPlaying((value) => !value);
  }, [hasTrack, queue, setPlaying]);

  const nextTrack = useCallback((fromEnded = false) => {
    if (!queue.length) {
      if (fromEnded) setPlaying(false);
      return;
    }

    if (shuffle && queue.length > 1) {
      const choices = queue.filter((track) => track.id !== current.id);
      setCurrent(choices[Math.floor(Math.random() * choices.length)]);
      setPlaying(true);
      return;
    }

    if (currentIndex < queue.length - 1) {
      setCurrent(queue[currentIndex + 1]);
      setPlaying(true);
    } else if (repeat === 'all' || !fromEnded) {
      if (queue[0].id === current.id) restart();
      else setCurrent(queue[0]);
      setPlaying(true);
    } else {
      setPlaying(false);
      seekTo(0);
    }
  }, [current.id, currentIndex, queue, repeat, restart, seekTo, shuffle, setPlaying]);

  const previousTrack = useCallback(() => {
    if (currentTime > 3 || (audioRef.current?.currentTime || 0) > 3) {
      seekTo(0);
      return;
    }
    if (!queue.length) return;
    const index = currentIndex <= 0 ? queue.length - 1 : currentIndex - 1;
    if (queue[index].id === current.id) restart();
    else setCurrent(queue[index]);
    setPlaying(true);
  }, [audioRef, current.id, currentIndex, currentTime, queue, restart, seekTo, setPlaying]);

  const handleEnded = useCallback(() => {
    if (repeat === 'one') restart();
    else nextTrack(true);
  }, [nextTrack, repeat, restart]);

  useEffect(() => {
    const audio = audioRef.current;
    audio?.addEventListener('ended', handleEnded);
    return () => audio?.removeEventListener('ended', handleEnded);
  }, [audioRef, current, handleEnded]);

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const handlers: Array<[MediaSessionAction, () => void]> = [
      ['previoustrack', previousTrack],
      ['nexttrack', () => nextTrack(false)],
    ];
    for (const [action, handler] of handlers) {
      try { navigator.mediaSession.setActionHandler(action, handler); } catch {}
    }
    return () => {
      for (const [action] of handlers) {
        try { navigator.mediaSession.setActionHandler(action, null); } catch {}
      }
    };
  }, [nextTrack, previousTrack]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || networkOpen) return;
      const target = event.target as HTMLElement;
      const typing = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA';

      if (event.ctrlKey && event.code === 'KeyK') {
        event.preventDefault();
        if (!expanded) toggleExpanded(true);
        setView('search');
        setChoice(-1);
        searchRef.current?.select();
        return;
      }
      if (event.key === 'Escape') {
        if (expanded) toggleExpanded(false);
        return;
      }
      if (typing) return;

      if (event.code === 'Space' && !target.closest?.('button:focus-visible')) {
        event.preventDefault();
        togglePlay();
      } else if (event.key === 'ArrowRight' && event.ctrlKey) {
        nextTrack(false);
      } else if (event.key === 'ArrowLeft' && event.ctrlKey) {
        previousTrack();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [expanded, networkOpen, nextTrack, previousTrack, toggleExpanded, togglePlay]);

  const toggleFavorite = (track: Track) => {
    const exists = favorites.some((item) => item.id === track.id);
    setSavedFavorites((items) => exists ? items.filter((item) => item.id !== track.id) : [track, ...items]);
    notify(exists ? 'Удалено из избранного' : 'Добавлено в избранное');
  };

  const addToQueue = (track: Track) => {
    if (queue.some((item) => item.id === track.id)) {
      notify('Трек уже в очереди');
      return;
    }
    setQueue((items) => [...items, track]);
    notify('Добавлено в очередь');
  };

  const seek = (value: number) => {
    seekTo((value / 1000) * duration);
  };

  const openExternal = (url: string) => {
    if (window.vibe) window.vibe.openExternal(url).catch(() => undefined);
    else window.open(url, '_blank', 'noopener,noreferrer');
  };

  const selectView = (next: View) => {
    if (next === 'search' && !expanded) toggleExpanded(true);
    setView(next);
    setChoice(-1);
    if (next === 'search') searchRef.current?.focus();
  };

  const currentProgress = duration ? Math.min(1000, (currentTime / duration) * 1000) : 0;
  const heading = view === 'discover' ? 'Сейчас в vibe' : view === 'search' ? 'Поиск музыки' : view === 'queue' ? 'Очередь' : 'Избранное';

  const listContent = useMemo(() => {
    if ((view === 'discover' || view === 'search') && loading) {
      return <div className="skeleton" role="status"><span>Ищем треки…</span>{[1, 2, 3].map(n => <div key={n} />)}</div>;
    }
    if ((view === 'discover' || view === 'search') && error) {
      return (
        <div className="list-state error-state">
          <AudioLines size={25} />
          <span>{error}</span>
          <button onClick={reload}>Повторить</button>
        </div>
      );
    }
    if (!activeList.length) {
      if (view === 'search' || view === 'discover') return (
        <div className="list-state"><Search size={23} /><strong>Ничего не найдено</strong>
          <span>{online ? 'Попробуй другое название или имя исполнителя.' : 'В демо доступны только треки из обзора.'}</span>
          <button onClick={() => {
            if (view === 'discover' && !activeTag) reload();
            else { changeQuery(''); setActiveTag(''); searchRef.current?.focus(); }
          }}>{view === 'discover' && !activeTag ? 'Повторить' : 'Сбросить'}</button>
        </div>
      );
      return (
        <div className="list-state">
          {view === 'favorites' ? <Heart size={25} /> : <ListMusic size={25} />}
          <span>{view === 'favorites' ? 'Здесь появятся любимые треки' : 'Очередь пока пуста'}</span>
          <button onClick={() => selectView('search')}>Найти музыку</button>
        </div>
      );
    }

    return activeList.map((track, index) => {
      const active = track.id === current.id;
      const liked = favorites.some((item) => item.id === track.id);
      return (
        <motion.article
          layout={view === 'queue' || view === 'favorites' ? 'position' : false}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: .17, delay: Math.min(index * .018, .06) }}
          className={`track-row ${active ? 'active' : ''}`}
          key={`${view}-${track.id}`}
        >
          <button className="track-play" onClick={() => playTrack(track, activeList)}>
            <div className="track-cover-wrap">
              <Cover track={track} className="track-cover" />
              <span className="track-hover-icon">{active && playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}</span>
              {active && <span className="track-active-dot" />}
            </div>
            <span className="track-copy" title={`${track.title} — ${track.artist}`}>
              <strong style={active ? { color: track.accent } : undefined}>{track.title}</strong>
              <small>{track.artist}{(view === 'queue' || view === 'favorites') &&
                (track.source === 'soundcloud' ? ' · SoundCloud' : track.source === 'youtube' ? ' · YouTube Music' : '')}</small>
            </span>
          </button>
          <span className="track-meta">
            {active && playing ? <Visualizer playing accent={current.accent} /> : <small>{active && duration ? formatTime(duration) : track.duration ? formatTime(track.duration) : ''}</small>}
          </span>
          <div className="track-actions">
            <button
              className={liked ? 'liked' : ''}
              onClick={() => toggleFavorite(track)}
              aria-label={liked ? 'Убрать из избранного' : 'Добавить в избранное'}
              title="В избранное"
            >
              <Heart size={15} fill={liked ? 'currentColor' : 'none'} />
            </button>
            {view === 'queue' ? (
              <button onClick={() => setQueue(items => items.filter(item => item.id !== track.id))} aria-label="Убрать из очереди" title="Убрать из очереди"><X size={16} /></button>
            ) : (
              <button onClick={() => addToQueue(track)} aria-label="Добавить в очередь" title="В очередь">
                <Plus size={16} />
              </button>
            )}
          </div>
        </motion.article>
      );
    });
  }, [activeList, activeTag, current.id, duration, error, favorites, loading, playTrack, playing, view, queue]);

  return (
    <MotionConfig reducedMotion="user">
    <main className={`app-stage ${isElectron ? 'electron-stage' : 'browser-stage'}`}>
      <AnimatePresence mode="wait" initial={false} onExitComplete={() => {
        // Keep the native window large enough until the player finishes folding up.
        if (!expanded) void window.vibe?.setExpanded(false).catch(() => undefined);
      }}>
        {!expanded ? (
          <motion.section
            key="island"
            className="island collapsed"
            initial={{ opacity: 0, y: -4, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.12 } }}
            transition={{ type: 'spring', stiffness: 480, damping: 34 }}
            onContextMenu={(event) => { event.preventDefault(); toggleExpanded(true); }}
            onClick={() => toggleExpanded(true)}
            title="ПКМ — открыть VibePlayer"
            style={{ '--accent': current.accent } as CSSProperties}
          >
            <span
              className="island-drag-handle"
              role="img"
              aria-label="Переместить островок"
              title="Перетащить островок"
            >
              <GripVertical size={15} />
            </span>
            <button className="island-open" aria-label="Открыть VibePlayer" title={`${current.title} — ${current.artist}`}>
              <Cover key={current.id} track={current} className="island-cover" />
              <span className="island-copy" key={`copy-${current.id}`}>
                <strong>{current.title}</strong>
                <span>{toast || (buffering ? 'Загрузка…' : current.artist)}</span>
              </span>
            </button>
            {!hasTrack ? <button className="island-search" aria-label="Поиск" title="Поиск (Ctrl+K)" onClick={() => selectView('search')}><Search size={17} /></button> : (
              <button className="island-skip" disabled={!queue.length} title="Предыдущий" onClick={event => { event.stopPropagation(); previousTrack(); }}><SkipBack size={15} fill="currentColor" /></button>
            )}
            <button
              className="island-play"
              disabled={!hasTrack && !queue.length}
              onClick={(event) => { event.stopPropagation(); togglePlay(); }}
              aria-label={playing ? 'Пауза' : 'Играть'}
            >
              {buffering ? <LoaderCircle className="spin" size={17} /> : playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
            </button>
            {hasTrack && <button className="island-skip" disabled={!queue.length} title="Следующий" onClick={event => { event.stopPropagation(); nextTrack(); }}><SkipForward size={15} fill="currentColor" /></button>}
            {hasTrack && <div className="island-progress" aria-hidden="true"><i style={{ transform: `scaleX(${currentProgress / 1000})` }} /></div>}
          </motion.section>
        ) : (
          <motion.section
            key="player"
            className="island expanded"
            initial={{ opacity: 0, y: -6, scale: 0.93 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.91, y: -6, transition: { duration: 0.14 } }}
            transition={{ type: 'spring', stiffness: 420, damping: 34 }}
            style={{ '--accent': current.accent } as CSSProperties}
          >
            <header className="player-header drag-region">
              <div className="brand">
                <AudioLines size={23} strokeWidth={2.5} />
                <span>VibePlayer</span>
              </div>
              <div className="header-status no-drag">
                <i className={online ? 'online' : ''} />
                {online ? (
                  <select aria-label="Источник музыки" title="Источник поиска и обзора" value={source}
                    onChange={event => {
                      setChoice(-1);
                      const value = event.target.value;
                      setSource(value === 'soundcloud' ? value : 'youtube');
                    }}>
                    <option value="youtube">YouTube Music</option>
                    <option value="soundcloud">SoundCloud</option>
                  </select>
                ) : 'Демо'}
              </div>
              <div className="header-actions no-drag">
                {proxy !== undefined && <button title={proxy ? 'Прокси включён' : 'Сеть и прокси'} aria-label="Сеть и прокси"
                  className={proxy ? 'proxy-active' : ''} onClick={() => setNetworkOpen(true)}><Network size={16} /></button>}
                <button onClick={() => toggleExpanded(false)} aria-label="Свернуть" title="Свернуть (Esc)">
                  <ChevronDown size={19} />
                </button>
                {isElectron && <button className="quit-player" aria-label="Выйти из VibePlayer" title="Выйти из VibePlayer (Alt+F4)"
                  onClick={() => void window.vibe?.quit().catch(() => notify('Не удалось закрыть плеер'))}>
                  <X size={17} />
                </button>}
              </div>
            </header>

            <section className="now-playing">
              {soundcloud.url ? <div className="widget-space" /> : <>
              <Cover key={current.id} track={current} className="hero-cover" />
              <div className="now-copy" key={`info-${current.id}`}>
                <span className="eyebrow">
                  {playing && <Visualizer playing={!buffering} accent={current.accent} />}
                  {buffering ? 'ЗАГРУЗКА…' : playing ? 'СЕЙЧАС ИГРАЕТ' : 'ТВОЙ VIBE'}
                </span>
                <h1 title={current.title}>{current.title}</h1>
                {hasTrack ? <p title={current.artist}>{current.artist}</p> : <button className="find-music" onClick={() => selectView('search')}>Найти музыку <Search size={13} /></button>}
              </div>
              </>}
              {hasTrack && <div className="song-actions">
              <button
                className={`favorite-main ${isFavorite ? 'liked' : ''}`}
                disabled={!hasTrack}
                onClick={() => toggleFavorite(current)}
                aria-label="В избранное"
                aria-pressed={isFavorite}
              >
                <Heart size={18} fill={isFavorite ? 'currentColor' : 'none'} />
              </button>
              <button onClick={() => openExternal(current.shareUrl)} title="Открыть источник"><ExternalLink size={15} /></button>
              </div>}
            </section>

            <section className="transport">
              <div className="timeline">
                <span>{formatTime(currentTime)}</span>
                <input
                  aria-label="Позиция воспроизведения"
                  type="range"
                  min="0"
                  max="1000"
                  disabled={!duration}
                  value={currentProgress}
                  onChange={(event) => seek(Number(event.target.value))}
                  style={{ '--range-progress': `${currentProgress / 10}%` } as CSSProperties}
                />
                <span>{formatTime(duration)}</span>
              </div>
              <div className="transport-row">
                <button className={shuffle ? 'toggled' : ''} aria-pressed={shuffle} onClick={() => setShuffle((value) => !value)} title="Перемешать">
                  <Shuffle size={17} />
                </button>
                <button onClick={previousTrack} disabled={!queue.length} title="Предыдущий"><SkipBack size={21} fill="currentColor" /></button>
                <button className="play-main" disabled={!hasTrack && !queue.length} onClick={togglePlay} aria-label={playing ? 'Пауза' : 'Играть'} title={playing ? 'Пауза' : 'Играть'}>
                  {buffering ? <LoaderCircle className="spin" size={24} /> : playing ? <Pause size={24} fill="currentColor" /> : <Play size={24} fill="currentColor" />}
                </button>
                <button onClick={() => nextTrack(false)} disabled={!queue.length} title="Следующий"><SkipForward size={21} fill="currentColor" /></button>
                <button
                  className={repeat !== 'off' ? 'toggled' : ''}
                  onClick={() => setRepeat((value) => value === 'off' ? 'all' : value === 'all' ? 'one' : 'off')}
                  title="Повтор"
                >
                  {repeat === 'one' ? <Repeat1 size={17} /> : <Repeat size={17} />}
                </button>
                <div className="volume-control">
                  <button onClick={() => setMuted((value) => !value)} title={muted ? 'Включить звук' : 'Выключить звук'}>
                    {muted || volume === 0 ? <VolumeX size={17} /> : <Volume2 size={17} />}
                  </button>
                  <input
                    aria-label="Громкость"
                    title={`Громкость: ${Math.round((muted ? 0 : volume) * 100)}%`}
                    aria-valuetext={`${Math.round((muted ? 0 : volume) * 100)}%`}
                    type="range"
                    min="0"
                    max="1"
                    step="0.01"
                    value={muted ? 0 : volume}
                    style={{ '--range-progress': `${(muted ? 0 : volume) * 100}%` } as CSSProperties}
                    onChange={(event) => { setMuted(false); setVolume(Number(event.target.value)); }}
                  />
                </div>
              </div>
            </section>

            <nav className="tabs" aria-label="Музыка">
              {TABS.map(([id, name, Icon]) => (
                <button key={id} className={view === id ? 'selected' : ''} onClick={() => selectView(id)} aria-current={view === id ? 'page' : undefined} title={id === 'search' ? 'Поиск (Ctrl+K)' : name}>
                  {view === id && <motion.span className="tab-highlight" layoutId="current-tab" transition={{ type: 'spring', stiffness: 470, damping: 36 }} />}
                  <Icon size={16} /><span>{name}</span>
                </button>
              ))}
            </nav>

            <section className="library" key={view}>
              {view !== 'search' && <div className="section-heading">
                <h2>{heading}</h2>
                {view === 'discover' ? <span>{online ? 'Только песни' : 'Поиск YouTube недоступен'}</span> : <span>{activeList.length}</span>}
                {view === 'queue' && !!queue.length && <button onClick={() => { setQueue([]); notify('Очередь очищена'); }} title="Очистить очередь"><Trash2 size={15} /></button>}
              </div>}
              {view === 'search' && (
                    <div className="search-box">
                      {loading ? <LoaderCircle className="spin" size={17} /> : <Search size={17} />}
                      <input
                        aria-label="Поиск музыки"
                        maxLength={300}
                        ref={searchRef}
                        value={query}
                        autoFocus
                        aria-autocomplete="list"
                        aria-controls={visibleOptions.length ? 'search-hints' : undefined}
                        aria-activedescendant={visibleOptions[choice] ? `hint-${choice}` : undefined}
                        onChange={(event) => changeQuery(event.target.value)}
                        onKeyDown={event => {
                          if (event.nativeEvent.isComposing) return;
                          const count = visibleOptions.length;
                          if (count && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
                            event.preventDefault();
                            setChoice(event.key === 'ArrowDown' ? (choice + 1) % count : choice <= 0 ? count - 1 : choice - 1);
                          } else if (event.key === 'Enter') {
                            event.preventDefault();
                            choose(visibleOptions[choice] ?? query);
                          } else if (event.key === 'Escape' && (choice >= 0 || query)) {
                            event.preventDefault();
                            changeQuery('');
                          }
                        }}
                        placeholder="Трек, артист или настроение…"
                        autoComplete="off"
                      />
                      {query ? <button onClick={() => { changeQuery(''); searchRef.current?.focus(); }} aria-label="Очистить"><X size={16} /></button> : <kbd>Ctrl K</kbd>}
                    </div>
              )}
                  {view === 'discover' && <div className="genre-list">
                    <button className={!activeTag ? 'selected' : ''} onClick={() => setActiveTag('')}>Все</button>
                    {(online ? GENRES : [['electronic', 'Electronic'], ['ambient', 'Ambient'], ['synthwave', 'Synthwave']]).map(([id, label]) => (
                      <button key={id} className={activeTag === id ? 'selected' : ''} onClick={() => setActiveTag(activeTag === id ? '' : id)}>{label}</button>
                    ))}
                  </div>}
              {idle && <div className="section-heading">
                <h2>{history.length ? 'Недавние запросы' : 'Попробуй найти'}</h2>
                {!!history.length && <button onClick={() => { setHistory([]); setChoice(-1); }}>Очистить историю</button>}
              </div>}
              <div className="track-list" key={idle ? 'idle' : view === 'search' ? 'search' : activeTag} aria-busy={loading}>
                {view === 'search' && !!visibleOptions.length && (
                  <div id="search-hints" className={idle ? 'recent' : 'hints'}>
                    {visibleOptions.map((value, index) => (
                      <div className="hint" key={value}>
                        <button id={`hint-${index}`} title={value} className={index === choice ? 'chosen' : ''} onClick={() => choose(value)}>
                          {history.includes(value) ? <History size={15} /> : <ArrowUpLeft size={15} />}<span>{value}</span>
                        </button>
                        {idle && !!history.length && <button aria-label={`Удалить запрос ${value}`} onClick={() => { setHistory(items => items.filter(item => item !== value)); setChoice(-1); }}><X size={14} /></button>}
                      </div>
                    ))}
                  </div>
                )}
                {!idle && listContent}
              </div>
            </section>

            <footer className="player-footer">
              <span><ListMusic size={13} /> В очереди: {queue.length}</span>
              <span><kbd>Ctrl K</kbd> Поиск <kbd>Esc</kbd> Свернуть</span>
            </footer>

            <AnimatePresence>
              {toast && <motion.div className="toast" role="status" initial={{ opacity: 0, x: '-50%', y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 5 }}><Check size={15} />{toast}</motion.div>}
            </AnimatePresence>
          </motion.section>
        )}
      </AnimatePresence>

      {networkOpen && expanded && proxy !== undefined && <ProxySettings saved={proxy} close={() => setNetworkOpen(false)} applied={value => {
        setProxy(value);
        setNetworkOpen(false);
        setNetworkVersion(version => version + 1);
        reload();
        notify(value ? 'Прокси включён' : 'Прокси отключён');
      }} />}
      {soundcloud.url && <iframe key={soundcloud.key} ref={soundcloud.frame} className="soundcloud-widget"
        hidden={!expanded} src={soundcloud.url} title={`SoundCloud — ${current.title}`}
        allow="autoplay" sandbox="allow-scripts allow-same-origin" />}
      {!isElectron && !expanded && <div className="preview-hint">Нажми на островок, чтобы открыть плеер</div>}
    </main>
    </MotionConfig>
  );
}
