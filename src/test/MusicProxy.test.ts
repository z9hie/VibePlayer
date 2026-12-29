import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it, expect, vi } from 'vitest';

const require = createRequire(import.meta.url);
const { createMusicProxy, normalizeProxy, probe } = require('../../electron/music-proxy.cjs');
const { createTrackSearch } = require('../../electron/track-search.cjs');
const config = { type: 'socks5', host: '127.0.0.1', port: 1080 };
const mockSession = () => ({ setProxy: vi.fn(), closeAllConnections: vi.fn(),
  resolveProxy: vi.fn().mockResolvedValue('SOCKS5 127.0.0.1:1080'), fetch: vi.fn() });

describe('music proxy', () => {
  it.each(['user:pass@host', 'http://host', 'bad; DIRECT', 'foo/bar', '999.1.1.1', ''])('rejects host %s', host => {
    expect(() => normalizeProxy({ ...config, host })).toThrow();
  });
  it('validates port and protocol', () => {
    for (const port of [0, -1, 65536, 1.3, '80']) expect(() => normalizeProxy({ ...config, port })).toThrow();
    expect(() => normalizeProxy({ ...config, type: 'ftp' })).toThrow();
    expect(normalizeProxy({ ...config, host: ' ::1 ' }).host).toBe('::1');
  });
  it('persists, restores and removes the selection, rolling back on failure', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'vibe-proxy-'));
    const session = mockSession();
    try {
      const proxy = createMusicProxy(dir, session);
      await proxy.save(config);
      const next = createMusicProxy(dir, session);
      await next.load();
      expect(next.url()).toBe('socks5://127.0.0.1:1080');
      session.resolveProxy.mockResolvedValueOnce('DIRECT');
      await expect(next.save({ ...config, port: 9999 })).rejects.toThrow();
      expect(next.get()).toEqual(config);
      await next.save(null);
      expect(session.setProxy).toHaveBeenLastCalledWith({ mode: 'system' });
      await next.load();
      expect(next.url()).toBe('');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  it('reports service availability separately', async () => {
    const session = mockSession();
    session.fetch.mockResolvedValueOnce({ ok: true }).mockRejectedValueOnce(new Error());
    expect(await probe(session, config)).toEqual([true, false]);
  });
  it('passes the proxy to both catalogs and YouTube playback, clears cached searches', async () => {
    const execFile = vi.fn((_file, _args, _options, callback) => callback(null, JSON.stringify({
      entries: [{ id: 'abcdefghijk', title: 'Rain', artist: 'Test' }], id: 'abcdefghijk', url: 'https://audio.googlevideo.com/test',
    }), ''));
    const service = createTrackSearch({ projectRoot: '/test', existsSync: () => true, execFile, proxyUrl: () => 'http://localhost:8080' });
    await service.searchTracks('rain');
    await service.searchTracks('rain');
    expect(execFile).toHaveBeenCalledTimes(1);
    service.resetNetwork();
    await service.searchTracks('rain');
    await service.searchTracks('rain', 'soundcloud');
    await service.resolveTrack('abcdefghijk');
    expect(execFile).toHaveBeenCalledTimes(4);
    for (const [, args] of execFile.mock.calls) expect(args.slice(0, 2)).toEqual(['--proxy', 'http://localhost:8080']);
  });
});
