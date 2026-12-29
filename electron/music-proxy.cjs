const fs = require('node:fs');
const path = require('node:path');
const { isIP } = require('node:net');

const domains = [
  'youtube.com', 'youtu.be', 'youtube-nocookie.com', 'googlevideo.com', 'ytimg.com',
  'ggpht.com', 'googleusercontent.com', 'youtubei.googleapis.com', 'youtube.googleapis.com',
  'soundcloud.com', 'sndcdn.com',
];

function normalizeProxy(input) {
  if (input === null) return null;
  const { type, host, port } = input ?? {};
  if (!['http', 'socks5'].includes(type) || typeof host !== 'string' || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Выбери HTTP или SOCKS5 и укажи порт от 1 до 65535.');
  }
  const name = host.trim().toLowerCase();
  if (isIP(name) === 6 && !name.includes('%')) return { type, host: name, port };
  if (name.length > 253 || !name.split('.').every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) ||
      (/^\d+(?:\.\d+)*$/.test(name) && !isIP(name))) {
    throw new Error('Введи IP или имя сервера без протокола, порта и пароля.');
  }
  return { type, host: name, port };
}

function address({ host, port }) {
  return `${isIP(host) === 6 ? `[${host}]` : host}:${port}`;
}

function chromiumConfig(proxy) {
  if (!proxy) return { mode: 'system' };
  const route = `${proxy.type === 'http' ? 'PROXY' : 'SOCKS5'} ${address(proxy)}`;
  const script = `function FindProxyForURL(url, host) {
    var domains = ${JSON.stringify(domains)};
    for (var i = 0; i < domains.length; i++) {
      if (host === domains[i] || dnsDomainIs(host, '.' + domains[i])) return ${JSON.stringify(route)};
    }
    return 'DIRECT';
  }`;
  return { mode: 'pac_script', pacScript: 'data:application/x-ns-proxy-autoconfig;base64,' + Buffer.from(script).toString('base64') };
}

async function configure(session, proxy) {
  await session.setProxy(chromiumConfig(proxy));
  await session.closeAllConnections();
  if (proxy) {
    const route = await session.resolveProxy('https://music.youtube.com/');
    if (route === 'DIRECT' || !route.endsWith(`:${proxy.port}`)) throw new Error('Proxy route unavailable');
  }
}

async function probe(session, proxy) {
  await configure(session, proxy);
  // The YouTube Music homepage can redirect to a consent page even when its catalog works.
  const checks = ['https://music.youtube.com/robots.txt', 'https://w.soundcloud.com/player/api.js'];
  return Promise.all(checks.map(async url => {
    try {
      const response = await session.fetch(url, {
        signal: AbortSignal.timeout(8000), credentials: 'omit', cache: 'no-store', redirect: 'error',
      });
      await response.body?.cancel();
      return response.ok;
    } catch { return false; }
  }));
}

function createMusicProxy(directory, session) {
  const file = path.join(directory, 'music-proxy.json');
  let current = null;
  return {
    get: () => current,
    url: () => current ? `${current.type}://${address(current)}` : '',
    fetch: (url, options) => current ? session.fetch(url, { ...options, credentials: 'omit' }) : fetch(url, options),
    async load() {
      if (!fs.existsSync(file)) return;
      const saved = normalizeProxy(JSON.parse(fs.readFileSync(file, 'utf8')));
      await configure(session, saved);
      current = saved;
    },
    async save(input) {
      const next = normalizeProxy(input);
      try {
        await configure(session, next);
        if (next) {
          fs.writeFileSync(file + '.tmp', JSON.stringify(next), { mode: 0o600 });
          fs.renameSync(file + '.tmp', file);
        } else fs.rmSync(file, { force: true });
        current = next;
      } catch (error) {
        await configure(session, current);
        throw error;
      }
    },
  };
}

module.exports = { createMusicProxy, normalizeProxy, chromiumConfig, probe };
