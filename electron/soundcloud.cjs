function isSoundCloudTrack(value) {
  return typeof value === 'string' && /^https:\/\/soundcloud\.com\/[\w-]+\/[\w-]+$/.test(value);
}

function parseSoundCloudSearch(stdout) {
  let data;
  try { data = JSON.parse(stdout); } catch { /* Invalid provider response. */ }
  if (!Array.isArray(data?.entries)) throw new Error('Не удалось прочитать результаты SoundCloud. Обнови yt-dlp.');

  const tracks = new Map();
  for (const entry of data.entries) {
    if (!entry || entry.is_live || entry._type === 'playlist' || entry.availability === 'private' ||
        !isSoundCloudTrack(entry.webpage_url) || !/^[1-9]\d{0,18}$/.test(String(entry.id)) ||
        typeof entry.title !== 'string' || !entry.title.trim()) continue;
    const id = String(entry.id);
    if (tracks.has(id)) continue;
    const images = Array.isArray(entry.thumbnails) ? entry.thumbnails : [];
    const cover = [images.find(image => image?.id === 't500x500')?.url, entry.thumbnail, images.at(-1)?.url]
      .find(url => typeof url === 'string' && /^https:\/\/[\w-]+\.sndcdn\.com\//.test(url));
    const artist = [entry.artist, entry.uploader].find(value => typeof value === 'string' && value.trim());
    tracks.set(id, {
      id, title: entry.title.trim(), author: artist?.trim() || 'SoundCloud',
      duration: Number.isFinite(entry.duration) && entry.duration > 0 ? entry.duration : 0,
      cover: cover || '', shareUrl: entry.webpage_url,
    });
    if (tracks.size === 12) break;
  }
  return [...tracks.values()];
}

module.exports = { isSoundCloudTrack, parseSoundCloudSearch };
