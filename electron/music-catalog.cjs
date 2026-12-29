// WEB_REMIX is YouTube Music's web client. This filter selects its Songs shelf.
const SONGS = 'EgWKAQIIAWoKEAkQBRAKEAMQBA%3D%3D';

function parseSongs(data) {
  const tabs = data?.contents?.tabbedSearchResultsRenderer?.tabs;
  const sections = tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents;
  const shelf = sections?.find(section => section.musicShelfRenderer)?.musicShelfRenderer;
  if (!Array.isArray(shelf?.contents)) throw new Error('Неизвестный формат каталога YouTube Music');

  const seen = new Set();
  const tracks = [];
  for (const row of shelf.contents) {
    const item = row?.musicResponsiveListItemRenderer;
    const id = item?.playlistItemData?.videoId;
    if (typeof id !== 'string' || !/^[\w-]{11}$/.test(id) || seen.has(id)) continue;
    const columns = item.flexColumns;
    const name = columns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs?.[0];
    const type = name?.navigationEndpoint?.watchEndpoint?.watchEndpointMusicSupportedConfigs?.watchEndpointMusicConfig?.musicVideoType;
    if (type !== 'MUSIC_VIDEO_TYPE_ATV' || typeof name.text !== 'string' || !name.text.trim()) continue;
    const info = columns[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs;
    if (!Array.isArray(info)) continue;
    const artists = info.filter(run => run?.navigationEndpoint?.browseEndpoint?.browseEndpointContextSupportedConfigs
      ?.browseEndpointContextMusicConfig?.pageType === 'MUSIC_PAGE_TYPE_ARTIST').map(run => run.text).filter(Boolean);
    const time = info.at(-1)?.text;
    const duration = typeof time === 'string' && /^\d+(:[0-5]\d){1,2}$/.test(time)
      ? time.split(':').reduce((total, part) => total * 60 + Number(part), 0) : 0;
    const image = item.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails?.at(-1)?.url;
    const cover = typeof image === 'string' && /^https:\/\/[\w.-]+\.(?:ytimg\.com|googleusercontent\.com|ggpht\.com)\//i.test(image)
      ? image : `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
    const author = artists.join(', ') || info[0]?.text;
    if (typeof author !== 'string' || !author.trim()) continue;
    seen.add(id);
    tracks.push({ id, title: name.text.trim(), author: author.trim(), cover, duration });
  }
  if (shelf.contents.length && !tracks.length) throw new Error('В каталоге нет данных о песнях');
  return tracks;
}

async function queryCatalog(query, signal, request = fetch) {
  const date = new Date().toISOString().slice(0, 10).replaceAll('-', '');
  const response = await request('https://music.youtube.com/youtubei/v1/search?prettyPrint=false', {
    method: 'POST',
    signal: AbortSignal.any([signal, AbortSignal.timeout(4_000)]),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      context: { client: { clientName: 'WEB_REMIX', clientVersion: `1.${date}.01.00`, hl: 'ru' } },
      query, params: SONGS,
    }),
  });
  if (!response.ok) throw new Error(`YouTube Music: ${response.status}`);
  return parseSongs(await response.json());
}

module.exports = { queryCatalog, parseSongs };
