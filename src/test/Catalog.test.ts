import { describe, expect, it } from 'vitest';
import { rankTracks, suggestions } from '../catalog';
import { DEMO_TRACKS } from '../demo';

const base = { ...DEMO_TRACKS[0], artist: 'Орёл', title: 'До утра', duration: 155 };

describe('Song relevance and suggestions', () => {
  it('prioritizes exact matches in either order and preserves ties', () => {
    const a = { ...base, id: 'a', title: 'До утра (Live)' };
    const b = { ...base, id: 'b', title: 'До утра (Remix)' };
    for (const query of ['до утра — ОРЕЛ', 'орёл до утра', 'До утра']) {
      expect(rankTracks([a, b, base], query)).toEqual([base, a, b]);
    }
  });

  it('removes duplicate IDs and recordings while retaining different versions and artists', () => {
    const duplicate = { ...base, id: 'dup', title: 'До утра (Official Audio)', duration: 156 };
    const long = { ...base, id: 'long', duration: 281 };
    const other = { ...base, id: 'other', artist: 'Другой' };
    expect(rankTracks([base, duplicate, base, long, other], '')).toEqual([base, long, other]);
  });

  it('matches local hints without case- or punctuation-only repeats', () => {
    expect(suggestions('оре', ['Орел!', 'Море'], [base], [])).toEqual(['Орел!', 'Море']);
    expect(suggestions('до утра', [], [base], [])).toEqual([]);
  });
});
