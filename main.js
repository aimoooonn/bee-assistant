const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const { app, BrowserWindow, screen, ipcMain, desktopCapturer, globalShortcut } = require('electron');
const { GoogleGenAI } = require('@google/genai');

app.commandLine.appendSwitch('enable-transparent-visuals');

const configPath = path.join(app.getPath('userData'), 'config.json');
function getSavedKey() {
  if (process.env.GEMINI_API_KEY) return process.env.GEMINI_API_KEY;
  try {
    return JSON.parse(fs.readFileSync(configPath, 'utf8')).apiKey || '';
  } catch {
    return '';
  }
}

let ai = getSavedKey() ? new GoogleGenAI({ apiKey: getSavedKey() }) : null;
let mainWindow;
let isVisible = true;
let isDragging = false;
let isPaused = false;
const WIN_W = 400;
const WIN_H = 440;
const chatHistory = [];

let pos = { x: 400, y: 200 };
let target = { x: 500, y: 250 };
let vel = { x: 0, y: 0 };
let dragOffset = { x: 200, y: 220 };

function moveWindow(x, y) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const ix = Math.round(x) | 0;
  const iy = Math.round(y) | 0;
  if (!Number.isFinite(ix) || !Number.isFinite(iy)) return;
  try {
    mainWindow.setPosition(ix, iy);
  } catch {}
}

function createWindow() {
  const area = screen.getPrimaryDisplay().workArea;
  pos = { x: area.x + area.width - WIN_W - 80, y: area.y + 120 };
  target = { ...pos };

  mainWindow = new BrowserWindow({
    width: WIN_W,
    height: WIN_H,
    x: pos.x | 0,
    y: pos.y | 0,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    hasShadow: false,
    resizable: false,
    skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
    },
  });

  mainWindow.loadFile('index.html');

  setInterval(() => {
    if (!isVisible || isDragging || isPaused) return;
    const a = screen.getPrimaryDisplay().workArea;
    target.x = a.x + Math.random() * Math.max(100, a.width - WIN_W);
    target.y = a.y + Math.random() * Math.max(100, a.height - WIN_H);
  }, 4000);

  setInterval(() => {
    if (!mainWindow || mainWindow.isDestroyed() || !isVisible) return;

    const pt = screen.getCursorScreenPoint();
    if (isDragging) {
      pos.x = pt.x - dragOffset.x;
      pos.y = pt.y - dragOffset.y;
      target.x = pos.x;
      target.y = pos.y;
      moveWindow(pos.x, pos.y);
      return;
    }

    const bounds = mainWindow.getBounds();
    mainWindow.webContents.send('cursor-pos', {
      x: (pt.x - (bounds.x + WIN_W / 2)) / (WIN_W / 2),
      y: -(pt.y - (bounds.y + WIN_H / 2)) / (WIN_H / 2),
      vx: vel.x,
    });

    if (!isPaused) {
      const t = Date.now();
      const bounceY = Math.abs(Math.sin(t * 0.0055)) * 18;
      const dx = target.x - pos.x;
      const dy = target.y + bounceY - pos.y;
      vel.x = vel.x * 0.92 + dx * 0.003;
      vel.y = vel.y * 0.92 + dy * 0.004;
      pos.x += vel.x;
      pos.y += vel.y;
      moveWindow(pos.x, pos.y);
    }
  }, 16);

  globalShortcut.register('CommandOrControl+Alt+B', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    isVisible = !isVisible;
    if (isVisible) {
      mainWindow.showInactive();
      mainWindow.webContents.send('set-active', true);
    } else {
      mainWindow.hide();
      mainWindow.webContents.send('set-active', false);
    }
  });
}

ipcMain.handle('has-api-key', () => Boolean(ai));
ipcMain.handle('save-api-key', (_e, key) => {
  const clean = (key || '').trim();
  if (!clean) return false;
  fs.mkdirSync(path.dirname(configPath), { recursive: true });
  fs.writeFileSync(configPath, JSON.stringify({ apiKey: clean }));
  ai = new GoogleGenAI({ apiKey: clean });
  return true;
});

ipcMain.on('drag-start', () => {
  isDragging = true;
  vel = { x: 0, y: 0 };
  const pt = screen.getCursorScreenPoint();
  dragOffset = { x: pt.x - pos.x, y: pt.y - pos.y };
});
ipcMain.on('drag-move', () => {});
ipcMain.on('drag-end', () => { isDragging = false; });
ipcMain.on('set-paused', (_e, p) => { isPaused = p; });
ipcMain.on('quit-app', () => app.quit());

async function captureScreenBase64() {
  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: { width: 1280, height: 720 },
  });
  return sources.length ? sources[0].thumbnail.toJPEG(75).toString('base64') : null;
}

ipcMain.handle('analyze-screen', async (_e, mob = 'Bee') => {
  if (!isVisible || !ai) return null;
  try {
    const img = await captureScreenBase64();
    if (!img) return null;
    const response = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: [
        { inlineData: { mimeType: 'image/jpeg', data: img } },
        { text: `You are a cute, witty 3D Minecraft ${mob} desktop companion. Look at the screen and make ONE short, fun observation (max 10 words, optional emoji). If nothing interesting is on screen, reply ONLY with "SKIP".` },
      ],
    });
    const text = response.text?.trim();
    return text && text !== 'SKIP' ? text : null;
  } catch (err) {
    console.error('Screen check error:', err.message);
    return null;
  }
});

ipcMain.handle('ask-assistant', async (_event, question, mob = 'Bee') => {
  if (!ai) return 'No API key set! Click me to add one.';
  try {
    const img = await captureScreenBase64();
    const parts = [];
    if (img) parts.push({ inlineData: { mimeType: 'image/jpeg', data: img } });
    parts.push({
      text: `You are a helpful, friendly 3D Minecraft ${mob} desktop assistant. Look at the user's screen if relevant and answer their request clearly and concisely (under 60 words unless code is needed).\n\nRecent context:\n${chatHistory.slice(-4).join('\n')}\n\nUser: ${question}`,
    });
    const response = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: parts,
    });
    const answer = response.text?.trim() || "Hmm, I couldn't quite catch that!";
    chatHistory.push(`User: ${question}`, `${mob}: ${answer}`);
    return answer;
  } catch (err) {
    console.error('Assistant error:', err.message);
    return `Oops: ${err.message}`;
  }
});

app.on('will-quit', () => globalShortcut.unregisterAll());
app.whenReady().then(() => setTimeout(createWindow, 300));
