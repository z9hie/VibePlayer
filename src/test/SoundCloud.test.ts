import { createRequire } from 'node:module';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const { createTrackSearch } = require('../../electron/track-search.cjs');
const { parseSoundCloudSearch } = require('../../electron/soundcloud.cjs');
const item = {
  id: '23456789', title: ' Rain ', uploader: 'Recorder', duration: 180.6,
  webpage_url: 'https://soundcloud.com/example/rain-1', url: 'https://api.soundcloud.com/tracks/23456789',
  thumbnails: [{ id: 't500x500', url: 'https://i1.sndcdn.com/artwork.jpg' }],
};

describe('SoundCloud search', () => {
  it('keeps unique public results and exposes only metadata', () => {
    const entries = [null, item, item, { ...item, id: '5', availability: 'private' },
      { ...item, id: '6', webpage_url: 'https://soundcloud.com.example.org/artist/song' },
      { ...item, id: 'bad' }, { ...item, id: '42', title: ' ' }];
    expect(parseSoundCloudSearch(JSON.stringify({ entries }))).toEqual([{
      id: item.id, title: 'Rain', author: item.uploader, duration: item.duration,
      shareUrl: item.webpage_url, cover: item.thumbnails[0].url,
    }]);
    expect(() => parseSoundCloudSearch('{}')).toThrow('SoundCloud');
    expect(() => parseSoundCloudSearch('bad')).toThrow('SoundCloud');
  });

  it('separates catalog caches and passes the query as a single argument', async () => {
    const queryCatalog = vi.fn().mockResolvedValue([{ id: 'abcdefghijk' }]);
    const execFile = vi.fn((_file, _args, _options, done) => done(null, JSON.stringify({ entries: [item] }), ''));
    const service = createTrackSearch({ projectRoot: '.', existsSync: () => true, queryCatalog, execFile });
    const query = 'rain & wind';
    await service.searchTracks(query);
    const tracks = await service.searchTracks(query, 'soundcloud');
    expect(tracks[0].id).toBe(item.id);
    expect(execFile.mock.calls[0][1].at(-1)).toBe('scsearch12:rain & wind');
    expect(execFile.mock.calls[0][1].slice(0, 3)).toEqual(['--no-plugin-dirs', '--plugin-dirs', path.resolve('electron/plugins')]);
    expect(await service.searchTracks(query, 'soundcloud')).toEqual(tracks);
    expect(execFile).toHaveBeenCalledOnce();
    expect(queryCatalog).toHaveBeenCalledOnce();
    service.dispose();
  });

  it('uses the bundled thumbnail plugin outside app.asar for SoundCloud only', async () => {
    const execFile = vi.fn((_file, _args, _options, done) => done(null, '{"entries":[]}', ''));
    const service = createTrackSearch({ isPackaged: true, resourcesPath: '/app/resources', existsSync: () => true, execFile });
    await service.searchTracks('ocean', 'soundcloud');
    await service.searchTracks('ocean', 'youtube');
    expect(execFile.mock.calls[0][1]).toContain(path.join('/app/resources', 'plugins'));
    expect(execFile.mock.calls[1][1]).not.toContain('--plugin-dirs');
  });

  it('reports SoundCloud rate limiting without a YouTube fallback', async () => {
    const queryCatalog = vi.fn();
    const execFile = vi.fn((_file, _args, _options, done) => done(new Error('HTTP Error 429'), '', ''));
    const service = createTrackSearch({ projectRoot: '.', existsSync: () => true, queryCatalog, execFile });
    await expect(service.searchTracks('rain', 'soundcloud')).rejects.toThrow('Слишком много запросов к SoundCloud');
    expect(queryCatalog).not.toHaveBeenCalled();
    service.dispose();
  });
});
