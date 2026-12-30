import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import type { SearchTrackResult, VibeBridge } from '../types';

const result: SearchTrackResult = {
  id: 'M7lc1UVf-VE',
  title: 'Audio stream test',
  author: 'Test Artist',
  duration: 120,
  cover: 'https://i.ytimg.com/vi/M7lc1UVf-VE/hqdefault.jpg',
  streamUrl: `https://audio.googlevideo.com/music.m4a?expire=${Math.floor(Date.now() / 1000) + 3600}`,
};

function createBridge(): VibeBridge {
  return {
    searchTrack: vi.fn().mockResolvedValue(result),
    searchTracks: vi.fn().mockResolvedValue([result]),
    resolveTrack: vi.fn().mockResolvedValue(result),
    setExpanded: vi.fn().mockResolvedValue(true),
    hide: vi.fn().mockResolvedValue(undefined),
    quit: vi.fn().mockResolvedValue(undefined),
    openExternal: vi.fn().mockResolvedValue(undefined),
    onExpanded: () => () => undefined,
  };
}

async function openAndPlay() {
  window.vibe = createBridge();
  const rendered = render(<App />);
  fireEvent.contextMenu(screen.getByTitle('ПКМ — открыть VibePlayer'));
  fireEvent.click(await screen.findByRole('button', { name: /Audio stream test/ }));
  await waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalled());
  const audio = vi.mocked(HTMLMediaElement.prototype.play).mock.contexts.at(-1) as HTMLAudioElement;
  return { ...rendered, audio };
}

