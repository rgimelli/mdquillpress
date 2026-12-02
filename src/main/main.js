// mdQuillPress main process: document windows, files, menus, settings, templates and PDF export.
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, shell, systemPreferences } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getSettings, setSettings, addRecent } from './settings.js';
import * as templates from './templates.js';
import { exportPdf } from './export.js';
import { buildMenu } from './menu.js';
import { makeT, resolveLanguage } from '../shared/i18n.js';
import { exportFileName } from '../shared/layout.js';
import { parseFrontMatter, metaText } from '../shared/frontmatter.js';

const MD_EXT = /\.(md|markdown|mdown|mkd|mkdn|mdwn|txt)$/i;
const isMac = process.platform === 'darwin';
const docs = new Map();           // webContents.id -> document state
const pendingOpen = [];           // files received before the app was ready
let ready = false;

app.setName('mdQuillPress');
const appIcon = () => path.join(app.getAppPath(), 'dist/icon.png');

export const lang = () => resolveLanguage(getSettings().language, app.getLocale());
export const t = (k, v) => makeT(lang())(k, v);

/**
 * macOS adds its own items to the Edit and Window menus (Dictation, Emoji, Fill, Tile…) in the
 * language of the app bundle, chosen when the process starts. Keep the app's AppleLanguages in step
 * with the chosen language; returns true when it changed (effective from the next launch).
 */
function syncSystemLanguage() {
  if (!isMac) return false;
  const want = lang();
  const cur = systemPreferences.getUserDefault('AppleLanguages', 'array') || [];
  if (String(cur[0] || '').toLowerCase().startsWith(want)) return false;
  systemPreferences.setUserDefault('AppleLanguages', 'array', [want]);
  return true;
}

// ---------------------------------------------------------------- command line export
const exportIdx = process.argv.indexOf('--export');
if (exportIdx >= 0) {
  runCliExport(process.argv.slice(exportIdx + 1));
} else {
  if (!app.requestSingleInstanceLock()) app.quit();
  else startApp();
}

function argValue(args, name) {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}

async function runCliExport(args) {
  const input = args.find((a, i) => !a.startsWith('--') && !['--out', '--template'].includes(args[i - 1]));
  app.on('window-all-closed', () => {});
  await app.whenReady();
  try {
    if (!input) throw new Error('usage: mdquillpress --export <file.md> [--out file.pdf] [--template id]');
    const src = path.resolve(input);
    const markdown = fs.readFileSync(src, 'utf8');
    const templateId = argValue(args, '--template') || getSettings().exportTemplate;
    const out = path.resolve(argValue(args, '--out') || path.join(path.dirname(src), `${pdfName(markdown, src, templateId)}.pdf`));
    await exportPdf({ markdown, filePath: src, templateId, outPath: out, lang: lang(),
                      forceTemplate: !!argValue(args, '--template') });
    console.log(`Written ${out}`);
    app.exit(0);
  } catch (e) {
    console.error(e.message);
    app.exit(1);
  }
}

// ---------------------------------------------------------------- app lifecycle
function startApp() {
  app.on('open-file', (e, p) => {         // macOS: Finder double click, dock drop
    e.preventDefault();
    if (ready) openPaths([p]); else pendingOpen.push(p);
  });
  app.on('second-instance', (_e, argv, cwd) => {
    const files = filesFromArgv(argv.slice(1), cwd);
    if (files.length) openPaths(files);
    else {
      const w = BrowserWindow.getAllWindows()[0];
      if (w) { if (w.isMinimized()) w.restore(); w.focus(); } else createDocWindow();
    }
  });
  app.on('window-all-closed', () => { if (!isMac) app.quit(); });
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createDocWindow(); });

  app.whenReady().then(() => {
    // first launch with another system language: restart once so the macOS menu items match
    if (syncSystemLanguage() && !process.argv.includes('--qp-relaunched') && !argValue(process.argv, '--screenshot')
        && !process.argv.includes('--screenshot-templates')) {
      app.relaunch({ args: [...process.argv.slice(1), ...pendingOpen, '--qp-relaunched'] });
      app.exit(0);
      return;
    }
    ready = true;
    applyTheme();
    if (isMac && !app.isPackaged) app.dock?.setIcon(appIcon());   // packaged builds use the .icns
    refreshMenu();
    if (isMac) {
      app.setAboutPanelOptions({ applicationName: 'mdQuillPress', applicationVersion: app.getVersion(),
        copyright: '© 2026 Riccardo Gimelli — GNU GPL v3 or later', credits: t('about.text') });
    }
    const files = [...pendingOpen, ...filesFromArgv(process.argv.slice(app.isPackaged ? 1 : 2), process.cwd())];
    if (files.length) openPaths(files); else createDocWindow();
    if (process.argv.includes('--screenshot-templates')) openTemplateManager('corporate');
  });
}

