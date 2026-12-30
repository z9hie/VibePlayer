// Windows: node scripts/portable-launch-check.cjs "release/VibePlayer 1.4.2.exe"
// Run the packaged Electron runtime without opening windows or touching user data.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

function launch(exe, args) {
  execFileSync(exe, [__filename, ...args], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    timeout: 90000, windowsHide: true, stdio: 'inherit',
  });
}

if (!process.versions.electron) {
  const exe = path.resolve(process.argv[2]);
  const tmp = fs.mkdtempSync(path.join(path.dirname(exe), 'launch-check-'));
  try {
    launch(exe, [tmp]);
    const first = fs.readFileSync(path.join(tmp, 'first'), 'utf8');
    const second = fs.readFileSync(path.join(tmp, 'second'), 'utf8');
    assert.notEqual(first, second);
    console.log('Portable launches used separate directories; first copy still had both resources.');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
} else {
  const [, , tmp, second] = process.argv;
  const resources = path.join(path.dirname(process.execPath), 'resources');
  if (!second) launch(process.env.PORTABLE_EXECUTABLE_FILE, [tmp, 'second']);
  for (const file of ['yt-dlp.exe', 'plugins/vibe/yt_dlp_plugins/extractor/vibe_artwork.py']) {
    assert(fs.statSync(path.join(resources, file)).size > 0);
  }
  fs.writeFileSync(path.join(tmp, second || 'first'), resources);
}
