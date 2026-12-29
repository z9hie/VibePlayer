export type LyricLine = { ms: number; text: string };

export function parseLrc(raw: string): LyricLine[] {
  const offset = Number(raw.match(/^\s*\[offset:\s*([+-]?\d{1,8})\s*\]/im)?.[1] ?? 0);
  const lines = new Map<number, string>();
  for (const row of raw.split(/\r\n?|\n/)) {
    const stamps: number[] = [];
    let text = row.trim();
    let match;
    while ((match = text.match(/^\[(\d{1,3}):([0-5]\d)(?:[.:](\d{1,3}))?\]\s*/))) {
      const ms = (Number(match[1]) * 60 + Number(match[2])) * 1000 + Number((match[3] ?? '').padEnd(3, '0'));
      stamps.push(Math.max(0, ms - offset));
      text = text.slice(match[0].length);
    }
    text = text.replace(/<\d{1,3}:\d\d[.:]\d{1,3}>/g, '').trim();
    for (const ms of stamps) {
      if (!lines.get(ms)) lines.set(ms, text);
    }
  }
  if (![...lines.values()].some(Boolean)) return [];
  return [...lines].map(([ms, text]) => ({ ms, text })).sort((a, b) => a.ms - b.ms);
}

// Look up the current line from the actual playback position, including after seeks.
export function lineAt(lines: LyricLine[], seconds: number) {
  let lo = 0;
  let hi = lines.length;
  const now = Math.round(seconds * 1000);
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (lines[mid].ms <= now) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

// LRC gives us line starts. Leave a short white lead-in and a fully lit tail.
export function lineProgress(lines: LyricLine[], index: number, seconds: number, duration: number) {
  const line = lines[index];
  if (!line?.text) return 0;
  const end = lines[index + 1]?.ms ?? (duration * 1000 > line.ms ? duration * 1000 : line.ms + 4000);
  const span = end - line.ms;
  const lead = Math.min(240, span * 0.1);
  const tail = Math.min(320, span * 0.1);
  return Math.min(1, Math.max(0, (seconds * 1000 - line.ms - lead) / (span - lead - tail)));
}