/** Default PDF file name from the template's fileName pattern (front matter `template:` wins). */
function pdfName(markdown, filePath, templateId) {
  const fm = metaText(parseFrontMatter(markdown).meta.template);
  const template = templates.loadTemplate(fm || templateId);
  return exportFileName({ markdown, template, filePath, lang: lang() });
}

function filesFromArgv(argv, cwd) {
  return argv.filter((a, i) => !a.startsWith('-') && !['--screenshot', '--screenshot-templates'].includes(argv[i - 1])).map((a) => path.resolve(cwd, a))
    .filter((p) => MD_EXT.test(p) && fs.existsSync(p) && fs.statSync(p).isFile());
}

function applyTheme() {
  const th = getSettings().theme;
  nativeTheme.themeSource = th === 'light' || th === 'dark' ? th : 'system';
}

export function refreshMenu() {
  Menu.setApplicationMenu(buildMenu({ t, isMac, recent: getSettings().recent, settings: getSettings(),
    templates: templates.listTemplates(lang()), actions }));
}

// ---------------------------------------------------------------- windows
function createDocWindow({ filePath = null, content = '', readOnly = false, title = null } = {}) {
  const focused = BrowserWindow.getFocusedWindow();
  const win = new BrowserWindow({
    width: 1280, height: 860, minWidth: 640, minHeight: 400, show: false,
    title: 'mdQuillPress',
    ...(isMac ? {} : { icon: appIcon() }),
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1e1f22' : '#ffffff',
    ...(focused ? { x: focused.getBounds().x + 28, y: focused.getBounds().y + 28 } : {}),
    titleBarStyle: isMac ? 'hiddenInset' : 'default',
    webPreferences: { preload: path.join(app.getAppPath(), 'dist/preload/preload.js'),
                      sandbox: true, contextIsolation: true, spellcheck: true },
  });
  const state = { win, filePath, content, readOnly, title, dirty: false, lastDisk: content, force: false };
  docs.set(win.webContents.id, state);
  if (filePath) watch(state);

  win.webContents.setWindowOpenHandler(({ url }) => { openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.once('ready-to-show', () => win.show());
  win.on('close', (e) => onClose(e, state));
  const shot = argValue(process.argv, '--screenshot');   // development aid: capture the window and quit
  if (shot) {
    if (process.argv.includes('--with-frontmatter')) win.webContents.once('did-finish-load', () => setTimeout(() => win.webContents.send('menu', 'frontMatter'), 2500));
    win.webContents.once('did-finish-load', () => setTimeout(async () => {
      fs.writeFileSync(shot, (await win.webContents.capturePage()).toPNG());
      state.force = true;
      app.exit(0);
    }, 4000));
  }
  const id = win.webContents.id;
  win.on('closed', () => { unwatch(state); docs.delete(id); });
  if (filePath) { win.setRepresentedFilename(filePath); }
  win.loadFile(path.join(app.getAppPath(), 'dist/renderer/index.html'));
  return win;
}

const stateOf = (e) => docs.get(e.sender.id);
const windowFor = (p) => [...docs.values()].find((d) => d.filePath && samePath(d.filePath, p));
const samePath = (a, b) => (isMac || process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);

function openPaths(paths, fromWin) {
  for (const p of paths) {
    const existing = windowFor(p);
    if (existing) { existing.win.focus(); continue; }
    let content;
    try { content = fs.readFileSync(p, 'utf8'); }
    catch (e) { dialog.showErrorBox(t('dlg.openFailed'), `${p}\n\n${e.message}`); continue; }
    const target = fromWin && docs.get(fromWin.webContents.id);
    if (target && !target.filePath && !target.dirty && !target.readOnly && !target.content) {
      Object.assign(target, { filePath: p, content, lastDisk: content, dirty: false });
      watch(target);
      fromWin.setRepresentedFilename(p);
      fromWin.webContents.send('doc:load', { filePath: p, content });
    } else {
      createDocWindow({ filePath: p, content });
    }
    addRecent(p);
  }
  refreshMenu();
}

async function onClose(e, state) {
  if (!state.dirty || state.force) return;
  e.preventDefault();
  const name = state.filePath ? path.basename(state.filePath) : t('app.untitled');
  const { response } = await dialog.showMessageBox(state.win, {
    type: 'warning', message: t('dlg.unsaved', { name }), detail: t('dlg.unsavedDetail'),
    buttons: [t('dlg.save'), t('dlg.dontSave'), t('dlg.cancel')], defaultId: 0, cancelId: 2,
  });
  if (response === 1) { state.force = true; state.win.close(); }
  else if (response === 0) state.win.webContents.send('doc:save-and-close');
}

// ---------------------------------------------------------------- external changes
function watch(state) {
  unwatch(state);
  const p = state.filePath;
  state.watched = p;
  state.watcher = (cur, prev) => {
    if (cur.mtimeMs === prev.mtimeMs || !cur.mtimeMs) return;
    let content;
    try { content = fs.readFileSync(p, 'utf8'); } catch { return; }
    if (content === state.lastDisk) return;
    state.lastDisk = content;
    onChangedOnDisk(state, content);
  };
  fs.watchFile(p, { interval: 1500 }, state.watcher);
}

function unwatch(state) {
  if (state.watched) fs.unwatchFile(state.watched, state.watcher);
  state.watched = null;
}

async function onChangedOnDisk(state, content) {
  if (state.win.isDestroyed()) return;
  if (!state.dirty) { state.win.webContents.send('doc:load', { filePath: state.filePath, content, keepView: true }); return; }
  const { response } = await dialog.showMessageBox(state.win, {
    type: 'question', message: t('dlg.changedOnDisk', { name: path.basename(state.filePath) }),
    detail: t('dlg.changedDetail'), buttons: [t('dlg.reload'), t('dlg.keep')], defaultId: 1, cancelId: 1,
  });
  if (response === 0) state.win.webContents.send('doc:load', { filePath: state.filePath, content, keepView: true });
}

// ---------------------------------------------------------------- actions (menu + IPC)
function openExternal(url) {
  if (/^(https?|mailto):/i.test(url)) shell.openExternal(url);
}

async function openDialog(win) {
  const r = await dialog.showOpenDialog(win, {
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: t('dlg.markdown'), extensions: ['md', 'markdown', 'mdown', 'mkd', 'txt'] }, { name: t('dlg.allFiles'), extensions: ['*'] }],
  });
  if (!r.canceled) openPaths(r.filePaths, win);
}