describe('VibePlayer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    delete window.vibe;
  });

  afterEach(() => cleanup());

  it('shows the collapsed Dynamic Island and starts demo playback', async () => {
    render(<App />);
    expect(screen.getByText('Neon Motion')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Играть' }));
    await waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalled());
  });

  it('opens the mini player with a right click', async () => {
    render(<App />);
    fireEvent.contextMenu(screen.getByTitle('ПКМ — открыть VibePlayer'));
    expect(await screen.findByText('ТВОЙ VIBE')).toBeInTheDocument();
    expect(screen.getByText('Сейчас в vibe')).toBeInTheDocument();
    expect(screen.getByText('Поиск YouTube недоступен')).toBeInTheDocument();
  });

  it('exits the desktop app from the header without hiding it', async () => {
    window.vibe = createBridge();
    render(<App />);
    fireEvent.contextMenu(screen.getByTitle('ПКМ — открыть VibePlayer'));
    fireEvent.click(await screen.findByRole('button', { name: 'Выйти из VibePlayer' }));
    expect(window.vibe.quit).toHaveBeenCalledOnce();
    expect(window.vibe.hide).not.toHaveBeenCalled();
  });

  it('uses the native draggable handle without wiring per-pointer IPC calls', () => {
    window.vibe = createBridge();
    const { container } = render(<App />);
    const handle = screen.getByTitle('Перетащить островок');
    expect(handle).toHaveClass('island-drag-handle');
    expect(window.vibe).not.toHaveProperty('moveWindowDrag');
    expect(window.vibe.setExpanded).not.toHaveBeenCalled();
    expect(container.querySelector('.island-drag-handle')).toBe(handle);
  });

  it('streams a selected result through Audio without an iframe', async () => {
    const { container, audio } = await openAndPlay();
    expect(container.querySelector('iframe')).toBeNull();
    expect(audio.src).toBe(result.streamUrl);
    expect(audio.preload).toBe('none');
    expect(audio.volume).toBeCloseTo(0.09);
    expect(screen.getByRole('heading', { name: result.title })).toBeInTheDocument();
    expect(screen.getByRole('slider', { name: 'Позиция воспроизведения' })).toBeEnabled();
    expect(window.vibe!.resolveTrack).not.toHaveBeenCalled();
  });

  it('does not present a fake demo track in the installed application', () => {
    window.vibe = createBridge();
    render(<App />);
    expect(screen.getByText('Выбери трек')).toBeInTheDocument();
    expect(screen.queryByText('Neon Motion')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Играть' })).toBeDisabled();
    expect(window.vibe.resolveTrack).not.toHaveBeenCalled();
  });

  it('shows several songs and resolves audio only for the selected song', async () => {
    window.vibe = createBridge();
    vi.mocked(window.vibe.searchTracks).mockResolvedValue([
      { ...result, streamUrl: undefined },
      { ...result, id: 'abcdefghijk', title: 'Another song', streamUrl: undefined },
    ]);
    render(<App />);
    fireEvent.contextMenu(screen.getByTitle('ПКМ — открыть VibePlayer'));
    expect(await screen.findByRole('button', { name: /Another song/ })).toBeInTheDocument();
    expect(window.vibe.resolveTrack).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Audio stream test/ }));
    await waitFor(() => expect(window.vibe!.resolveTrack).toHaveBeenCalledWith(result.id));
    await waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalled());
  });

  it('falls back to YouTube and keeps retired favorites out of playback without losing them', async () => {
    window.vibe = createBridge();
    const legacy = { source: 'yandex', id: 'yandex:42', yandexId: '42', title: 'Old song', artist: 'Test', audio: '' };
    localStorage.setItem('vibe:catalog-source', 'yandex');
    localStorage.setItem('vibe:favorites', JSON.stringify([legacy]));
    render(<App />);
    fireEvent.contextMenu(screen.getByTitle('ПКМ — открыть VibePlayer'));
    const select = await screen.findByLabelText('Источник музыки');
    expect(select).toHaveValue('youtube');
    expect(screen.getAllByRole('option').map(option => option.textContent)).toEqual(['YouTube Music', 'SoundCloud']);
    expect(localStorage.getItem('vibe:catalog-source')).toBe('youtube');
    fireEvent.click(await screen.findByRole('button', { name: /Audio stream test/ }));
    fireEvent.click(screen.getByRole('button', { name: 'В избранное' }));
    fireEvent.click(screen.getByTitle('Любимое'));
    expect(screen.queryByText(legacy.title)).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: /Audio stream test/ }));
    expect(screen.getByText('В очереди: 1')).toBeInTheDocument();
    const saved = JSON.parse(localStorage.getItem('vibe:favorites')!);
    expect(saved).toEqual([expect.objectContaining({ source: 'youtube', audio: '' }), legacy]);
  });

  it('keeps SoundCloud as the selected source after upgrading', async () => {
    window.vibe = createBridge();
    localStorage.setItem('vibe:catalog-source', 'soundcloud');
    render(<App />);
    fireEvent.contextMenu(screen.getByTitle('ПКМ — открыть VibePlayer'));
    expect(await screen.findByLabelText('Источник музыки')).toHaveValue('soundcloud');
    await waitFor(() => expect(window.vibe!.searchTracks).toHaveBeenCalledWith(expect.any(String), 'soundcloud'));
  });

  it('plays SoundCloud and advances the queue on widget finish', async () => {
    window.vibe = createBridge();
    const rain = { ...result, id: '123', title: 'Rain', shareUrl: 'https://soundcloud.com/demo/rain', streamUrl: undefined };
    vi.mocked(window.vibe.searchTracks).mockImplementation(async (_, source) => source === 'soundcloud'
      ? [rain, { ...rain, id: '456', title: 'Storm', shareUrl: 'https://soundcloud.com/demo/storm' }] : [result]);
    render(<App />);
    fireEvent.contextMenu(screen.getByTitle('ПКМ — открыть VibePlayer'));
    fireEvent.change(await screen.findByLabelText('Источник музыки'), { target: { value: 'soundcloud' } });
    fireEvent.click(await screen.findByRole('button', { name: /Rain/ }));
    expect(localStorage.getItem('vibe:catalog-source')).toBe('soundcloud');
    const frame = screen.getByTitle('SoundCloud — Rain') as HTMLIFrameElement;
    expect(frame).not.toBeVisible();
    expect(screen.getByRole('heading', { name: rain.title })).toBeVisible();
    expect(document.querySelector('.now-playing .hero-cover img')).toHaveAttribute('src', rain.cover);
    expect(document.querySelector('.now-playing .now-copy p')).toHaveTextContent(rain.author);
    expect(new URL(frame.src).searchParams.get('url')).toBe('https://api.soundcloud.com/tracks/123');
    const post = vi.spyOn(frame.contentWindow!, 'postMessage');
    const origin = 'https://w.soundcloud.com';
    const emit = (method: string, value?: unknown, from = origin) => fireEvent(window,
      new MessageEvent('message', { origin: from, source: frame.contentWindow, data: JSON.stringify({ method, value }) }));
    emit('ready', null, 'https://invalid.example');
    expect(post).not.toHaveBeenCalled();
    emit('ready');
    expect(post).toHaveBeenCalledWith(JSON.stringify({ method: 'play', value: null }), origin);
    emit('play');
    emit('playProgress', { currentPosition: 12000 });
    expect(screen.getByText('0:12')).toBeInTheDocument();
    fireEvent.click(screen.getByTitle('Пауза'));
    expect(post).toHaveBeenCalledWith(JSON.stringify({ method: 'pause', value: null }), origin);
    fireEvent.change(screen.getByLabelText('Позиция воспроизведения'), { target: { value: '500' } });
    expect(post).toHaveBeenCalledWith(JSON.stringify({ method: 'seekTo', value: 60000 }), origin);
    fireEvent.click(screen.getByTitle('Выключить звук'));
    expect(post).toHaveBeenCalledWith(JSON.stringify({ method: 'setVolume', value: 0 }), origin);
    fireEvent.click(screen.getByTitle('Открыть источник'));
    expect(window.vibe.openExternal).toHaveBeenCalledWith(rain.shareUrl);
    fireEvent.click(screen.getByLabelText('В избранное'));
    expect(localStorage.getItem('vibe:favorites')).toContain('soundcloud:123');
    fireEvent.click(screen.getByTitle('Играть'));
    emit('finish');
    expect(await screen.findByTitle('SoundCloud — Storm')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Storm' })).toBeVisible();
    expect(frame.isConnected).toBe(false);
    expect(window.vibe.resolveTrack).not.toHaveBeenCalled();
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
  });

  it('connects pause, seek, volume and mute controls', async () => {
    localStorage.setItem('vibe:volume', '0.8');
    const { audio } = await openAndPlay();
    expect(audio.volume).toBeCloseTo(0.09);
    fireEvent.change(screen.getByRole('slider', { name: 'Позиция воспроизведения' }), { target: { value: '500' } });
    expect(audio.currentTime).toBe(60);
    fireEvent.change(screen.getByRole('slider', { name: 'Громкость' }), { target: { value: '0.35' } });
    expect(audio.volume).toBeCloseTo(0.35 ** 2);
    expect(localStorage.getItem('vibe:volume-v2')).toBe('0.35');
    expect(screen.getByRole('slider', { name: 'Громкость' })).toHaveStyle({ '--range-progress': '35%' });
    fireEvent.click(screen.getByTitle('Выключить звук'));
    expect(audio.muted).toBe(true);
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('ЗАГРУЗКА…')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Пауза' }));
    expect(screen.getByRole('button', { name: 'Играть' })).toBeInTheDocument();
  });

  it('debounces the search field and sends the exact query through IPC', async () => {
    await openAndPlay();
    fireEvent.click(screen.getByRole('button', { name: 'Поиск' }));
    expect(screen.queryByText('Electronic')).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox', { name: 'Поиск музыки' }), { target: { value: 'Daft Punk Get Lucky' } });
    expect(screen.getByText('Ищем треки…')).toBeInTheDocument();
    await waitFor(() => expect(window.vibe!.searchTracks).toHaveBeenCalledWith('Daft Punk Get Lucky'), { timeout: 2000 });
    expect(await screen.findByRole('button', { name: /Audio stream test/ })).toBeInTheDocument();
  });

  it('shows a readable search error and offers retry', async () => {
    window.vibe = createBridge();
    vi.mocked(window.vibe.searchTracks).mockRejectedValue(new Error("Error invoking remote method 'search-tracks': Error: Проверь интернет"));
    render(<App />);
    fireEvent.contextMenu(screen.getByTitle('ПКМ — открыть VibePlayer'));
    expect(await screen.findByText('Проверь интернет')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    await waitFor(() => expect(window.vibe!.searchTracks).toHaveBeenCalledTimes(2));
  });

  it('opens search from the island, selects a hint by keyboard and clears persisted history', async () => {
    window.vibe = createBridge();
    localStorage.setItem('vibe:search-history', JSON.stringify(['Night Drive']));
    render(<App />);
    fireEvent.keyDown(window, { code: 'KeyK', ctrlKey: true });
    const field = await screen.findByRole('textbox');
    expect(field).toHaveFocus();
    expect(window.vibe.searchTracks).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: 'nig' } });
    fireEvent.keyDown(field, { key: 'ArrowDown' });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(field).toHaveValue('Night Drive');
    await waitFor(() => expect(window.vibe!.searchTracks).toHaveBeenCalledWith('Night Drive'));
    expect(window.vibe.searchTracks).not.toHaveBeenCalledWith('nig');
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(field).toHaveValue('');
    fireEvent.click(screen.getByRole('button', { name: 'Очистить историю' }));
    expect(localStorage.getItem('vibe:search-history')).toBeNull();
  });

  it('ignores a delayed response after clearing the search and saves confirmed queries only', async () => {
    window.vibe = createBridge();
    window.vibe.cancelCatalog = vi.fn().mockResolvedValue(undefined);
    let finish!: (tracks: SearchTrackResult[]) => void;
    const delayed = new Promise<SearchTrackResult[]>(resolve => { finish = resolve; });
    vi.mocked(window.vibe.searchTracks).mockImplementation(q => q === 'slow' ? delayed : Promise.resolve([result]));
    render(<App />);
    fireEvent.click(screen.getByTitle('Поиск (Ctrl+K)'));
    const field = await screen.findByRole('textbox');
    fireEvent.change(field, { target: { value: 'slow' } });
    await waitFor(() => expect(window.vibe!.searchTracks).toHaveBeenCalledWith('slow'));
    expect(localStorage.getItem('vibe:search-history')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Очистить' }));
    expect(window.vibe.cancelCatalog).toHaveBeenCalled();
    fireEvent.change(field, { target: { value: 'fast' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    await screen.findByRole('button', { name: /Audio stream test/ });
    finish([{ ...result, title: 'Old result' }]);
    await delayed;
    expect(screen.queryByText('Old result')).not.toBeInTheDocument();
    expect(localStorage.getItem('vibe:search-history')).toBe('["fast"]');
  });

  it('folds the player and skips songs without reopening the window', async () => {
    window.vibe = createBridge();
    vi.mocked(window.vibe.searchTracks).mockResolvedValue([result, { ...result, id: 'abcdefghijk', title: 'Next song' }]);
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Открыть VibePlayer' }));
    fireEvent.click(await screen.findByRole('button', { name: /Audio stream test/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Свернуть' }));
    await screen.findByTitle('ПКМ — открыть VibePlayer');
    expect(window.vibe.setExpanded).toHaveBeenLastCalledWith(false);
    fireEvent.click(screen.getByTitle('Следующий'));
    expect(screen.getByText('Next song')).toBeInTheDocument();
    expect(window.vibe.setExpanded).toHaveBeenCalledTimes(2);
  });

  it('remembers a result selection, keeps ten recent terms and supports deleting one', async () => {
    window.vibe = createBridge();
    const terms = Array.from({ length: 10 }, (_, index) => `Запрос ${index}`);
    localStorage.setItem('vibe:search-history', JSON.stringify(terms));
    render(<App />);
    fireEvent.click(screen.getByTitle('Поиск (Ctrl+K)'));
    const field = await screen.findByRole('textbox');
    fireEvent.change(field, { target: { value: '  Новый   запрос ' } });
    fireEvent.click(await screen.findByRole('button', { name: /Audio stream test/ }));
    const saved = () => JSON.parse(localStorage.getItem('vibe:search-history') || '[]');
    expect(saved()).toEqual(['Новый запрос', ...terms.slice(0, 9)]);
    fireEvent.click(screen.getByRole('button', { name: 'Очистить' }));
    fireEvent.click(screen.getByRole('button', { name: 'Удалить запрос Новый запрос' }));
    expect(saved()).toEqual(terms.slice(0, 9));
  });

  it('persists favorites without expiring stream URLs', async () => {
    await openAndPlay();
    fireEvent.click(screen.getByRole('button', { name: 'В избранное' }));
    const saved = JSON.parse(localStorage.getItem('vibe:favorites') || '[]');
    expect(saved).toHaveLength(1);
    expect(saved[0].audio).toBe('');
    expect(saved[0].youtubeId).toBe(result.id);
    expect(saved[0].streamExpiresAt).toBeUndefined();
  });

  it('repeats a single queued track without replacing the Audio instance', async () => {
    const { audio } = await openAndPlay();
    fireEvent.click(screen.getByTitle('Повтор'));
    fireEvent.click(screen.getByTitle('Повтор'));
    fireEvent.ended(audio);
    await waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2));
    expect(audio.currentTime).toBe(0);
  });
});
