const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('vibe', {
  getProxy: () => ipcRenderer.invoke('proxy:settings', 'get'),
  checkProxy: (config) => ipcRenderer.invoke('proxy:settings', 'check', config),
  saveProxy: (config) => ipcRenderer.invoke('proxy:settings', 'save', config),
  onProxyOpen: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('proxy:open', listener);
    return () => ipcRenderer.removeListener('proxy:open', listener);
  },
  setExpanded: (value) => ipcRenderer.invoke('window:set-expanded', value),
  hide: () => ipcRenderer.invoke('window:hide'),
  quit: () => ipcRenderer.invoke('app:quit'),
  openExternal: (url) => ipcRenderer.invoke('shell:open-external', url),
  searchTrack: (query) => ipcRenderer.invoke('search-track', query),
  searchTracks: (query, source) => ipcRenderer.invoke('search-tracks', query, source),
  cancelCatalog: () => ipcRenderer.invoke('cancel-catalog'),
  resolveTrack: (videoId, refresh) => ipcRenderer.invoke('resolve-track', videoId, refresh === true),
  onExpanded: (callback) => {
    const listener = (_event, value) => callback(value);
    ipcRenderer.on('window:expanded', listener);
    return () => ipcRenderer.removeListener('window:expanded', listener);
  },
});
