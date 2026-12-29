import type { Track } from './types';

export function cleanQuery(value: string) {
  return value.trim().replace(/\s+/g, ' ');
}

function words(value: string) {
  return value.normalize('NFKC').toLowerCase().replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function titleKey(title: string) {
  return words(title.replace(/\s*[(\[]\s*(?:official\s+)?(?:audio|video|music video|lyrics?)\s*[)\]]/gi, ''));
}

export function rankTracks(tracks: Track[], query: string) {
  const term = words(query);
  const tokens = new Set(term.split(' '));
  const scored = tracks.map(track => {
    const title = titleKey(track.title);
    const artist = track.artist === 'YouTube Music' ? '' : words(track.artist);
    const both = `${artist} ${title}`.trim();
    const fields = new Set(both.split(' '));
    let score = 0;
    if (term) {
      if (term === both || term === `${title} ${artist}`.trim()) score = 100;
      else if (term === title || term === artist) score = 90;
      else {
        const matches = [...tokens].filter(token => fields.has(token)).length;
        score = 60 * matches / tokens.size;
        if (title.startsWith(term) || artist.startsWith(term)) score += 15;
        else if (both.includes(term)) score += 8;
      }
    }
    return { track, title, artist, score };
  });

  // Stable sort keeps the provider's order for equally relevant results.
  const ids = new Set<string>();
  const versions = new Map<string, number[]>();
  return scored.sort((a, b) => b.score - a.score).filter(({ track, title, artist }) => {
    if (ids.has(track.id)) return false;
    ids.add(track.id);
    if (!artist || !title) return true;
    const key = `${artist}\n${title}`;
    const durations = versions.get(key) ?? [];
    if (durations.some(seconds => Math.abs(seconds - track.duration) <= 2)) return false;
    durations.push(track.duration);
    versions.set(key, durations);
    return true;
  }).map(item => item.track);
}

export function suggestions(query: string, recent: string[], tracks: Track[], defaults: string[]) {
  const term = words(query);
  const found = new Map<string, string>();
  const names = tracks.flatMap(t => [t.artist, t.title]);
  for (const value of [...recent, ...names, ...defaults]) {
    const key = words(value);
    if (!key || value.length > 300 || key === 'youtube music' || key === term || found.has(key)) continue;
    if (term && !key.includes(term)) continue;
    found.set(key, value);
  }
  return [...found.values()].sort((a, b) => Number(words(b).startsWith(term)) - Number(words(a).startsWith(term))).slice(0, 6);
}