function openBundled(rel, title) {
  const p = path.join(app.getAppPath(), rel);
  createDocWindow({ content: fs.readFileSync(p, 'utf8'), readOnly: true, title });
}

function broadcast(channel, payload) {
  for (const w of BrowserWindow.getAllWindows()) w.webContents.send(channel, payload);
}

let templatesWin = null;
function openTemplateManager(selectId) {
  if (templatesWin && !templatesWin.isDestroyed()) {
    templatesWin.focus();
    if (selectId) templatesWin.webContents.send('tpl:select', selectId);
    return;
  }
  templatesWin = new BrowserWindow({
    width: 1180, height: 820, minWidth: 900, minHeight: 600, show: false, title: t('tpl.title'), ...(isMac ? {} : { icon: appIcon() }),
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1e1f22' : '#ffffff',
    webPreferences: { preload: path.join(app.getAppPath(), 'dist/preload/templates-preload.js'), sandbox: true, contextIsolation: true },
  });
  templatesWin.webContents.on('will-navigate', (e) => e.preventDefault());
  templatesWin.once('ready-to-show', () => templatesWin.show());
  const shot = argValue(process.argv, '--screenshot-templates');   // development aid
  if (shot) {
    templatesWin.webContents.once('did-finish-load', () => setTimeout(async () => {
      fs.writeFileSync(shot, (await templatesWin.webContents.capturePage()).toPNG());
      app.exit(0);
    }, 2500));
  }
  templatesWin.loadFile(path.join(app.getAppPath(), 'dist/renderer/templates.html'), { query: selectId ? { select: selectId } : {} });
}

