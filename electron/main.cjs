const { app, BrowserWindow, Tray, Menu, ipcMain, nativeImage, screen, shell, session, dialog } = require('electron');
const { createMusicProxy, normalizeProxy, probe } = require('./music-proxy.cjs');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { APP_ID } = require('./youtube-player.cjs');
const { createTrackSearch } = require('./track-search.cjs');
const { isSoundCloudTrack } = require('./soundcloud.cjs');
const { queryCatalog } = require('./music-catalog.cjs');

const isDev = !app.isPackaged;
delete process.env.YM_TOKEN; // Keep credentials out of child processes such as yt-dlp.
let musicProxy;
const trackSearch = createTrackSearch({
  queryCatalog: (query, signal) => queryCatalog(query, signal, musicProxy.fetch),
  fetch: (url, options) => musicProxy.fetch(url, options),
  proxyUrl: () => musicProxy.url(),
  isPackaged: app.isPackaged,
  resourcesPath: process.resourcesPath,
  projectRoot: path.join(__dirname, '..'),
});
const COLLAPSED_BOUNDS = { width: 370, height: 86 };
const EXPANDED_BOUNDS = { width: 460, height: 640 };

let mainWindow = null;
let tray = null;
let expanded = false;
let positionSaveTimer = null;
let collapsedAnchor = null;

function assetPath(...parts) {
  return path.join(__dirname, '..', ...parts);
}

function centeredBounds(size) {
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const area = display.workArea;
  const width = Math.min(size.width, area.width);
  const height = Math.min(size.height, Math.max(1, area.height - 24));
  return {
    width,
    height,
    x: Math.round(area.x + (area.width - width) / 2),
    y: Math.min(area.y + 12, area.y + area.height - height),
  };
}

function boundsAtPosition(size, centerX, topY) {
  const display = screen.getDisplayNearestPoint({ x: centerX, y: topY });
  const area = display.workArea;
  const width = Math.min(size.width, area.width);
  const height = Math.min(size.height, Math.max(1, area.height - 24));
  return {
    width,
    height,
    x: Math.min(Math.max(Math.round(centerX - width / 2), area.x), area.x + area.width - width),
    y: Math.min(Math.max(Math.round(topY), area.y), area.y + area.height - height),
  };
}

function positionFilePath() {
  return path.join(app.getPath('userData'), 'window-position.json');
}

function initialWindowBounds() {
  try {
    const position = JSON.parse(fs.readFileSync(positionFilePath(), 'utf8'));
    if (Number.isFinite(position.centerX) && Number.isFinite(position.y)) {
      return boundsAtPosition(COLLAPSED_BOUNDS, position.centerX, position.y);
    }
  } catch {}
  return centeredBounds(COLLAPSED_BOUNDS);
}

function saveWindowPosition() {
  if (positionSaveTimer) clearTimeout(positionSaveTimer);
  positionSaveTimer = null;
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const { x, y, width } = mainWindow.getBounds();
  try {
    const filePath = positionFilePath();
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify({ centerX: x + width / 2, y }), 'utf8');
  } catch {}
}

function scheduleWindowPositionSave() {
  if (positionSaveTimer) clearTimeout(positionSaveTimer);
  positionSaveTimer = setTimeout(saveWindowPosition, 250);
}

function setExpanded(value) {
  const next = Boolean(value);
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const current = mainWindow.getBounds();
  if (next && !expanded) collapsedAnchor = { centerX: current.x + current.width / 2, y: current.y };
  expanded = next;
  const anchor = !expanded && collapsedAnchor ? collapsedAnchor : { centerX: current.x + current.width / 2, y: current.y };
  const size = expanded ? EXPANDED_BOUNDS : COLLAPSED_BOUNDS;
  mainWindow.setBounds(boundsAtPosition(size, anchor.centerX, anchor.y), true);
  if (!expanded) collapsedAnchor = null;
  mainWindow.webContents.send('window:expanded', expanded);
}

function showPlayer() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  if (!mainWindow.isVisible()) mainWindow.show();
  mainWindow.focus();
}

function createWindow() {
  mainWindow = new BrowserWindow({
    ...initialWindowBounds(),
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    maximizable: false,
    minimizable: true,
    fullscreenable: false,
    alwaysOnTop: true,
    skipTaskbar: false,
    icon: assetPath('build', 'icon.png'),
    show: false,
    title: 'VibePlayer',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });

  mainWindow.setAlwaysOnTop(true, 'screen-saver');
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  mainWindow.on('move', scheduleWindowPositionSave);

  if (isDev) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173');
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.once('ready-to-show', () => mainWindow.show());

  mainWindow.on('close', saveWindowPosition);
}

