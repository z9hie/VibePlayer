const { createHash } = require('node:crypto');
const { readFile, rename, rm, writeFile } = require('node:fs/promises');
const path = require('node:path');

// Pin the exact upstream Windows dependency used for VibePlayer 1.4.0.
const version = '2026.12.12';
const expected = '4ecf269cf8d492df9a1e5c8b52658a2b531bb18cb7739045229707fa3d8c76b6';
const url = `https://github.com/yt-dlp/yt-dlp/releases/download/${version}/yt-dlp.exe`;
const target = path.resolve(__dirname, '../public/yt-dlp.exe');

function verify(bytes) {
  if (createHash('sha256').update(bytes).digest('hex') !== expected) {
    throw new Error('Unexpected yt-dlp.exe SHA-256. Check the upstream release and any existing public/yt-dlp.exe.');
  }
}

async function prepare() {
  try {
    verify(await readFile(target));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const response = await fetch(url, { signal: AbortSignal.timeout(120000) });
    if (!response.ok) throw new Error(`yt-dlp download failed: HTTP ${response.status}`);
    const data = Buffer.from(await response.arrayBuffer());
    verify(data);
    const tmp = path.join(path.dirname(target), `yt-dlp-${process.pid}.tmp`);
    await writeFile(tmp, data, { flag: 'wx' });
    try { await rename(tmp, target); } finally { await rm(tmp, { force: true }); }
  }
  console.log(`Verified yt-dlp ${version} SHA-256: ${expected}`);
}

prepare().catch(error => { console.error(error.message); process.exitCode = 1; });
