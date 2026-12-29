import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { MusicProxy } from './types';
import { searchError } from './youtube';

export function ProxySettings({ saved, close, applied }: {
  saved: MusicProxy | null;
  close: () => void;
  applied: (config: MusicProxy | null) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<MusicProxy['type'] | 'off'>(saved?.type ?? 'off');
  const [host, setHost] = useState(saved?.host ?? '');
  const [port, setPort] = useState(saved ? String(saved.port) : '');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const enabled = mode !== 'off';

  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  async function run(check: boolean) {
    if (busy) return;
    const config = mode === 'off' ? null : { type: mode, host: host.trim(), port: Number(port) };
    if (config && (!config.host || !/^\d{1,5}$/.test(port) || config.port < 1 || config.port > 65535)) {
      setMessage('Введи адрес сервера и порт от 1 до 65535.');
      return;
    }
    setBusy(true);
    setMessage(check ? 'Проверяю доступ к сервисам…' : 'Применяю настройки…');
    try {
      if (check && config) {
        const [yt, sc] = await window.vibe!.checkProxy!(config);
        setMessage(`YouTube Music: ${yt ? 'есть связь' : 'нет связи'} · SoundCloud: ${sc ? 'есть связь' : 'нет связи'}`);
      } else {
        applied(await window.vibe!.saveProxy!(config));
      }
    } catch (error) { setMessage(searchError(error)); }
    finally { setBusy(false); }
  }

  return <dialog className="proxy-panel no-drag" ref={ref} aria-labelledby="proxy-heading"
    onCancel={event => { event.preventDefault(); if (!busy) close(); }}>
    <form onSubmit={event => { event.preventDefault(); void run(false); }} onChange={() => setMessage('')}>
      <div className="proxy-heading"><h2 id="proxy-heading">Сеть и прокси</h2>
        <button type="button" aria-label="Закрыть настройки" disabled={busy} onClick={close}><X size={18} /></button>
      </div>
      <p>Прокси для поиска и воспроизведения в YouTube Music и SoundCloud.</p>
      <fieldset disabled={busy}>
        <label>Подключение<select value={mode} onChange={event => setMode(event.target.value as typeof mode)}>
          <option value="off">По умолчанию</option><option value="http">HTTP</option><option value="socks5">SOCKS5</option>
        </select></label>
        {enabled && <>
          <div className="proxy-address">
            <label>Адрес сервера<input autoComplete="off" placeholder="127.0.0.1" maxLength={253} value={host} onChange={event => setHost(event.target.value)} /></label>
            <label>Порт<input inputMode="numeric" placeholder={mode === 'http' ? '8080' : '1080'} maxLength={5} value={port} onChange={event => setPort(event.target.value)} /></label>
          </div>
          <p>Укажи свой прокси без логина и пароля. Проверка покажет доступность сервисов без запуска трека.</p>
        </>}
        <div role="status">{message}</div>
        <div className="proxy-controls">
          {enabled && <button type="button" onClick={() => void run(true)}>Проверить</button>}
          <button type="submit">Сохранить</button>
        </div>
      </fieldset>
    </form>
  </dialog>;
}
