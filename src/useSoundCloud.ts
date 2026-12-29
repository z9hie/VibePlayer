import { useCallback, useEffect, useRef, useState } from 'react';

const ORIGIN = 'https://w.soundcloud.com';
const EVENTS = ['play', 'pause', 'playProgress', 'seek', 'finish', 'error'];

interface Controls {
  playing: boolean;
  volume: number;
  restartKey: number;
  setPlaying: (playing: boolean) => void;
  setBuffering: (loading: boolean) => void;
  setCurrentTime: (seconds: number) => void;
  setDuration: (seconds: number) => void;
  fail: (message: string) => void;
  ended: () => void;
}

// Use the Widget API message protocol without executing remote scripts in the app.
export function useSoundCloud(id: string | undefined, controls: Controls, networkVersion = 0) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [retry, setRetry] = useState(0);
  const active = useRef(false);
  const failed = useRef(false);
  const restart = useRef(controls.restartKey);
  const timer = useRef<number | undefined>(undefined);
  const latest = useRef(controls);
  latest.current = controls;
  const url = id && /^[1-9]\d{0,18}$/.test(id)
    ? `${ORIGIN}/player/?url=${encodeURIComponent(`https://api.soundcloud.com/tracks/${id}`)}&auto_play=false&show_comments=false&show_reposts=false&show_teaser=false&visual=false` : '';

  const send = useCallback((method: string, value: string | number | null = null) => {
    frame.current?.contentWindow?.postMessage(JSON.stringify({ method, value }), ORIGIN);
  }, []);
  const seek = useCallback((seconds: number) => {
    if (active.current) send('seekTo', Math.round(seconds * 1000));
  }, [send]);

  useEffect(() => {
    active.current = false;
    failed.current = false;
    restart.current = latest.current.restartKey;
    if (!id) return;
    const widget = frame.current?.contentWindow;
    if (!url || !widget) {
      latest.current.fail('Неверная ссылка SoundCloud. Найди трек заново.');
      return;
    }
    const receive = (event: MessageEvent) => {
      if (event.source !== widget || event.origin !== ORIGIN || failed.current || typeof event.data !== 'string') return;
      let message;
      try { message = JSON.parse(event.data); } catch { return; }
      const c = latest.current;
      const value = message?.value;
      switch (message?.method) {
        case 'ready':
          if (active.current) return;
          active.current = true;
          for (const name of EVENTS) send('addEventListener', name);
          send('setVolume', c.volume * 100);
          send('getDuration');
          if (c.playing) send('play');
          break;
        case 'getDuration':
          if (Number.isFinite(value) && value > 0) c.setDuration(value / 1000);
          break;
        case 'play':
          window.clearTimeout(timer.current);
          c.setBuffering(false);
          c.setPlaying(true);
          break;
        case 'pause':
          window.clearTimeout(timer.current);
          c.setPlaying(false);
          c.setBuffering(false);
          break;
        case 'playProgress':
        case 'seek':
          if (Number.isFinite(value?.currentPosition)) c.setCurrentTime(value.currentPosition / 1000);
          if (message.method === 'playProgress') {
            window.clearTimeout(timer.current);
            c.setBuffering(false);
          }
          break;
        case 'finish':
          window.clearTimeout(timer.current);
          c.ended();
          break;
        case 'error':
          window.clearTimeout(timer.current);
          failed.current = true;
          c.fail('SoundCloud не смог воспроизвести трек. Открой источник или выбери другой.');
          break;
      }
    };
    window.addEventListener('message', receive);
    return () => {
      window.clearTimeout(timer.current);
      window.removeEventListener('message', receive);
    };
  }, [id, url, retry, send, networkVersion]);

  useEffect(() => {
    if (id && active.current) send('setVolume', controls.volume * 100);
  }, [id, controls.volume, send]);

  useEffect(() => {
    if (!id || !url) return;
    if (!controls.playing) {
      if (active.current) send('pause');
      controls.setBuffering(false);
      return;
    }
    if (failed.current) {
      setRetry(value => value + 1);
      return;
    }
    controls.setBuffering(true);
    timer.current = window.setTimeout(() => {
      failed.current = true;
      send('pause');
      latest.current.fail('SoundCloud не ответил. Нажми «Играть», чтобы повторить.');
    }, 20000);
    if (active.current) {
      if (restart.current !== controls.restartKey) seek(0);
      send('play');
    }
    restart.current = controls.restartKey;
    return () => window.clearTimeout(timer.current);
  }, [id, url, retry, controls.playing, controls.restartKey, controls.setBuffering, seek, send, networkVersion]);

  return { frame, url, key: `${id}:${retry}:${networkVersion}`, seek };
}
