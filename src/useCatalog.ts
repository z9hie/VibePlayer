import { useCallback, useEffect, useRef, useState } from 'react';
import { cleanQuery, rankTracks } from './catalog';
import { DEMO_TRACKS } from './demo';
import { fetchYouTubeTracks, searchError } from './youtube';
import { fetchSoundCloudTracks } from './soundcloud';
import type { CatalogSource, Track, View } from './types';

const HISTORY_KEY = 'vibe:search-history';
const SOURCE_KEY = 'vibe:catalog-source';

function readHistory(): string[] {
  try {
    const data = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    if (Array.isArray(data)) return data.filter(item => typeof item === 'string' && item.trim() && item.length <= 300).slice(0, 10);
  } catch { /* Storage may be unavailable. */ }
  return [];
}

export function useCatalog(view: View, tag: string, expanded: boolean) {
  const online = Boolean(window.vibe?.searchTracks);
  const [source, setSource] = useState<CatalogSource>(() => {
    try {
      const saved = localStorage.getItem(SOURCE_KEY);
      if (online && saved === 'soundcloud') return saved;
    } catch { /* Use the default catalog. */ }
    return 'youtube';
  });
  useEffect(() => {
    if (!online) return;
    try { localStorage.setItem(SOURCE_KEY, source); } catch { /* Keep the in-memory selection. */ }
  }, [online, source]);
  const [tracks, setTracks] = useState<Track[]>(online ? [] : DEMO_TRACKS);
  const [query, setQuery] = useState('');
  const [history, setHistory] = useState(readHistory);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const flush = useRef<(() => void) | null>(null);
  const immediate = useRef(false);
  const term = view === 'search' ? cleanQuery(query) : '';
  const genre = view === 'discover' ? tag : '';
  const idle = view === 'search' && !term;

  useEffect(() => {
    try {
      if (history.length) localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
      else localStorage.removeItem(HISTORY_KEY);
    } catch { /* Keep in-memory history. */ }
  }, [history]);

  const remember = useCallback((text: string) => {
    const value = cleanQuery(text);
    if (value) setHistory(items => [value, ...items.filter(item => item.toLowerCase() !== value.toLowerCase())].slice(0, 10));
  }, []);

  const submit = (text: string) => {
    const value = cleanQuery(text);
    if (!value) return;
    remember(value);
    if (value === term) {
      if (error || (!loading && !tracks.length)) setRetry(n => n + 1);
      else flush.current?.();
    } else {
      immediate.current = true;
      setQuery(value);
    }
  };

  useEffect(() => {
    setError('');
    if (!expanded || (view !== 'discover' && !term)) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    let pending = false;
    setLoading(true);
    const load = async () => {
      pending = true;
      try {
        const lookup = {
          soundcloud: fetchSoundCloudTracks,
          youtube: (query: string, tag: string) => fetchYouTubeTracks({ query, tag }),
        };
        const result = online ? await lookup[source](term, genre) : DEMO_TRACKS.filter(track => {
          const text = `${track.title} ${track.artist} ${track.tags.join(' ')}`.toLowerCase();
          return (!genre || track.tags.includes(genre)) && term.toLowerCase().split(' ').every(part => text.includes(part));
        });
        if (!cancelled) setTracks(rankTracks(result, term));
      } catch (reason) {
        if (!cancelled) setError(searchError(reason));
      } finally {
        pending = false;
        if (!cancelled) setLoading(false);
      }
    };
    const start = () => {
      window.clearTimeout(timer);
      flush.current = null;
      void load();
    };
    // SoundCloud spawns a process; avoid restarting it between slower keystrokes.
    const delay = source === 'soundcloud' ? 380 : 180;
    const timer = window.setTimeout(start, term && !immediate.current ? delay : 0);
    flush.current = start;
    immediate.current = false;
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      flush.current = null;
      if (pending && online) void window.vibe?.cancelCatalog?.().catch(() => undefined);
    };
  }, [expanded, online, retry, genre, term, view, source]);

  return { source, setSource, tracks, query, setQuery, idle, loading, error, history, setHistory, remember, submit, reload: () => setRetry(n => n + 1) };
}