const actions = {
  t,
  newDoc: () => createDocWindow(),
  open: () => openDialog(BrowserWindow.getFocusedWindow()),
  openRecent: (p) => openPaths([p], BrowserWindow.getFocusedWindow()),
  clearRecent: () => { setSettings({ recent: [] }); app.clearRecentDocuments(); refreshMenu(); },
  send: (cmd, arg) => BrowserWindow.getFocusedWindow()?.webContents.send('menu', cmd, arg),
  manageTemplates: () => openTemplateManager(),
  openTemplatesFolder: () => { fs.mkdirSync(templates.userDir(), { recursive: true }); shell.openPath(templates.userDir()); },
  setSetting: (patch) => applySettings(patch),
  licenses: () => openBundled('THIRD_PARTY_NOTICES.md', 'THIRD_PARTY_NOTICES.md'),
  guide: () => openBundled(`samples/${lang() === 'it' ? 'guida' : 'guide'}.md`, null),
  website: () => openExternal(require_pkg().homepage),
  about: () => dialog.showMessageBox(BrowserWindow.getFocusedWindow(), {
    type: 'info', icon: appIcon(), message: `mdQuillPress ${app.getVersion()}`,
    detail: `${t('about.text')}\n\n${t('about.versions', { electron: process.versions.electron, chrome: process.versions.chrome,
      node: process.versions.node, os: `${os.type()} ${os.release()} (${process.arch})` })}\n\n${require_pkg().homepage}`,
    buttons: ['OK', t('menu.website')], defaultId: 0, cancelId: 0,
  }).then(({ response }) => { if (response === 1) openExternal(require_pkg().homepage); }),
};

function require_pkg() {
  return JSON.parse(fs.readFileSync(path.join(app.getAppPath(), 'package.json'), 'utf8'));
}

function applySettings(patch) {
  const s = setSettings(patch);
  if ('theme' in patch) applyTheme();
  if ('language' in patch && templatesWin && !templatesWin.isDestroyed()) templatesWin.webContents.reload();
  if ('language' in patch) syncSystemLanguage();
  broadcast('settings:changed', s);
  refreshMenu();
  return s;
}

// ---------------------------------------------------------------- IPC: document windows
ipcMain.handle('doc:init', (e) => {
  const s = stateOf(e);
  return { filePath: s?.filePath ?? null, content: s?.content ?? '', saved: s?.lastDisk ?? '', readOnly: !!s?.readOnly, title: s?.title ?? null,
           settings: getSettings(), lang: lang(), platform: process.platform, version: app.getVersion(),
           templates: templates.listTemplates(lang()), dark: nativeTheme.shouldUseDarkColors };
});

ipcMain.handle('doc:save', async (e, { content, saveAs }) => {
  const s = stateOf(e);
  if (!s) return null;
  let target = s.filePath;
  if (saveAs || !target || s.readOnly) {
    const r = await dialog.showSaveDialog(s.win, {
      defaultPath: target || path.join(app.getPath('documents'), `${s.title && !s.readOnly ? s.title : t('app.untitled')}.md`),
      filters: [{ name: t('dlg.markdown'), extensions: ['md', 'markdown'] }],
    });
    if (r.canceled || !r.filePath) return null;
    target = r.filePath;
  }
  try {
    fs.writeFileSync(target, content, 'utf8');
  } catch (err) {
    dialog.showErrorBox(t('dlg.saveFailed'), `${target}\n\n${err.message}`);
    return null;
  }
  const renamed = target !== s.filePath;
  Object.assign(s, { filePath: target, lastDisk: content, content, dirty: false, readOnly: false });
  if (renamed) { watch(s); s.win.setRepresentedFilename(target); addRecent(target); refreshMenu(); }
  s.win.setDocumentEdited(false);
  return { filePath: target };
});

ipcMain.on('doc:state', (e, { dirty, content }) => {
  const s = stateOf(e);
  if (!s) return;
  s.dirty = !!dirty;
  if (content !== undefined) s.content = content;
  s.win.setDocumentEdited(!!dirty);
});

/** Moves the document file to `target` (rename, or copy + delete across volumes). */
function moveDocument(s, target) {
  if (target === s.filePath) return { filePath: s.filePath };
  if (fs.existsSync(target) && !samePath(target, s.filePath)) return { error: t('dlg.exists', { name: path.basename(target) }) };
  try {
    try { fs.renameSync(s.filePath, target); }
    catch (err) {
      if (err.code !== 'EXDEV') throw err;
      fs.copyFileSync(s.filePath, target);
      fs.unlinkSync(s.filePath);
    }
  } catch (err) { return { error: err.message }; }
  const old = s.filePath;
  s.filePath = target;
  watch(s);
  s.win.setRepresentedFilename(target);
  setSettings({ recent: getSettings().recent.filter((r) => r !== old) });
  addRecent(target);
  refreshMenu();
  return { filePath: target };
}

