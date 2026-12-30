export type CatalogSource = 'youtube' | 'soundcloud';

export interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  cover: string;
  audio: string;
  shareUrl: string;
  license: string;
  tags: string[];
  accent: string;
  source?: 'demo' | CatalogSource;
  youtubeId?: string;
  soundcloudId?: string;
  streamExpiresAt?: number;
}

export type View = 'discover' | 'search' | 'queue' | 'favorites';
export type RepeatMode = 'off' | 'all' | 'one';

export interface MusicProxy {
  type: 'http' | 'socks5';
  host: string;
  port: number;
}

export interface VibeBridge {
  getProxy?: () => Promise<MusicProxy | null>;
  checkProxy?: (config: MusicProxy) => Promise<[boolean, boolean]>;
  saveProxy?: (config: MusicProxy | null) => Promise<MusicProxy | null>;
  onProxyOpen?: (callback: () => void) => () => void;
  setExpanded: (value: boolean) => Promise<boolean>;
  hide: () => Promise<void>;
  quit: () => Promise<void>;
  openExternal: (url: string) => Promise<void>;
  searchTrack: (query: string) => Promise<SearchTrackResult>;
  searchTracks: (query: string, source?: CatalogSource) => Promise<MusicSearchResult[]>;
  cancelCatalog?: () => Promise<void>;
  resolveTrack: (videoId: string, refresh?: boolean) => Promise<SearchTrackResult>;
  onExpanded: (callback: (value: boolean) => void) => () => void;
}

export interface MusicSearchResult {
  id: string;
  shareUrl?: string;
  album?: string;
  albumId?: string;
  title: string;
  author: string;
  duration: number;
  cover: string;
  streamUrl?: string;
}

export interface SearchTrackResult extends MusicSearchResult {
  streamUrl: string;
}

declare global {
  interface Window {
    vibe?: VibeBridge;
  }
}
