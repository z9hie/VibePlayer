import type { Track } from './types';

export async function fetchSoundCloudTracks(query: string, genre: string): Promise<Track[]> {
  if (!window.vibe?.searchTracks) throw new Error('Поиск доступен только в приложении VibePlayer');
  const items = await window.vibe.searchTracks(query || `${genre || 'chill'} music`, 'soundcloud');
  return items.map(item => ({
    id: `soundcloud:${item.id}`, source: 'soundcloud', soundcloudId: item.id,
    title: item.title, artist: item.author, album: 'SoundCloud',
    duration: item.duration, cover: item.cover, audio: '',
    shareUrl: item.shareUrl || '', license: '', tags: ['music', 'soundcloud'], accent: '#ff884d',
  }));
}