ipcMain.handle('doc:rename', (e, name) => {
  const s = stateOf(e);
  if (!s?.filePath) return { needsSave: true };
  name = String(name || '').trim().replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-');
  if (!name || name.startsWith('.')) return { error: t('dlg.badName') };
  if (!MD_EXT.test(name)) name += path.extname(s.filePath) || '.md';
  return moveDocument(s, path.join(path.dirname(s.filePath), name));
});

ipcMain.handle('doc:move', async (e) => {
  const s = stateOf(e);
  if (!s?.filePath) return { needsSave: true };
  const r = await dialog.showSaveDialog(s.win, { title: t('dlg.moveTitle'), buttonLabel: t('dlg.move'), defaultPath: s.filePath,
    filters: [{ name: t('dlg.markdown'), extensions: ['md', 'markdown'] }] });
  if (r.canceled || !r.filePath) return null;
  if (fs.existsSync(r.filePath) && !samePath(r.filePath, s.filePath)) {
    try { fs.unlinkSync(r.filePath); } catch (err) { return { error: err.message }; }   // the dialog asked to replace it
  }
  return moveDocument(s, r.filePath);
});

ipcMain.on('doc:close-now', (e) => { const s = stateOf(e); if (s) { s.force = true; s.win.close(); } });
ipcMain.on('doc:new', () => createDocWindow());
ipcMain.on('doc:open-dialog', (e) => openDialog(BrowserWindow.fromWebContents(e.sender)));
ipcMain.on('doc:open-path', (e, p) => {
  const s = stateOf(e);
  const abs = s?.filePath ? path.resolve(path.dirname(s.filePath), p) : p;
  if (fs.existsSync(abs)) openPaths([abs], BrowserWindow.fromWebContents(e.sender));
});
ipcMain.on('app:open-external', (_e, url) => openExternal(url));
ipcMain.on('app:reveal', (e) => { const s = stateOf(e); if (s?.filePath) shell.showItemInFolder(s.filePath); });
ipcMain.on('app:manage-templates', (_e, id) => openTemplateManager(id));
ipcMain.handle('settings:set', (_e, patch) => applySettings(patch));
ipcMain.handle('templates:list', () => templates.listTemplates(lang()));
ipcMain.handle('templates:load', (_e, id) => templates.loadTemplate(id));

ipcMain.handle('doc:relative-path', (e, abs) => {
  const s = stateOf(e);
  if (!s?.filePath) return abs.split(path.sep).join('/');
  return path.relative(path.dirname(s.filePath), abs).split(path.sep).join('/');
});