function createTray() {
  const icon = nativeImage.createFromPath(assetPath('build', 'icon.png'));
  tray = new Tray(icon.resize({ width: 32, height: 32, quality: 'best' }));
  tray.setToolTip('VibePlayer');

  const menu = Menu.buildFromTemplate([
    { label: 'Открыть VibePlayer', click: showPlayer },
    { label: 'Сеть и прокси…', click: () => {
      showPlayer();
      setExpanded(true);
      mainWindow.webContents.send('proxy:open');
    } },
    { label: 'Свернуть в остров', click: () => {
      showPlayer();
      if (expanded) mainWindow.webContents.send('window:expanded', false);
    } },
    { type: 'separator' },
    { label: 'Выйти', click: () => app.quit() },
  ]);

  tray.setContextMenu(menu);
  tray.on('click', showPlayer);
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', showPlayer);

  app.whenReady().then(async () => {
    app.setAppUserModelId(APP_ID);
    musicProxy = createMusicProxy(app.getPath('userData'), session.defaultSession);
    try { await musicProxy.load(); } catch {
      const { response } = await dialog.showMessageBox({ type: 'warning', buttons: ['Выйти', 'Сбросить прокси'],
        message: 'Не удалось применить настройки прокси VibePlayer.', cancelId: 0 });
      if (response !== 1) return app.quit();
      try { await musicProxy.save(null); } catch { return app.quit(); }
    }
    createWindow();
    createTray();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
      else showPlayer();
    });
  });
}

app.on('before-quit', () => { trackSearch.dispose(); });
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

ipcMain.handle('window:set-expanded', (_event, value) => {
  setExpanded(value);
  return expanded;
});
ipcMain.handle('window:hide', () => mainWindow?.hide());
ipcMain.handle('app:quit', (event) => { assertTrackSender(event); app.quit(); });

ipcMain.handle('shell:open-external', async (_event, value) => {
  assertTrackSender(_event);
  const url = new URL(value);
  const allowed = url.protocol === 'https:' && !url.username && !url.password && !url.port && (
    isSoundCloudTrack(value) ||
    url.hostname === 'youtube.com' ||
    url.hostname.endsWith('.youtube.com') ||
    url.hostname === 'youtu.be'
  );
  if (!allowed) throw new Error('Blocked external URL');
  await shell.openExternal(url.toString());
});

function assertTrackSender(event) {
  const expectedUrl = isDev
    ? new URL(process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173').href
    : pathToFileURL(path.join(__dirname, '..', 'dist', 'index.html')).href;
  if (event.sender !== mainWindow?.webContents || event.senderFrame !== event.sender.mainFrame ||
      event.senderFrame.url.split('#')[0] !== expectedUrl) {
    throw new Error('Недопустимый источник IPC-запроса.');
  }
}

let proxyBusy = false;
ipcMain.handle('proxy:settings', async (event, action, input) => {
  assertTrackSender(event);
  if (action === 'get') return musicProxy.get();
  if (proxyBusy) throw new Error('Дождись завершения проверки.');
  const config = normalizeProxy(input);
  proxyBusy = true;
  try {
    if (action === 'check' && config) {
      const testSession = session.fromPartition('proxy-check', { cache: false });
      try { return await probe(testSession, config); }
      finally { await testSession.closeAllConnections(); }
    }
    if (action !== 'save') throw new Error();
    await musicProxy.save(config);
    trackSearch.resetNetwork();
    return musicProxy.get();
  } catch {
    throw new Error('Не удалось применить настройки. Проверь адрес и порт.');
  } finally { proxyBusy = false; }
});

ipcMain.handle('search-track', async (_event, query) => {
  assertTrackSender(_event);
  return trackSearch.searchTrack(query);
});

ipcMain.handle('search-tracks', async (_event, query, source) => {
  assertTrackSender(_event);
  return trackSearch.searchTracks(query, source);
});

ipcMain.handle('cancel-catalog', (event) => {
  assertTrackSender(event);
  trackSearch.cancelCatalog();
});

ipcMain.handle('resolve-track', async (_event, videoId, refresh) => {
  assertTrackSender(_event);
  return trackSearch.resolveTrack(videoId, refresh === true);
});