ipcMain.handle('doc:pick-image', async (e) => {
  const s = stateOf(e);
  const r = await dialog.showOpenDialog(s.win, {
    properties: ['openFile'], defaultPath: s.filePath ? path.dirname(s.filePath) : undefined,
    filters: [{ name: t('dlg.images'), extensions: ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp'] }],
  });
  if (r.canceled) return null;
  const abs = r.filePaths[0];
  return s.filePath ? path.relative(path.dirname(s.filePath), abs).split(path.sep).join('/') : abs;
});

ipcMain.handle('doc:export', async (e, { content, templateId, preview }) => {
  const s = stateOf(e);
  let outPath;
  if (preview) {
    outPath = path.join(os.tmpdir(), 'mdquillpress', `${Date.now()}-${path.basename(s.filePath || 'preview', path.extname(s.filePath || ''))}.pdf`);
  } else {
    let name;
    try { name = pdfName(content, s.filePath, templateId); } catch { name = t('app.untitled'); }
    const dir = s.filePath ? path.dirname(s.filePath) : s.lastPdf ? path.dirname(s.lastPdf) : app.getPath('documents');
    const r = await dialog.showSaveDialog(s.win, { defaultPath: path.join(dir, `${name}.pdf`), filters: [{ name: t('dlg.pdf'), extensions: ['pdf'] }] });
    if (r.canceled || !r.filePath) return null;
    outPath = r.filePath;
  }
  try {
    await exportPdf({ markdown: content, filePath: s.filePath, templateId, outPath, lang: lang() });
  } catch (err) {
    dialog.showErrorBox(t('dlg.exportFailed'), err.message);
    return { error: err.message };
  }
  if (preview) showPdf(outPath, s.win);
  else {
    s.lastPdf = outPath;
    const after = getSettings().afterExport;
    if (after === 'preview') showPdf(outPath, s.win, false);
    else if (after === 'system') shell.openPath(outPath);
  }
  return { outPath };
});

/** Shows a PDF in the built-in viewer (print, zoom, save). Temporary files are deleted on close. */
function showPdf(file, parent, temporary = true) {
  const b = parent?.getBounds();
  const w = new BrowserWindow({
    width: 900, height: b ? b.height : 1000, x: b ? b.x + Math.max(0, b.width - 900) : undefined, y: b?.y,
    title: path.basename(file), webPreferences: { plugins: true, sandbox: true, contextIsolation: true },
  });
  w.loadFile(file);
  if (temporary) w.on('closed', () => fs.rm(file, { force: true }, () => {}));
}

// ---------------------------------------------------------------- IPC: template manager
ipcMain.handle('tpl:init', () => ({ lang: lang(), settings: getSettings(), templates: templates.listTemplates(lang()), platform: process.platform }));
ipcMain.handle('tpl:read', (_e, id) => templates.readTemplateFiles(id));
ipcMain.handle('tpl:new', (_e, name) => { const id = templates.createTemplate(name); templatesChanged(); return id; });
ipcMain.handle('tpl:duplicate', (_e, id, name) => { const nid = templates.duplicateTemplate(id, name); templatesChanged(); return nid; });
ipcMain.handle('tpl:save', (_e, id, manifest, files) => { templates.saveTemplate(id, manifest, files); templatesChanged(); return true; });
ipcMain.handle('tpl:delete', async (e, id) => {
  const info = templates.readTemplateFiles(id);
  const { response } = await dialog.showMessageBox(BrowserWindow.fromWebContents(e.sender), {
    type: 'warning', message: t('tpl.confirmDelete', { name: info?.manifest.name ?? id }),
    buttons: [t('tpl.delete'), t('dlg.cancel')], defaultId: 1, cancelId: 1,
  });
  if (response !== 0) return false;
  await templates.deleteTemplate(id);
  if (getSettings().defaultTemplate === id) applySettings({ defaultTemplate: 'modern' });
  if (getSettings().exportTemplate === id) applySettings({ exportTemplate: 'modern' });
  templatesChanged();
  return true;
});
ipcMain.handle('tpl:import', async (e) => {
  const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { properties: ['openDirectory'] });
  if (r.canceled) return null;
  try { const id = templates.importTemplate(r.filePaths[0]); templatesChanged(); return id; }
  catch (err) { dialog.showErrorBox(t('tpl.import'), err.message); return null; }
});
ipcMain.handle('tpl:set-asset', async (e, id, name, remove) => {
  let src = null;
  if (!remove) {
    const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
      properties: ['openFile'], filters: [{ name: t('dlg.images'), extensions: ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp'] }],
    });
    if (r.canceled) return false;
    src = r.filePaths[0];
  }
  templates.setTemplateAsset(id, name, src);
  templatesChanged();
  return true;
});
ipcMain.on('tpl:reveal', (_e, id) => { const d = templates.templateDir(id); if (d) shell.openPath(d); });
ipcMain.handle('tpl:set-default', (_e, id, kind) => applySettings(kind === 'export' ? { exportTemplate: id } : { defaultTemplate: id }));
ipcMain.handle('tpl:try', async (e, id) => {
  const sample = path.join(app.getAppPath(), 'samples', lang() === 'it' ? 'guida.md' : 'guide.md');
  const outPath = path.join(os.tmpdir(), 'mdquillpress', `${Date.now()}-${id}.pdf`);
  try {
    await exportPdf({ markdown: fs.readFileSync(sample, 'utf8'), filePath: sample, templateId: id, outPath, lang: lang(), forceTemplate: true });
    showPdf(outPath, BrowserWindow.fromWebContents(e.sender));
    return true;
  } catch (err) {
    dialog.showErrorBox(t('dlg.exportFailed'), err.message);
    return false;
  }
});

function templatesChanged() {
  broadcast('templates:changed', templates.listTemplates(lang()));
  refreshMenu();
}
