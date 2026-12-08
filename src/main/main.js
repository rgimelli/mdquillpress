// mdQuillPress main process: document windows, files, menus, settings, templates and PDF export.
import { app, BaseWindow, BrowserWindow, WebContentsView, clipboard, dialog, ipcMain, Menu, nativeImage, nativeTheme, safeStorage, shell, systemPreferences } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getSettings, setSettings, addRecent, addRecentProject } from './settings.js';
import * as templates from './templates.js';
import * as docTemplates from './doc-templates.js';
import { exportPdf } from './export.js';
import { buildMenu } from './menu.js';
import { makeT, resolveLanguage } from '../shared/i18n.js';
import { exportFileName } from '../shared/layout.js';
import { resolveMeta, templateIdOf } from '../shared/metadata.js';
import * as project from './project.js';
import { createGit, GitError, hostOf, isHttpUrl } from './git.js';
import { createIdentities } from './identities.js';
import { createVersions } from './versions.js';
import { findGit } from './git-binary.js';
import { createSync } from './sync.js';
import { createLibraries } from './libraries.js';
import { projectLog } from './history.js';
import { Host } from './hosts.js';

const MD_EXT = /\.(md|markdown|mdown|mkd|mkdn|mdwn|txt)$/i;
const isMac = process.platform === 'darwin';
const docs = new Map();           // webContents.id -> document state
const pendingOpen = [];           // files received before the app was ready
let ready = false;

app.setName('mdQuillPress');
// development aid, never in a packaged app: settings and single-instance lock of their own, so a
// screenshot run neither reaches a running instance nor touches the real settings
if (!app.isPackaged && process.env.QP_USER_DATA) app.setPath('userData', path.resolve(process.env.QP_USER_DATA));
const appIcon = () => path.join(app.getAppPath(), 'dist/icon.png');

export const lang = () => resolveLanguage(getSettings().language, app.getLocale());
export const t = (k, v) => makeT(lang())(k, v);

const trustedRepo = (root) => (getSettings().trustedRepos || []).includes(root);
// the git to run: the system's, else the one of a "with git" package (resources/git), else none
let gitInfo = null;
const bundledGitDir = app.isPackaged ? path.join(process.resourcesPath, 'git')
  : path.join(app.getAppPath(), 'build', 'git', `${process.platform}-${process.arch}`);   // npm run fetch-git
const gitReady = findGit({ bundledDir: fs.existsSync(bundledGitDir) ? bundledGitDir : null })
  .then((info) => { gitInfo = info; git.setBinary(info); })
  .catch(() => { gitInfo = { gitPath: null }; git.setBinary({ gitPath: null }); });
// identities: names, emails and accesses to servers (main/identities.js); tokens encrypted by the
// system. On Linux without a keyring Electron would fall back to a fixed key: there the tokens stay in memory.
// macOS and Windows always have the Keychain and DPAPI: there nothing is asked of them until a token is
// saved or used. On macOS isEncryptionAvailable() reads the app's key from the Keychain (and makes it the
// first time), which shows the Keychain's prompt: so it is not called just to know.
const identities = createIdentities({
  file: path.join(app.getPath('userData'), 'identities.json'),
  canEncrypt: () => app.isReady() && (isMac || process.platform === 'win32' || (safeStorage.isEncryptionAvailable()
    && !['basic_text', 'unknown'].includes(safeStorage.getSelectedStorageBackend?.()))),
  encrypt: (text) => safeStorage.encryptString(text).toString('base64'),
  decrypt: (b64) => safeStorage.decryptString(Buffer.from(b64, 'base64')),
});
/** The identity a repository works with: the one chosen for it, else the one with its email. */
async function repoIdentityId(repo) {
  const [chosen, own] = await Promise.all([git.configGet(repo, 'mdquill.identity').catch(() => ''), git.identity(repo).catch(() => null)]);
  return identities.resolve(chosen, own);
}
const git = createGit({
  isTrusted: trustedRepo, ready: gitReady.then(() => {}),
  credentials: async ({ url, root, identity }) => {
    const id = identity || (root ? await repoIdentityId(root) : null);
    return id ? identities.credentials(id, hostOf(url)) : null;
  },
});
const trustRepo = (repo) => { if (!trustedRepo(repo)) setSettings({ trustedRepos: [...(getSettings().trustedRepos || []), repo] }); };
const sync = createSync({ git, gitInfo: () => gitInfo, isTrusted: trustedRepo, trust: trustRepo, t });
const versions = createVersions({ git, isTrusted: trustedRepo, lang, archive: archiveApproved });
// shared template libraries (main/libraries.js): git clones in <userData>/libraries, searched between project and global
const libraries = createLibraries({
  git, dir: path.join(app.getPath('userData'), 'libraries'), trust: trustRepo,
  get: () => getSettings().templateLibraries, set: (l) => setSettings({ templateLibraries: l }),
  identity: (id) => identities.get(id),
});
templates.setLibraryRoots(() => libraries.roots());
let publishTimer = null;
/** A template may have changed in a library: send it (shortly, once for a burst of changes). */
function libraryWritten() {
  if (!libraries.list().length) return;
  clearTimeout(publishTimer);
  publishTimer = setTimeout(async () => {
    const r = await libraries.publishAll().catch(() => ({}));
    if (Object.values(r).some((x) => x !== 'sent')) { templatesChanged(); librariesChanged(); }
    else if (Object.keys(r).length) librariesChanged();
  }, 800);
}
function librariesChanged() { if (templatesWin && !templatesWin.isDestroyed()) templatesWin.webContents.send('lib:changed'); }
let lastLibrarySync = 0;
/** Takes what the libraries' servers have (at start, every 30 minutes, when the manager opens). */
async function syncLibraries({ force = false } = {}) {
  if (!libraries.list().length || (!force && Date.now() - lastLibrarySync < 60_000)) return;
  lastLibrarySync = Date.now();
  await libraries.syncAll().catch(() => {});
  templatesChanged();
  librariesChanged();
}

/**
 * Approval of a project document whose project keeps a PDF archive (`archive-pdf: true`): the PDF
 * of the approved version, with the export template, in .mdquill/archive/<id>/<version>.pdf.
 */
async function archiveApproved({ filePath, root, id, version }) {
  if (!project.readProject(root).archivePdf) return null;
  const outPath = path.join(root, project.archiveRel(id, version));
  await exportPdf({ markdown: fs.readFileSync(filePath, 'utf8'), filePath, templateId: getSettings().exportTemplate || getSettings().defaultTemplate,
                    outPath, lang: lang(), layers: metaLayersFor(filePath), working: false });
  return outPath;
}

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
  templates.migrate();
  try {
    if (!input) throw new Error('usage: mdquillpress --export <file.md> [--out file.pdf] [--template id]');
    const src = path.resolve(input);
    const markdown = fs.readFileSync(src, 'utf8');
    const templateId = argValue(args, '--template') || getSettings().exportTemplate || getSettings().defaultTemplate;
    const out = path.resolve(argValue(args, '--out') || path.join(path.dirname(src), `${pdfName(markdown, src, templateId)}.pdf`));
    const working = await versions.working({ filePath: src, projectRoot: project.findProjectRoot(src), content: markdown });
    await exportPdf({ markdown, filePath: src, templateId, outPath: out, lang: lang(),
                      forceTemplate: !!argValue(args, '--template'), layers: metaLayersFor(src), working });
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
    if (files.length) { if (ready) openPaths(files); else pendingOpen.push(...files); }
    else if (ready) {   // still starting: the start window is on its way
      const w = BaseWindow.getAllWindows().find((x) => x !== splash && x !== aboutWin);
      if (w) { if (w.isMinimized()) w.restore(); w.focus(); } else openStartWindow();
    }
  });
  app.on('window-all-closed', () => { if (!isMac) app.quit(); });
  app.on('before-quit', () => { quitting = true; });
  // macOS can send activate before ready (a click on the Dock icon while starting): no window yet then
  app.on('activate', () => { if (ready && !BaseWindow.getAllWindows().length) openStartWindow(); });

  app.whenReady().then(() => {
    templates.migrate();
    // first launch with another system language: restart once so the macOS menu items match
    if (syncSystemLanguage() && !process.argv.includes('--qp-relaunched') && !argValue(process.argv, '--screenshot')
        && !process.argv.includes('--screenshot-templates')) {
      app.relaunch({ args: [...process.argv.slice(1), ...pendingOpen, '--qp-relaunched'] });
      app.exit(0);
      return;
    }
    ready = true;
    applyTheme();
    setTimeout(() => syncLibraries(), 3000);
    setInterval(() => syncLibraries(), 30 * 60_000).unref?.();
    if (!DEV_SHOT) showSplash();
    if (isMac && !app.isPackaged) app.dock?.setIcon(appIcon());   // packaged builds use the .icns
    refreshMenu();
    const files = [...pendingOpen, ...filesFromArgv(process.argv.slice(app.isPackaged ? 1 : 2), process.cwd())];
    if (files.length) openPaths(files);
    else if (argValue(process.argv, '--screenshot')) createDocWindow();
    else if (process.argv.includes('--home')) openHomeWindow();
    else if (!argValue(process.argv, '--screenshot-project') && !argValue(process.argv, '--screenshot-splash')) openStartWindow();
    const shotSplash = argValue(process.argv, '--screenshot-splash');   // development aid (with --about: the About window)
    if (shotSplash) {
      const about = process.argv.includes('--about');
      if (about) showAbout(); else showSplash();
      const w = about ? aboutWin : splash;
      w.webContents.once('did-finish-load', () => setTimeout(async () => {
        fs.writeFileSync(shotSplash, (await w.webContents.capturePage()).toPNG());
        app.exit(0);
      }, 800));
    }
    if (process.argv.includes('--screenshot-templates')) openTemplateManager('corporate');
    const shotProject = argValue(process.argv, '--screenshot-project');
    if (shotProject) openProjectWindow(path.resolve(shotProject));
  });
}

// ---------------------------------------------------------------- splash and start window
const DEV_SHOT = ['--screenshot', '--screenshot-templates', '--screenshot-project', '--screenshot-splash', '--run-js']
  .some((f) => process.argv.includes(f));
const SPLASH_MIN_MS = 2600;   // how long the splash stays visible at least
let splash = null;
let splashShownAt = 0;
let splashCloseAsked = false;
const waitingForSplash = [];

/** The launch picture (like GIMP's): shown while the first window loads, for at least a moment. */
function showSplash() {
  splash = new BrowserWindow({
    width: 720, height: 440, frame: false, transparent: true, resizable: false, minimizable: false, maximizable: false,
    fullscreenable: false, skipTaskbar: true, center: true, show: false, hasShadow: true, title: 'mdQuillPress',
    webPreferences: { sandbox: true, contextIsolation: true },
  });
  splash.loadFile(path.join(app.getAppPath(), 'dist/renderer/splash.html'),
    { query: { version: app.getVersion(), status: t('splash.loading'), tag: t('splash.tag') } });
  splash.once('ready-to-show', () => {
    if (!splash) return;
    splash.show();
    splashShownAt = Date.now();
    if (splashCloseAsked) closeSplash();
  });
  splash.on('closed', () => { splash = null; for (const w of waitingForSplash.splice(0)) if (!w.isDestroyed()) w.show(); });
  setTimeout(() => { if (splash && !splash.isDestroyed()) splash.close(); }, 10000);   // never in the way for long
}

let aboutWin = null;

/**
 * About: the launch picture again, without the loading bar, with the versions and the website.
 * It stays until a click, Esc, or another window is chosen.
 */
function showAbout() {
  if (splash && !splash.isDestroyed()) return;            // the launch picture is already up
  if (aboutWin && !aboutWin.isDestroyed()) { aboutWin.focus(); return; }
  const parent = BaseWindow.getFocusedWindow();
  aboutWin = new BrowserWindow({
    width: 720, height: 440, frame: false, transparent: true, resizable: false, minimizable: false, maximizable: false,
    fullscreenable: false, skipTaskbar: true, center: true, show: false, hasShadow: true, title: t('menu.about'),
    ...(parent && !isMac && parent instanceof BrowserWindow ? { parent } : {}),
    webPreferences: { sandbox: true, contextIsolation: true },
  });
  const pkg = require_pkg();
  aboutWin.loadFile(path.join(app.getAppPath(), 'dist/renderer/splash.html'), { query: {
    about: '1', version: app.getVersion(), tag: t('splash.tag'), status: '© 2026 Riccardo Gimelli',
    site: pkg.homepage, close: t('about.close'),
    versions: t('about.versions', { electron: process.versions.electron, chrome: process.versions.chrome,
      node: process.versions.node, os: `${os.type()} ${os.release()} (${process.arch})` }),
  } });
  // the website link opens in the browser; nothing navigates inside the window
  aboutWin.webContents.setWindowOpenHandler(({ url }) => { openExternal(url); return { action: 'deny' }; });
  aboutWin.webContents.on('will-navigate', (e) => e.preventDefault());
  aboutWin.once('ready-to-show', () => { aboutWin?.show(); aboutWin?.focus(); });
  aboutWin.on('blur', () => { if (aboutWin && !aboutWin.isDestroyed()) aboutWin.close(); });
  aboutWin.on('closed', () => { aboutWin = null; });
}

/** Closes the splash once it has been on screen for SPLASH_MIN_MS (counted from when it appeared). */
function closeSplash() {
  if (!splash || splash.isDestroyed()) return;
  splashCloseAsked = true;
  if (!splashShownAt) return;                     // not visible yet: ready-to-show calls again
  const wait = Math.max(0, SPLASH_MIN_MS - (Date.now() - splashShownAt));
  setTimeout(() => { if (splash && !splash.isDestroyed()) splash.close(); }, wait);
}

/** Shows a window once it is ready; while the splash is up, when the splash goes. */
function reveal(win) {
  if (splash && !splash.isDestroyed()) { waitingForSplash.push(win); closeSplash(); } else win.show();
}

const isProjectDir = (p) => { try { return fs.statSync(path.join(p, project.PROJECT_DIR, 'project.yml')).isFile(); } catch { return false; } };

/** Launching without a file: the last project, or the home page when there is none. */
function openStartWindow() {
  const last = getSettings().recentProjects.find(isProjectDir);
  if (last) openProjectWindow(last); else openHomeWindow();
}

/**
 * Metadata of a document that comes from outside its file (project, folder and document records
 * in .mdquill/), as layers for shared/metadata.js. A file outside any project has none.
 */
function metaLayersFor(filePath) {
  const root = filePath ? project.findProjectRoot(filePath) : null;
  if (!root) return [];
  try { return project.layersFor(root, filePath); } catch { return []; }
}

/** {root, name} of the project that holds the file, or null. */
function projectOf(filePath) {
  const root = filePath ? project.findProjectRoot(filePath) : null;
  return root ? { root, name: project.readProject(root).name } : null;
}

/** What a document window needs to know about its project: sent at load and on every change. */
const projectContext = (filePath) => ({ project: projectOf(filePath), layers: metaLayersFor(filePath) });

// ---------------------------------------------------------------- project folders watched
// One recursive watcher per project's .mdquill/ while a window uses it; a change refreshes the
// metadata layers of the open documents of that project.
const projectWatchers = new Map();     // root -> { watcher, timer }
const projectWindows = new Map();      // root -> BrowserWindow of the project manager

function syncProjectWatchers() {
  const roots = new Set([...docs.values()].map((d) => d.projectRoot).filter(Boolean));
  for (const r of projectWindows.keys()) roots.add(r);
  for (const [root, w] of projectWatchers) {
    if (!roots.has(root)) { try { w.watcher.close(); } catch { /* closed */ } clearTimeout(w.timer); projectWatchers.delete(root); }
  }
  for (const root of roots) {
    if (projectWatchers.has(root)) continue;
    const w = { watcher: null, timer: null };
    try {
      w.watcher = fs.watch(root, { recursive: true }, (_ev, name) => {
        clearTimeout(w.timer);
        w.timer = setTimeout(() => projectChanged(root, String(name || '')), 300);
      });
      w.watcher.on('error', () => {});
    } catch { /* not watchable: refreshed on the next load */ }
    projectWatchers.set(root, w);
  }
}

function projectChanged(root, name) {
  const parts = name.split(/[\\/]/);
  const inMeta = parts[0] === project.PROJECT_DIR;
  if (inMeta && parts[1] === 'templates') templatesChanged(root);   // edited here, or by a synchronization
  if (inMeta) for (const d of docs.values()) if (d.projectRoot === root) sendProjectContext(d);
  projectWindows.get(root)?.webContents.send('project:changed');
}

/** Recomputes the project of a document window and sends it the layers. */
function sendProjectContext(state) {
  const ctx = projectContext(state.filePath);
  const before = state.projectRoot;
  state.projectRoot = ctx.project?.root || null;
  if (!state.win.isDestroyed()) {
    state.win.webContents.send('doc:project', { ...ctx, filePath: state.filePath });
    // into or out of a project (save as, move): its templates come or go
    if (before !== state.projectRoot) state.win.webContents.send('templates:changed', templateList(state.projectRoot));
    // saved into or out of a project: the document goes to that project's window
    if (state.filePath && state.host && hostKey(state) !== state.host.key) placeInHost(state, hostKey(state));
    else refreshHost(state.host);
  }
  syncProjectWatchers();
}


/** Default PDF file name from the template's fileName pattern (metadata `template:` wins). */
function pdfName(markdown, filePath, templateId, force = false) {
  const layers = metaLayersFor(filePath);
  const root = filePath ? project.findProjectRoot(filePath) : null;
  const template = templates.loadTemplate(force ? templateId : templateIdOf(resolveMeta(markdown, layers).meta, templateId), root);
  return exportFileName({ markdown, template, filePath, lang: lang(), layers });
}

function filesFromArgv(argv, cwd) {
  return argv.filter((a, i) => !a.startsWith('-') && !['--screenshot', '--screenshot-templates', '--screenshot-project', '--screenshot-project-out', '--screenshot-project-view', '--run-js', '--screenshot-delay', '--screenshot-splash'].includes(argv[i - 1])).map((a) => path.resolve(cwd, a))
    .filter((p) => MD_EXT.test(p) && fs.existsSync(p) && fs.statSync(p).isFile());
}

function applyTheme() {
  const th = getSettings().theme;
  nativeTheme.themeSource = th === 'light' || th === 'dark' ? th : 'system';
}

/** Project of a window: the project of its document, or the project it shows; null outside projects. */
function windowProjectRoot(win) {
  if (!win || win.isDestroyed()) return null;
  if (win === templatesWin) return templatesRoot;
  const h = hostOfWindow(win);
  if (h) return h.key || null;
  if (!win.webContents) return null;
  const d = docs.get(win.webContents.id);
  if (d) return d.projectRoot || (d.view?.filePath ? project.findProjectRoot(d.view.filePath) : null);
  return [...projectWindows].find(([, w]) => w === win)?.[0] || null;
}
const senderProjectRoot = (e) => { const d = docs.get(e.sender.id); return d ? docRoot(d) : windowProjectRoot(winOf(e.sender)); };
const templateList = (root) => templates.listTemplates(lang(), root);

// The Templates menu lists the templates of the focused window's project: rebuilt when that changes.
let menuRoot = null;
function setMenu() {
  menuRoot = focusedRoot();
  Menu.setApplicationMenu(buildMenu({ t, isMac, recent: getSettings().recent, recentProjects: getSettings().recentProjects, settings: getSettings(),
    templates: templateList(menuRoot), actions }));
}
app.on('browser-window-focus', (_e, win) => { if (windowProjectRoot(win) !== menuRoot) setMenu(); });

export function refreshMenu() {
  setMenu();
  if (homeWin && !homeWin.isDestroyed()) homeWin.webContents.send('project:changed');   // recent lists
}

// ---------------------------------------------------------------- windows
/**
 * A document: a view in the window of its project (hosts.js), or in the window of the documents
 * outside any project. `key` chooses the window instead (a new document from a project's window).
 */
function createDocWindow({ filePath = null, content = '', readOnly = false, title = null, view = null, key } = {}) {
  const wcv = new WebContentsView({ webPreferences: { preload: path.join(app.getAppPath(), 'dist/preload/preload.js'),
                                                      sandbox: true, contextIsolation: true, spellcheck: true } });
  wcv.setBackgroundColor(background());
  const wc = wcv.webContents;
  const id = wc.id;
  const state = { id, wc, wcv, host: null, filePath, content, readOnly, title, view, dirty: false, lastDisk: content, force: false,
                  projectRoot: filePath ? project.findProjectRoot(filePath) : null };
  state.win = docWindow(state);
  docs.set(id, state);
  syncProjectWatchers();
  if (filePath) watch(state);

  wc.setWindowOpenHandler(({ url }) => { openExternal(url); return { action: 'deny' }; });
  wc.on('will-navigate', (e) => e.preventDefault());
  wc.on('destroyed', () => { unwatch(state); docs.delete(id); syncProjectWatchers(); refreshHost(state.host); });
  const shot = argValue(process.argv, '--screenshot');   // development aid: capture the window and quit
  if (shot) {
    if (process.argv.includes('--with-frontmatter')) wc.once('did-finish-load', () => setTimeout(() => wc.send('menu', 'frontMatter'), 2500));
    const script = !app.isPackaged && argValue(process.argv, '--run-js');   // development aid, never in a packaged app
    if (script) wc.once('did-finish-load', () => setTimeout(() => wc.executeJavaScript(fs.readFileSync(script, 'utf8')).catch((err) => console.error(err)), 3200));
    wc.once('did-finish-load', () => setTimeout(async () => {
      await captureHost(state.host, shot);
      state.force = true;
      app.exit(0);
    }, Number(argValue(process.argv, '--screenshot-delay')) || 4000));
  }
  const viewShot = view && !app.isPackaged && argValue(process.argv, '--screenshot-view');   // development aid: a version window
  if (viewShot) {
    const js = argValue(process.argv, '--run-js-view');
    if (js) wc.once('did-finish-load', () => setTimeout(() => wc.executeJavaScript(fs.readFileSync(js, 'utf8')).catch((err) => console.error(err)), 2000));
    wc.once('did-finish-load', () => setTimeout(async () => {
      fs.writeFileSync(viewShot, (await wc.capturePage()).toPNG());
      app.exit(0);
    }, Number(argValue(process.argv, '--screenshot-delay')) || 4000));
  }
  placeInHost(state, key ?? hostKey(state));
  wc.loadFile(path.join(app.getAppPath(), 'dist/renderer/index.html'), { query: { hosted: '1' } });
  return state.win;
}

// ---------------------------------------------------------------- windows: one per project
// A window (hosts.js) holds the open documents of one project; key '' holds those outside any project.
const hosts = new Map();   // key -> Host
const background = () => (nativeTheme.shouldUseDarkColors ? '#1e1f22' : '#ffffff');
const docRoot = (d) => d.projectRoot || (d.view?.filePath ? project.findProjectRoot(d.view.filePath) : null);
const hostKey = (d) => docRoot(d) || '';
const hostOfWindow = (w) => (w ? [...hosts.values()].find((h) => h.win === w) || null : null);
const focusedHost = () => hostOfWindow(BaseWindow.getFocusedWindow());
const projectName = (root) => { try { return project.readProject(root).name; } catch { return path.basename(root); } };

/**
 * What the rest of main.js calls a document's window (`state.win`): closing it closes the document,
 * focusing it shows the document in its window.
 */
function docWindow(state) {
  return {
    get webContents() { return state.wc; },
    isDestroyed: () => state.wc.isDestroyed(),
    close: () => closeDoc(state),
    focus: () => {
      const h = state.host;
      if (!h || h.isDestroyed()) return;
      h.activate(state.id);
      if (h.win.isMinimized()) h.win.restore();
      h.win.focus();
    },
    setRepresentedFilename: () => refreshHost(state.host),
    setDocumentEdited: () => refreshHost(state.host),
    setTitle: () => refreshHost(state.host),
  };
}

/** The window a dialog of the document belongs to. */
const parentOf = (s) => s.host.win;

/** The window around a webContents: the window of a document view or of a shell, or its own BrowserWindow. */
function winOf(wc) {
  const d = docs.get(wc.id);
  if (d) return d.host?.win || null;
  const h = [...hosts.values()].find((x) => x.shell.webContents === wc);
  return h ? h.win : BrowserWindow.fromWebContents(wc);
}

/** The document shown in a window, or the document of an old-style window; null for the others. */
function docOfWindow(w) {
  if (!w) return null;
  const h = hostOfWindow(w);
  if (h) return docs.get(h.active) || null;
  return w.webContents ? docs.get(w.webContents.id) || null : null;
}

/** Where menu commands go: the document shown in the focused window, or the focused BrowserWindow. */
function focusedContents() {
  const h = focusedHost();
  if (h) return docs.get(h.active)?.wc || null;
  return BrowserWindow.getFocusedWindow()?.webContents || null;
}

/** The project of the focused window: its documents' project, or the project window's. */
function focusedRoot() {
  const h = focusedHost();
  if (h) return h.key || null;
  return windowProjectRoot(BrowserWindow.getFocusedWindow());
}

function hostFor(key) {
  const open = hosts.get(key);
  if (open && !open.isDestroyed()) return open;
  const near = BaseWindow.getFocusedWindow();
  const b = near && !near.isDestroyed() ? near.getBounds() : null;
  const h = new Host({
    key, title: key ? projectName(key) : t('shell.noProject'), isMac, icon: appIcon(), background: background(),
    shellHtml: path.join(app.getAppPath(), 'dist/renderer/shell.html'),
    shellPreload: path.join(app.getAppPath(), 'dist/preload/shell-preload.js'),
    position: b ? { x: b.x + 28, y: b.y + 28 } : null,
    onFocus: () => setMenu(),
    onActivate: (x) => { refreshHost(x); setMenu(); },
    onClose: onHostClose,
    onClosed: (x) => {
      if (hosts.get(x.key) === x) hosts.delete(x.key);
      for (const v of x.views.values()) if (!v.webContents.isDestroyed()) v.webContents.close();
      if (!x.shell.webContents.isDestroyed()) x.shell.webContents.close();
      refreshAllHosts();
    },
  });
  hosts.set(key, h);
  refreshAllHosts();
  return h;
}

/** Puts the document in the window of `key` (opened if needed) and shows it there. */
function placeInHost(state, key) {
  const old = state.host;
  if (old && old.key === key && !old.isDestroyed()) return;
  if (old) {
    old.remove(state.id);
    if (!old.isDestroyed()) { if (old.views.size) refreshHost(old); else old.win.close(); }
  }
  const h = hostFor(key);
  state.host = h;
  h.add(state.id, state.wcv);
  h.activate(state.id);
  if (h.win.isVisible()) h.win.focus();
  else if (old) h.win.show();
  else state.wc.once('did-finish-load', () => { if (!h.isDestroyed() && !h.win.isVisible()) reveal(h.win); });
}

/** Closes a document; with changes not saved, asks first. */
function closeDoc(state) {
  if (state.wc.isDestroyed()) return;
  if (state.dirty && !state.force) { askClose(state); return; }
  const h = state.host;
  h?.remove(state.id);
  state.wc.close();
  if (h && !h.isDestroyed()) { if (h.views.size) refreshHost(h); else h.win.close(); }
}

/**
 * Asks what to do with a document's changes before closing it: 'closed', 'saving' (the document
 * saves and closes itself) or 'cancel'.
 */
async function askClose(state) {
  if (state.asking) return 'cancel';      // already asking (a quit that came again)
  state.asking = true;
  state.win.focus();
  const name = state.filePath ? path.basename(state.filePath) : t('app.untitled');
  const { response } = await dialog.showMessageBox(parentOf(state), {
    type: 'warning', message: t('dlg.unsaved', { name }), detail: t('dlg.unsavedDetail'),
    buttons: [t('dlg.save'), t('dlg.dontSave'), t('dlg.cancel')], defaultId: 0, cancelId: 2,
  }).finally(() => { state.asking = false; });
  if (response === 1) { state.force = true; closeDoc(state); return 'closed'; }
  if (response === 0) { state.wc.send('doc:save-and-close'); return 'saving'; }
  return 'cancel';
}

/** Closing a window: one question per document with changes, then the window closes (and the app quits, if it was quitting). */
function onHostClose(host, e) {
  if (host.closing) return;
  const dirty = host.order.map((id) => docs.get(id)).filter((d) => d && d.dirty && !d.force);
  if (!dirty.length) { host.closing = true; return; }
  e.preventDefault();
  closeDocsThenHost(host, dirty);
}

async function closeDocsThenHost(host, dirty) {
  const wasQuitting = quitting;
  for (const d of dirty) {
    if (d.wc.isDestroyed() || !d.dirty) continue;
    const r = await askClose(d);
    if (r === 'cancel') { quitting = false; return; }
    if (r === 'saving') await new Promise((resolve) => d.wc.once('destroyed', resolve));
  }
  if (!host.isDestroyed()) { host.closing = true; host.win.close(); }
  if (wasQuitting) app.quit();
}

/** What a document looks like in the column of its window. */
function docItem(d) {
  const root = d.host?.key || null;
  const rel = root && d.filePath ? path.relative(root, d.filePath) : null;
  const code = rel ? project.recordFor(root, rel.split(path.sep).join('/'))?.doc?.code || '' : '';
  const name = d.view ? viewTitle(d.view) : d.filePath ? path.basename(d.filePath) : d.title || t('app.untitled');
  const dir = !d.filePath ? '' : rel ? path.dirname(rel).split(path.sep).join('/').replace(/^\.$/, '') : tildify(path.dirname(d.filePath));
  return { id: d.id, name, code, dir, path: d.filePath || '', dirty: !!d.dirty, readOnly: !!d.readOnly };
}
const tildify = (p) => { const home = os.homedir(); return p === home || p.startsWith(home + path.sep) ? `~${p.slice(home.length)}` : p; };

/** Sends the shell of a window what it shows; title, edited mark and represented file follow the shown document. */
function refreshHost(host) {
  if (!host || host.isDestroyed()) return;
  const items = host.order.map((id) => docs.get(id)).filter(Boolean).map(docItem);
  const shown = docs.get(host.active);
  const name = host.key ? projectName(host.key) : null;
  const where = name || t('shell.noProject');
  host.win.setTitle(shown ? `${docItem(shown).name} — ${where}` : where);
  if (isMac) {
    host.win.setRepresentedFilename(shown?.filePath || '');
    host.win.setDocumentEdited(!!shown?.dirty);
  }
  const others = [...hosts.values()].filter((h) => h !== host && !h.isDestroyed())
    .map((h) => ({ key: h.key, name: h.key ? projectName(h.key) : null, open: h.views.size }));
  host.send({ project: host.key ? { root: host.key, name } : null, items, active: host.active, others,
              lang: lang(), platform: process.platform, dark: nativeTheme.shouldUseDarkColors });
}
const refreshAllHosts = () => { for (const h of hosts.values()) refreshHost(h); };

/** Pictures of a window (development aid): the shown document at `file`, the shell beside it (-shell.png). */
async function captureHost(host, file) {
  const v = host.views.get(host.active);
  if (v) fs.writeFileSync(file, (await v.webContents.capturePage()).toPNG());
  fs.writeFileSync(file.replace(/\.png$/i, '') + '-shell.png', (await host.shell.webContents.capturePage()).toPNG());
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
    const target = docOfWindow(fromWin);
    // an empty new document takes the file, when the file belongs in its window
    if (target && !target.filePath && !target.dirty && !target.readOnly && !target.content && !target.view
        && target.host?.key === (project.findProjectRoot(p) || '')) {
      Object.assign(target, { filePath: p, content, lastDisk: content, dirty: false });
      watch(target);
      target.wc.send('doc:load', { filePath: p, content });
      sendProjectContext(target);
    } else {
      createDocWindow({ filePath: p, content });
    }
    addRecent(p);
  }
  refreshMenu();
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
  const { response } = await dialog.showMessageBox(parentOf(state), {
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

/** Copies a folder file by file (works from inside the app's asar archive, unlike fs.cpSync). */
function copyTree(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, e.name);
    const to = path.join(dst, e.name);
    if (e.isDirectory()) copyTree(from, to); else fs.writeFileSync(to, fs.readFileSync(from));
  }
}

/** File › Samples › Example Project: a copy in a folder the user chooses, then opened. */
async function copyExampleProject(parent) {
  const name = lang() === 'it' ? 'progetto-esempio' : 'example-project';
  const r = await dialog.showOpenDialog(parent, { title: t('pm.exampleWhere'), buttonLabel: t('pm.exampleCopy'),
    defaultPath: app.getPath('documents'), properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths[0]) return;
  const base = t('pm.exampleName');
  let dst = path.join(r.filePaths[0], base);
  for (let i = 2; fs.existsSync(dst); i++) dst = path.join(r.filePaths[0], `${base} ${i}`);
  try { copyTree(path.join(app.getAppPath(), 'samples', name), dst); }
  catch (err) { dialog.showErrorBox(t('pm.exampleFailed'), err.message); return; }
  addRecentProject(dst);
  refreshMenu();
  openProjectWindow(dst);
  return dst;
}

/** Every page of the app: windows, document views and shells. */
function allContents() {
  return [...BrowserWindow.getAllWindows().filter((w) => w.webContents).map((w) => w.webContents),
    ...[...docs.values()].map((d) => d.wc), ...[...hosts.values()].map((h) => h.shell.webContents)].filter((wc) => !wc.isDestroyed());
}
function broadcast(channel, payload) {
  for (const wc of allContents()) wc.send(channel, payload);
}

let templatesWin = null;
let templatesRoot = null;   // the project whose templates the manager shows with the global ones
/** Opens the template manager on the project of the window that asks for it (`root`). */
function openTemplateManager(selectId, root = focusedRoot()) {
  if (templatesWin && !templatesWin.isDestroyed()) {
    if (root !== templatesRoot) {
      templatesRoot = root;
      templatesWin.webContents.send('tpl:project', projectOf(root));
      templatesWin.webContents.send('templates:changed', templateList(root));
    }
    templatesWin.focus();
    if (selectId) templatesWin.webContents.send('tpl:select', selectId);
    return;
  }
  templatesRoot = root;
  syncLibraries();
  templatesWin = new BrowserWindow({
    width: 1180, height: 820, minWidth: 900, minHeight: 600, show: false, title: t('tpl.title'), ...(isMac ? {} : { icon: appIcon() }),
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1e1f22' : '#ffffff',
    webPreferences: { preload: path.join(app.getAppPath(), 'dist/preload/templates-preload.js'), sandbox: true, contextIsolation: true },
  });
  templatesWin.webContents.on('will-navigate', (e) => e.preventDefault());
  templatesWin.once('ready-to-show', () => reveal(templatesWin));
  const shot = argValue(process.argv, '--screenshot-templates');   // development aid
  if (shot) {
    const js = argValue(process.argv, '--screenshot-templates-js');
    templatesWin.webContents.once('did-finish-load', () => setTimeout(async () => {
      if (js) { await templatesWin.webContents.executeJavaScript(fs.readFileSync(js, 'utf8')).catch((e) => console.error(e)); await new Promise((r) => setTimeout(r, 2500)); }
      fs.writeFileSync(shot, (await templatesWin.webContents.capturePage()).toPNG());
      app.exit(0);
    }, 2500));
  }
  const tab = !app.isPackaged && argValue(process.argv, '--screenshot-templates-tab');   // development aid
  templatesWin.loadFile(path.join(app.getAppPath(), 'dist/renderer/templates.html'),
    { query: { ...(selectId ? { select: selectId } : {}), ...(tab ? { tab } : {}) } });
}

// ---------------------------------------------------------------- project windows
let homeWin = null;   // the project window without a project: recent projects and documents

/** A project manager window: `root` is the project folder, or null for the home page. */
function managerWindow(root) {
  const win = new BrowserWindow({
    width: 1180, height: 820, minWidth: 760, minHeight: 480, show: false,
    title: root ? project.readProject(root).name : 'mdQuillPress',
    ...(isMac ? {} : { icon: appIcon() }),
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1e1f22' : '#ffffff',
    titleBarStyle: isMac ? 'hiddenInset' : 'default',
    webPreferences: { preload: path.join(app.getAppPath(), 'dist/preload/project-preload.js'), sandbox: true, contextIsolation: true },
  });
  win.webContents.setWindowOpenHandler(({ url }) => { openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.once('ready-to-show', () => reveal(win));
  const shot = argValue(process.argv, '--screenshot-project-out');   // development aid
  if (shot) {
    win.webContents.once('did-finish-load', () => setTimeout(async () => {
      fs.writeFileSync(shot, (await win.webContents.capturePage()).toPNG());
      app.exit(0);
    }, Number(argValue(process.argv, '--screenshot-delay')) || 2500));
  }
  const script = !app.isPackaged && argValue(process.argv, '--run-js');   // development aid, never in a packaged app
  if (script) win.webContents.once('did-finish-load', () => setTimeout(() => win.webContents.executeJavaScript(fs.readFileSync(script, 'utf8')).catch((err) => console.error(err)), 1500));
  const startView = argValue(process.argv, '--screenshot-project-view');   // development aid
  win.loadFile(path.join(app.getAppPath(), 'dist/renderer/project.html'), { query: startView ? { view: startView } : {} });
  return win;
}

function openProjectWindow(root) {
  const existing = projectWindows.get(root);
  if (existing && !existing.isDestroyed()) { if (existing.isMinimized()) existing.restore(); existing.focus(); return existing; }
  const win = managerWindow(root);
  projectWindows.set(root, win);
  syncProjectWatchers();
  const stopFetching = periodicFetch(root, win);
  win.on('close', (e) => syncOnClose(e, root, win));
  win.on('closed', () => { stopFetching(); if (projectWindows.get(root) === win) projectWindows.delete(root); syncProjectWatchers(); });
  addRecentProject(root);
  refreshMenu();
  return win;
}

function openHomeWindow() {
  if (homeWin && !homeWin.isDestroyed()) { if (homeWin.isMinimized()) homeWin.restore(); homeWin.focus(); return homeWin; }
  homeWin = managerWindow(null);
  homeWin.on('closed', () => { homeWin = null; });
  return homeWin;
}

/** What the home page shows: recent projects and recent documents. */
function homeListing() {
  const st = (p) => { try { return fs.statSync(p); } catch { return null; } };
  const projects = getSettings().recentProjects.map((p) => {
    const ok = isProjectDir(p);
    let name = path.basename(p);
    if (ok) { try { name = project.readProject(p).name; } catch { /* folder name */ } }
    return { path: p, name, exists: ok, mtime: st(p)?.mtimeMs || 0 };
  });
  const documents = getSettings().recent.slice(0, 16).map((p) => {
    const s = st(p);
    return { path: p, name: path.basename(p), dir: path.dirname(p), exists: !!s?.isFile(), mtime: s?.mtimeMs || 0, project: s ? projectOf(p)?.name || null : null };
  });
  return { projects, documents, version: app.getVersion() };
}

/** Opens the project in `dir`, or offers to make the folder a project. */
async function openProjectAt(dir, parent) {
  const root = project.findProjectRoot(dir);
  if (root) { openProjectWindow(root); return root; }
  if (!fs.existsSync(dir)) {
    setSettings({ recentProjects: getSettings().recentProjects.filter((r) => r !== dir) });
    refreshMenu();
    dialog.showErrorBox(t('pm.missing'), dir);
    return;
  }
  const { response } = await dialog.showMessageBox(parent, {
    type: 'question', message: t('pm.notAProject', { name: path.basename(dir) }), detail: t('pm.notAProjectDetail'),
    buttons: [t('pm.makeProject'), t('dlg.cancel')], defaultId: 0, cancelId: 1,
  });
  if (response === 0) { project.createProject(dir); openProjectWindow(dir); return dir; }
  return null;
}

async function chooseProject({ create }) {
  const parent = BaseWindow.getFocusedWindow();
  const r = await dialog.showOpenDialog(parent, {
    title: t(create ? 'pm.newTitle' : 'pm.openTitle'), buttonLabel: t(create ? 'pm.createProject' : 'pm.open'),
    properties: ['openDirectory', 'createDirectory'],
  });
  if (r.canceled || !r.filePaths[0]) return;
  const dir = r.filePaths[0];
  const outer = project.findProjectRoot(dir);
  if (create && outer && outer !== dir) {
    dialog.showMessageBox(parent, { type: 'info', message: t('pm.insideProject', { name: project.readProject(outer).name }), buttons: ['OK'] });
    openProjectWindow(outer);
    return outer;
  }
  if (create) { project.createProject(dir); openProjectWindow(dir); return dir; }
  return openProjectAt(dir, parent);
}

const projectRootOf = (e) => [...projectWindows].find(([, w]) => !w.isDestroyed() && w.webContents.id === e.sender.id)?.[0] || null;

/** An absolute path inside the project for a relative path from the renderer, or null. */
function projectPath(root, rel) {
  if (rel === '') return root;
  const r = project.safeRel(rel);
  return root && r ? path.join(root, ...r.split('/')) : null;
}

ipcMain.handle('prj:init', (e) => {
  const root = projectRootOf(e);
  return { lang: lang(), platform: process.platform, root, listing: root ? project.projectListing(root) : null,
           home: root ? null : homeListing(), templates: templateList(root), settings: getSettings() };
});
ipcMain.handle('prj:context', (e, target) => {
  const root = projectRootOf(e);
  if (!root || !['project', 'folder'].includes(target?.kind)) return null;
  return project.editContext(root, target);
});
ipcMain.handle('prj:save-project', (e, settings) => {
  const root = projectRootOf(e);
  if (!root) return { error: 'no project' };
  try {
    const { name, description, codePattern, fields, defaults, archivePdf } = settings || {};
    if (codePattern) { try { new RegExp(codePattern); } catch (err) { return { error: err.message, key: 'codePattern' }; } }
    project.saveProject(root, { name: String(name || '').trim() || path.basename(root), description: String(description || ''),
                                codePattern: codePattern || project.DEFAULT_CODE_PATTERN, fields, defaults,
                                ...(archivePdf !== undefined ? { archivePdf: !!archivePdf } : {}) });
    const win = projectWindows.get(root);
    if (win) win.setTitle(project.readProject(root).name);
    for (const d of docs.values()) if (d.projectRoot === root) sendProjectContext(d);
    refreshMenu();
    return { ok: true };
  } catch (err) { return { error: err.message }; }
});
ipcMain.handle('prj:save-folder', (e, rel, defaults) => {
  const root = projectRootOf(e);
  if (!root) return { error: 'no project' };
  try { project.saveFolder(root, rel, defaults); } catch (err) { return { error: err.message }; }
  for (const d of docs.values()) if (d.projectRoot === root) sendProjectContext(d);
  return { ok: true };
});
ipcMain.handle('prj:list', (e) => {
  const root = projectRootOf(e);
  return root ? project.projectListing(root) : null;
});
ipcMain.on('prj:open', (e, rel, line) => {
  const p = projectPath(projectRootOf(e), rel);
  if (!p || !fs.existsSync(p)) return;
  openPaths([p]);
  const s = line > 0 ? windowFor(p) : null;
  if (!s) return;
  if (s.inited) s.win.webContents.send('doc:goto', line); else s.gotoLine = line;   // a new window asks in doc:init
});
ipcMain.handle('prj:search', (e, query) => {
  const root = projectRootOf(e);
  return root ? project.searchProject(root, String(query || '')) : { results: [], total: 0 };
});
// images of the folder view: a small thumbnail as a data URL (the window may not read files), opened with the system's viewer
const thumbCache = new Map();   // path -> {mtime, url}
ipcMain.handle('prj:thumb', async (e, rel) => {
  const p = projectPath(projectRootOf(e), rel);
  if (!p || !project.IMAGE.test(p)) return null;
  let st;
  try { st = fs.statSync(p); } catch { return null; }
  const hit = thumbCache.get(p);
  if (hit && hit.mtime === st.mtimeMs) return hit.url;
  let url = null;
  try {
    if (/\.svg$/i.test(p)) {
      if (st.size <= 2 * 1024 * 1024) url = `data:image/svg+xml;base64,${fs.readFileSync(p).toString('base64')}`;   // an <img> runs no script of it
    } else {
      let img = null;
      if (process.platform !== 'linux') img = await nativeImage.createThumbnailFromPath(p, { width: 360, height: 240 }).catch(() => null);
      if (!img || img.isEmpty()) {
        img = nativeImage.createFromPath(p);
        if (!img.isEmpty()) { const { width, height } = img.getSize(); const k = Math.min(1, 360 / width, 240 / height); img = img.resize({ width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)), quality: 'good' }); }
      }
      if (img && !img.isEmpty()) url = img.toDataURL();
    }
  } catch { url = null; }
  if (thumbCache.size > 500) thumbCache.clear();
  thumbCache.set(p, { mtime: st.mtimeMs, url });
  return url;
});
ipcMain.on('prj:open-image', (e, rel) => {
  const p = projectPath(projectRootOf(e), rel);
  if (p && project.IMAGE.test(p) && fs.existsSync(p)) shell.openPath(p);
});
// the path bars of the editor and the project window copy a path
// a window reloads itself after a change of language. Done here: the windows refuse to navigate
// (will-navigate), and that blocks location.reload() too
ipcMain.on('app:reload', (e) => e.sender.reload());
ipcMain.on('app:copy-text', (_e, text) => { if (typeof text === 'string' && text.length < 32768) clipboard.writeText(text); });
ipcMain.on('prj:reveal', (e, rel) => {
  const p = projectPath(projectRootOf(e), rel);
  if (!p) return;
  if (rel === '' || (fs.existsSync(p) && fs.statSync(p).isDirectory())) shell.openPath(p); else shell.showItemInFolder(p);
});
// ---- files and folders from the project window
const PRJ_ERRORS = { BAD_NAME: 'pm.err.badName', EXISTS: 'pm.err.exists', INTO_ITSELF: 'pm.err.intoItself', DUPLICATE_CODE: 'mf.duplicateCode', BAD_PATH: 'pm.err.badPath' };
function prjError(err) {
  const key = PRJ_ERRORS[err.code];
  return { error: key ? t(key, { path: err.other || '', code: err.codeValue || '' }) : err.message, kind: err.code || null };
}

ipcMain.handle('prj:next-code', (e, folder) => {
  const root = projectRootOf(e);
  try { return root ? project.nextCode(root, folder) : ''; } catch { return ''; }
});
ipcMain.handle('prj:new-doc', (e, folder, values) => {
  const root = projectRootOf(e);
  if (!root) return { error: 'no project' };
  try {
    const rel = project.createDocument(root, folder, values || {});
    openPaths([projectPath(root, rel)]);
    return { rel };
  } catch (err) { return prjError(Object.assign(err, { codeValue: values?.code })); }
});
ipcMain.handle('prj:new-folder', (e, parent, name) => {
  const root = projectRootOf(e);
  if (!root) return { error: 'no project' };
  try { return { rel: project.createFolder(root, parent, name) }; } catch (err) { return prjError(err); }
});
/** Rename ({name}) or move ({folder}) a file or folder; open document windows follow it. */
ipcMain.handle('prj:move', (e, rel, change) => {
  const root = projectRootOf(e);
  if (!root) return { error: 'no project' };
  let to;
  try { to = project.targetOf(root, rel, change || {}); } catch (err) { return prjError(err); }
  const from = projectPath(root, rel);
  const target = projectPath(root, to);
  const open = windowFor(from);
  if (open) {                                    // the document window moves its own file
    const r = moveDocument(open, target);
    return r.error ? r : { rel: to };
  }
  const inside = [...docs.values()].filter((d) => d.filePath && d.filePath.startsWith(from + path.sep));
  try { project.moveEntry(root, rel, to); } catch (err) { return { error: err.message }; }
  for (const d of inside) {
    const old = d.filePath;
    d.filePath = target + old.slice(from.length);
    watch(d);
    d.win.setRepresentedFilename(d.filePath);
    sendProjectContext(d);
    setSettings({ recent: getSettings().recent.map((r) => (r === old ? d.filePath : r)) });
  }
  if (inside.length) refreshMenu();
  return { rel: to };
});
ipcMain.handle('prj:item-menu', (e, item) => new Promise((resolve) => {
  const win = winOf(e.sender);
  const pick = (id) => () => resolve(id);
  const isFolder = item?.kind === 'folder';
  if (item?.kind === 'image') {
    Menu.buildFromTemplate([{ label: t('pm.openImage'), click: pick('open') }, { type: 'separator' }, { label: t('pm.reveal'), click: pick('reveal') }])
      .popup({ window: win, callback: () => setTimeout(() => resolve(null), 50) });
    return;
  }
  const tpl = [
    { label: t('pm.openItem'), click: pick('open') },
    { type: 'separator' },
    { label: t('pm.renameItem'), click: pick('rename') },
    { label: t('pm.moveItem'), click: pick('move') },
    ...(isFolder ? [] : [{ label: t('menu.saveAsTemplate'), click: pick('saveAsTemplate') }]),
    ...(isFolder ? [{ label: t('pm.folderMeta'), click: pick('meta') }] : []),
    { type: 'separator' },
    { label: t('pm.reveal'), click: pick('reveal') },
  ];
  Menu.buildFromTemplate(tpl).popup({ window: win, callback: () => setTimeout(() => resolve(null), 50) });
}));
ipcMain.handle('doc:meta-context', (e) => {
  const s = stateOf(e);
  if (!s?.projectRoot || !s.filePath) return null;
  return project.editContext(s.projectRoot, { kind: 'doc', rel: path.relative(s.projectRoot, s.filePath) });
});

/** Saves the document's metadata; a code used by another document is refused. */
ipcMain.handle('doc:meta-save', (e, values) => {
  const s = stateOf(e);
  if (!s?.projectRoot || !s.filePath) return { error: 'not in a project' };
  const rel = path.relative(s.projectRoot, s.filePath);
  const { doc = {}, ...meta } = values || {};
  try {
    project.saveDocMeta(s.projectRoot, rel, { doc, meta });
  } catch (err) {
    if (err.code === 'DUPLICATE_CODE') return { error: t('mf.duplicateCode', { code: doc.code, path: err.other }), key: 'doc.code' };
    return { error: err.message };
  }
  sendProjectContext(s);
  const code = doc.code || '';
  const pattern = project.readProject(s.projectRoot).codePattern;
  return { ok: true, newName: code && project.codeMismatch(rel, code) ? project.nameWithCode(rel, code, pattern) : null };
});

ipcMain.on('doc:show-project', (e) => { const s = stateOf(e); if (s?.projectRoot) openProjectWindow(s.projectRoot); else openHomeWindow(); });

// ---- application commands from the project and home windows (rail, home page buttons)
ipcMain.handle('prj:home', (e) => (projectRootOf(e) ? null : homeListing()));
ipcMain.handle('prj:app', async (e, action, arg) => {
  const from = winOf(e.sender);
  const fromHome = from && from === homeWin;
  let opened = null;
  switch (action) {
    case 'newProject': opened = await chooseProject({ create: true }); break;
    case 'openProject':
      if (arg && getSettings().recentProjects.includes(arg)) opened = await openProjectAt(arg, from);
      else if (!arg) opened = await chooseProject({ create: false });
      break;
    case 'exampleProject': opened = await copyExampleProject(from); break;
    case 'forgetProject':
      setSettings({ recentProjects: getSettings().recentProjects.filter((r) => r !== arg) }); refreshMenu(); break;
    case 'newDoc': createDocWindow({ key: projectRootOf(e) || '' }); break;
    case 'openDoc': await openDialog(from); break;
    case 'openRecent': if (getSettings().recent.includes(arg) && fs.existsSync(arg)) openPaths([arg]); break;
    case 'forgetDoc': setSettings({ recent: getSettings().recent.filter((r) => r !== arg) }); refreshMenu(); break;
    case 'home': openHomeWindow(); break;
    case 'templates': openTemplateManager(null, projectRootOf(e)); break;
    case 'guide': actions.guide(); break;
    case 'about': actions.about(); break;
    default: break;
  }
  if (opened && fromHome && homeWin && !homeWin.isDestroyed()) homeWin.close();
  return opened;
});
ipcMain.handle('settings:get', () => getSettings());

const actions = {
  t,
  newProject: () => chooseProject({ create: true }),
  home: () => openHomeWindow(),
  openProject: (root) => (root ? openProjectAt(root, BaseWindow.getFocusedWindow()) : chooseProject({ create: false })),
  clearRecentProjects: () => { setSettings({ recentProjects: [] }); refreshMenu(); },
  newDoc: () => createDocWindow({ key: focusedRoot() || '' }),
  closeDoc: () => {
    const h = focusedHost();
    if (h) { const d = docs.get(h.active); if (d) d.win.close(); else h.win.close(); }
    else BaseWindow.getFocusedWindow()?.close();
  },
  closeWindow: () => BaseWindow.getFocusedWindow()?.close(),
  showDoc: (n) => { const h = focusedHost(); const id = h?.order[n - 1]; if (id !== undefined) h.activate(id); },
  previousDoc: () => { const h = focusedHost(); const id = h?.previous(); if (id != null) h.activate(id); },
  newFromTemplate: () => {
    const w = BrowserWindow.getFocusedWindow();
    const wc = focusedContents();
    if (focusedHost() && wc) wc.send('menu', 'newFromTemplate');
    else if (w && w !== templatesWin && ([...projectWindows.values()].includes(w) || w === homeWin)) w.webContents.send('menu', 'newFromTemplate');
    else if (homeWin && !homeWin.isDestroyed()) { openHomeWindow(); homeWin.webContents.send('menu', 'newFromTemplate'); }
    else {
      const h = openHomeWindow();
      h.webContents.once('did-finish-load', () => setTimeout(() => { if (!h.isDestroyed()) h.webContents.send('menu', 'newFromTemplate'); }, 800));
    }
  },
  saveAsTemplate: () => focusedContents()?.send('menu', 'saveAsTemplate'),
  open: () => openDialog(BaseWindow.getFocusedWindow()),
  openRecent: (p) => openPaths([p], BaseWindow.getFocusedWindow()),
  clearRecent: () => { setSettings({ recent: [] }); app.clearRecentDocuments(); refreshMenu(); },
  send: (cmd, arg) => focusedContents()?.send('menu', cmd, arg),
  manageTemplates: () => openTemplateManager(),
  openTemplatesFolder: () => { fs.mkdirSync(templates.userDir(), { recursive: true }); shell.openPath(templates.userDir()); },
  setSetting: (patch) => applySettings(patch),
  licenses: () => openBundled('THIRD_PARTY_NOTICES.md', 'THIRD_PARTY_NOTICES.md'),
  guide: () => openBundled(`samples/${lang() === 'it' ? 'guida' : 'guide'}.md`, null),
  exampleProject: () => copyExampleProject(BaseWindow.getFocusedWindow()),
  cloneProject: () => {          // the dialog is the home page's: open it there
    const fresh = !(homeWin && !homeWin.isDestroyed());
    const w = openHomeWindow();
    const ask = () => w.webContents.send('menu', 'cloneProject');
    if (fresh || w.webContents.isLoading()) w.webContents.once('did-finish-load', () => setTimeout(ask, 300)); else ask();
  },
  website: () => openExternal(require_pkg().homepage),
  about: () => showAbout(),
};

function require_pkg() {
  return JSON.parse(fs.readFileSync(path.join(app.getAppPath(), 'package.json'), 'utf8'));
}

function applySettings(patch) {
  const s = setSettings(patch);
  if ('theme' in patch) applyTheme();
  // the template manager and About have no settings listener: reloaded here. Editor and project windows reload themselves (app:reload)
  if ('language' in patch) for (const w of [templatesWin, aboutWin]) if (w && !w.isDestroyed()) w.webContents.reload();
  if ('language' in patch) syncSystemLanguage();
  broadcast('settings:changed', s);
  if ('theme' in patch || 'language' in patch) refreshAllHosts();
  refreshMenu();
  return s;
}

// ---------------------------------------------------------------- IPC: document windows
ipcMain.handle('doc:init', (e) => {
  const s = stateOf(e);
  const gotoLine = s?.gotoLine || 0;
  if (s) { s.inited = true; delete s.gotoLine; }
  return { gotoLine, filePath: s?.filePath ?? null, content: s?.content ?? '', saved: s?.lastDisk ?? '', readOnly: !!s?.readOnly, title: s?.title ?? null,
           settings: getSettings(), lang: lang(), platform: process.platform, version: app.getVersion(),
           templates: templateList(s ? windowProjectRoot(s.win) : null), dark: nativeTheme.shouldUseDarkColors, ...projectContext(s?.filePath),
           ...(s?.view ? { view: viewPayload(s.view), project: projectOf(s.view.filePath), layers: s.view.layers } : {}) };
});

ipcMain.handle('doc:save', async (e, { content, saveAs }) => {
  const s = stateOf(e);
  if (!s) return null;
  let target = s.filePath;
  if (saveAs || !target || s.readOnly) {
    const r = await dialog.showSaveDialog(parentOf(s), {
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
  const before = renamed ? null : s.lastDisk;
  Object.assign(s, { filePath: target, lastDisk: content, content, dirty: false, readOnly: false });
  if (renamed) { watch(s); s.win.setRepresentedFilename(target); addRecent(target); refreshMenu(); sendProjectContext(s); }
  if (s.projectRoot) {
    try { project.touchDoc(s.projectRoot, path.relative(s.projectRoot, target), Buffer.from(content, 'utf8')); } catch { /* metadata stay as they are */ }
  }
  s.win.setDocumentEdited(false);
  versionsAfterSave(s, before);
  return { filePath: target };
});

// ---------------------------------------------------------------- IPC: versions and states
// The document is the window's own; see main/versions.js for the rules and where data live.

const verCtx = (s) => ({ filePath: s.filePath || null, projectRoot: s.projectRoot || null, content: s.content, dirty: !!s.dirty });
const verError = (err) => ({ error: err.message, code: err.code || 'ERROR', field: err.key || null });

/** A file rewritten by the versions code (front matter of a lone document, a restore): the window reloads it. */
function verReload(s, content) {
  if (content === undefined || content === null || s.win.isDestroyed()) return;
  Object.assign(s, { lastDisk: content, content, dirty: false });
  setTimeout(() => { if (!s.win.isDestroyed()) s.win.webContents.send('doc:load', { filePath: s.filePath, content, keepView: true }); }, 0);
}

async function verNotify(s, metaChanged = false) {
  if (s.win.isDestroyed()) return;
  try {
    const state = await versions.state(verCtx(s));
    if (state.content !== undefined) { verReload(s, state.content); delete state.content; }
    if (metaChanged && s.projectRoot) sendProjectContext(s);
    s.win.webContents.send('ver:changed', state);
  } catch { /* the toolbar keeps what it shows */ }
}

/** After a save: an approved document that changed goes back to draft; the toolbar is told. */
async function versionsAfterSave(s, before = null) {
  let changed = false;
  try {
    const r = await versions.afterSave(verCtx(s), before);
    changed = r.changed;
    verReload(s, r.content);
  } catch { /* nothing to change */ }
  verNotify(s, changed);
}

const verOp = (fn) => async (e, arg) => {
  const s = stateOf(e);
  if (!s) return { error: 'no document', code: 'ERROR', field: null };
  try {
    const r = await fn(s, arg);
    if (r?.content !== undefined) verReload(s, r.content);
    if (r?.warning) dialog.showMessageBox(parentOf(s), { type: 'warning', message: r.warning });
    if (r?.state) {
      if (s.projectRoot) sendProjectContext(s);
      s.win.webContents.send('ver:changed', r.state);
    }
    return r;
  } catch (err) { return verError(err); }
};

ipcMain.handle('ver:state', verOp(async (s) => {
  const state = await versions.state(verCtx(s));
  if (state.content !== undefined) { verReload(s, state.content); delete state.content; }
  return state;
}));
ipcMain.handle('ver:save', verOp((s, o) => versions.save(verCtx(s), { note: o?.note || '', owner: o?.owner, approver: o?.approver })));
ipcMain.handle('ver:transition', verOp((s, o) => versions.transition(verCtx(s), o || {})));
ipcMain.handle('ver:diff', verOp((s, version) => versions.diff(verCtx(s), version)));

/** Asks the user to trust the git repository of the document (git then runs there: commits, tags). */
ipcMain.handle('ver:trust', verOp(async (s) => {
  if (!s.projectRoot) return { trusted: false };
  const repo = await git.repoRoot(s.projectRoot);
  if (!repo) return { trusted: false };
  if (trustedRepo(repo)) return { trusted: true };
  const { response } = await dialog.showMessageBox(parentOf(s), {
    type: 'question', message: t('verm.trust', { name: path.basename(repo) }), detail: `${repo}\n\n${t('verm.trustDetail')}`,
    buttons: [t('verm.trustYes'), t('dlg.cancel')], defaultId: 1, cancelId: 1,
  });
  if (response !== 0) return { trusted: false };
  trustRepo(repo);
  return { trusted: true, state: await versions.state(verCtx(s)) };
}));

// ---- a version shown read only, printed or restored (page History and sharing, editor)

/**
 * The document's layers with its cartiglio as it was at `at` (versions.version()): number, date,
 * status, approver and history then. A version that is not the current one gets a watermark.
 */
function layersAt(filePath, at) {
  return metaLayersFor(filePath).map((l) => {
    if (l.source !== 'document') return l;
    const v = { ...l.values, version: at.version, cartiglio: { ...(l.values.cartiglio || {}), version: at.version, date: at.date, history: at.history } };
    v.doc = { ...(v.doc || {}), status: at.status };
    if (at.approver) v.doc.approver = at.approver; else delete v.doc.approver;
    if (at.version !== at.current) v.watermark = t('view.watermark', { version: at.version });
    return { ...l, values: v };
  });
}

/**
 * What a read-only window shows: the version `version` of the document `rel`, or the file as a
 * work commit `commit` left it ({date, author} come with it, from the history).
 */
async function loadView(root, rel, { version = null, commit = null, date = '', author = '', compare = false } = {}) {
  const filePath = projectPath(root, rel);
  if (!filePath) throw new Error(t('view.notFound'));
  const v = { root, rel, filePath, kind: version ? 'version' : 'commit', version: version ? String(version) : null, commit, compare: !!compare };
  if (version) {
    const at = await versions.version({ filePath, projectRoot: root }, version);
    const repo = await git.repoRoot(root).catch(() => null);
    const shared = !!(repo && trustedRepo(repo) && await git.remoteUrl(repo).catch(() => null));
    return { ...v, content: at.content, layers: layersAt(filePath, at), at, info: {
      status: at.status, date: at.date, approver: at.approvedBy, note: at.note, current: at.current, versions: at.versions, list: at.list,
      archived: at.archived, shared } };
  }
  const repo = await git.repoRoot(root);
  if (!repo || !trustedRepo(repo)) throw new Error(t('view.needGit'));
  const content = (await git.show(repo, String(commit), path.relative(repo, filePath))).toString('utf8');
  return { ...v, content, layers: metaLayersFor(filePath), info: { date, author } };
}

const viewTitle = (v) => `${path.basename(v.filePath)} — ${v.version ? t('view.titleVersion', { version: v.version }) : t('view.titleWork', { date: v.info.date })}`;
const viewPayload = (v) => ({ kind: v.kind, rel: v.rel, name: project.recordFor(v.root, v.rel)?.doc?.code || path.basename(v.filePath), basePath: v.filePath, version: v.version,
                              commit: v.commit, ...v.info, archived: !!v.info.archived, compare: v.compare, title: viewTitle(v) });

/** Opens (or reuses, for the same document) a read-only window on a version or a work commit. */
async function openView(root, rel, opts) {
  const v = await loadView(root, rel, opts);
  const open = [...docs.values()].find((d) => d.view && d.view.root === root && d.view.rel === rel && !d.win.isDestroyed());
  if (open) { showView(open, v); open.win.focus(); return { ok: true }; }
  createDocWindow({ content: v.content, readOnly: true, title: viewTitle(v), view: v });
  return { ok: true };
}

function showView(s, v) {
  Object.assign(s, { view: v, content: v.content, lastDisk: v.content, title: viewTitle(v) });
  s.win.setTitle(viewTitle(v));
  s.win.webContents.send('view:load', { ...viewPayload(v), content: v.content, layers: v.layers });
}

/** Prints a version: the PDF archived on its approval when there is one, else made from its text. */
async function printVersion(root, rel, opts, parent) {
  const v = await loadView(root, rel, opts);
  if (v.info.archived) { showPdf(v.info.archived, parent, false); return { ok: true }; }
  const outPath = path.join(os.tmpdir(), 'mdquillpress', `${Date.now()}-${path.basename(v.filePath, path.extname(v.filePath))}${v.version ? `-v${v.version}` : ''}.pdf`);
  await exportPdf({ markdown: v.content, filePath: v.filePath, templateId: getSettings().exportTemplate || getSettings().defaultTemplate, outPath, lang: lang(), layers: v.layers, working: v.kind === 'commit' });
  showPdf(outPath, parent);
  return { ok: true };
}

/**
 * Restores a version of a project document for good (main/versions.js): refused while a window
 * has unsaved changes of it; an open window reloads it.
 */
async function restoreVersion(root, rel, version) {
  const filePath = projectPath(root, rel);
  const open = filePath && windowFor(filePath);
  const r = await versions.restore({ filePath, projectRoot: root, content: open?.content, dirty: !!open?.dirty }, version);
  if (open) {
    verReload(open, r.content);
    sendProjectContext(open);
    open.win.webContents.send('ver:changed', r.state);
  }
  for (const d of docs.values()) {               // read-only windows of this document: back to the current text
    if (d.view && d.view.root === root && d.view.rel === rel && !d.win.isDestroyed()) d.win.close();
  }
  projectWindows.get(root)?.webContents.send('project:changed');
  return { ok: true, version: r.version, annulled: r.annulled, warning: r.warning || null };
}

const viewOp = (fn) => async (e, arg) => {
  const s = stateOf(e);
  if (!s?.view) return { error: 'not a version window' };
  try { return await fn(s, arg); } catch (err) { return { error: err.message, code: err.code || 'ERROR' }; }
};
ipcMain.handle('view:step', viewOp(async (s, version) => { showView(s, await loadView(s.view.root, s.view.rel, { version })); return { ok: true }; }));
ipcMain.handle('view:diff', viewOp(async (s) => ({ old: s.view.content, cur: fs.readFileSync(s.view.filePath, 'utf8'), version: s.view.version })));
ipcMain.handle('view:print', viewOp(async (s) => {
  if (!s.view.info.archived) return { archived: false };
  showPdf(s.view.info.archived, parentOf(s), false);
  return { archived: true };
}));
ipcMain.handle('view:restore', viewOp(async (s) => {
  const { filePath } = s.view;
  const r = await restoreVersion(s.view.root, s.view.rel, s.view.version);    // closes this window
  openPaths([filePath]);
  if (r.warning) dialog.showMessageBox({ type: 'warning', message: r.warning });
  return r;
}));
ipcMain.handle('view:open-current', viewOp(async (s) => { openPaths([s.view.filePath]); s.win.close(); return { ok: true }; }));
/** From the editor's history: a version of the window's own document, read only. */
ipcMain.handle('ver:view', verOp(async (s, version) => {
  if (!s.projectRoot || !s.filePath) return { error: t('view.needGit') };
  return openView(s.projectRoot, path.relative(s.projectRoot, s.filePath).split(path.sep).join('/'), { version });
}));


// ---- history and sharing of a project (main/sync.js)
const projectDocsChanged = (root) => { for (const d of docs.values()) if (d.projectRoot === root) sendProjectContext(d); };
let quitting = false;
const SYNC_CLOSE_MS = 15_000;
const FETCH_EVERY_MS = 5 * 60_000;

/** A failed operation as the panel shows it: a readable message, the code, git's own words. */
function syncError(err) {
  const detail = String(err.stderr || err.message || '').trim();
  const known = ['NO_GIT', 'NO_REPO', 'UNTRUSTED', 'NO_REMOTE', 'NO_BRANCH', 'BUSY', 'MERGING', 'UNRESOLVED', 'UNRELATED', 'EXISTS',
    'BAD_URL', 'REJECTED', 'TIMEOUT', 'NEEDS_IDENTITY', 'AUTH', 'FORBIDDEN', 'MISSING', 'HOST', 'NETWORK', 'HOST_KEY', 'SSH_AUTH', 'NOT_PROJECT', 'EMPTY_REPO'];
  let key = known.includes(err.code) ? err.code : null;
  if (!key) {
    if (/could not resolve host|unable to access|network is unreachable|connection (refused|timed out)|could not read from remote/i.test(detail)) key = 'NETWORK';
    else if (/does not appear to be a git repository|repository .* not found|not found|no such file or directory/i.test(detail)) key = 'NOT_FOUND';
    else if (/permission denied|authentication failed|could not read username|terminal prompts disabled|403|401/i.test(detail)) key = 'AUTH';
    else key = 'FAILED';
  }
  const host = err.host || null;
  // AUTH over HTTP(S): the window asks for the access (user and token) and tries again
  const login = key === 'AUTH' && err.url && isHttpUrl(err.url);
  return { error: t(login ? 'sync.err.LOGIN' : `sync.err.${key}`, { msg: detail.split('\n')[0], host: host || '' }), code: err.code || key, detail,
           host, url: err.url || null, login };
}

/** After something came from the shared repository: documents, toolbars and the project window learn of it. */
function afterSync(root) {
  for (const d of docs.values()) if (d.projectRoot === root) { sendProjectContext(d); verNotify(d, true); }
  const w = projectWindows.get(root);
  if (w && !w.isDestroyed()) { w.webContents.send('project:changed'); w.webContents.send('sync:changed'); }
}

/** The periodic check (S4) while the project window is open; returns what stops it. */
function periodicFetch(root, win) {
  const tick = async () => {
    if (getSettings().syncAutoFetch === false || win.isDestroyed()) return;
    if (await sync.fetchQuietly(root) && !win.isDestroyed()) win.webContents.send('sync:changed');
  };
  const first = setTimeout(tick, 10_000);
  const every = setInterval(tick, FETCH_EVERY_MS);
  return () => { clearTimeout(first); clearInterval(every); };
}

/**
 * Closing a project window with a shared repository synchronizes first (S14), without asking and
 * at most SYNC_CLOSE_MS: the window disappears at once, a conflict is given up and noted.
 */
function syncOnClose(e, root, win) {
  if (win.qpSynced) return;
  e.preventDefault();
  win.qpSynced = true;
  win.hide();
  const wasQuitting = quitting;
  Promise.race([sync.closeSync(root), new Promise((r) => setTimeout(() => r({ timeout: true }), SYNC_CLOSE_MS))])
    .catch(() => {})
    .finally(() => {
      if (!win.isDestroyed()) win.destroy();
      if (wasQuitting || quitting) app.quit();
    });
}

/** Documents of the project with changes not saved yet: the synchronization takes what is on disk. */
async function confirmUnsaved(root, win) {
  const dirty = [...docs.values()].filter((d) => d.projectRoot === root && d.dirty && d.filePath);
  if (!dirty.length) return true;
  const { response } = await dialog.showMessageBox(win, {
    type: 'warning', message: t('sync.unsaved', { n: dirty.length }), detail: dirty.map((d) => path.basename(d.filePath)).join('\n'),
    buttons: [t('sync.syncNow'), t('dlg.cancel')], defaultId: 0, cancelId: 1,
  });
  return response === 0;
}

const syncOp = (fn) => async (e, ...args) => {
  const root = projectRootOf(e);
  if (!root) return { error: 'no project' };
  try {
    const r = await fn(root, winOf(e.sender), ...args);
    return r;
  } catch (err) { return syncError(err); }
};

ipcMain.handle('prj:sync-state', async (e) => {
  const root = projectRootOf(e);
  if (!root) return null;
  try {
    const st = await sync.state(root);
    if (st.repo?.trusted) st.identityId = await repoIdentityId(st.repo.root);
    return st;
  } catch (err) { return syncError(err); }
});
/** The project works with another identity: its name and email sign the commits from now on. */
ipcMain.handle('prj:sync-set-identity', syncOp(async (root, win, id) => {
  const x = id ? identities.get(id) : null;
  if (id && !x) return { error: t('id.err.NO_IDENTITY') };
  const state = await sync.setIdentity(root, x);
  state.identityId = x?.id || null;
  return { state };
}));
ipcMain.handle('prj:sync-identity', async () => {
  try { return await sync.identityFor(); } catch (err) { return syncError(err); }
});
ipcMain.handle('prj:sync-enable', async (e, identity) => {
  const root = projectRootOf(e);
  if (!root) return { error: 'no project' };
  try {
    // an identity of the app ({id}), or a new one ({name, email}) that becomes one
    let id = identity?.id ? identities.get(identity.id) : null;
    if (!id && identity?.name) id = identities.add(identity);
    const state = await sync.enable(root, id);
    if (id) identitiesChanged();
    projectDocsChanged(root);
    return { state };
  } catch (err) { return syncError(err); }
});
/** Asks the user to trust the repository of the project (one the app did not create). */
ipcMain.handle('prj:sync-trust', async (e) => {
  const root = projectRootOf(e);
  const repo = root && await git.repoRoot(root);
  if (!repo) return { trusted: false };
  if (!trustedRepo(repo)) {
    const { response } = await dialog.showMessageBox(winOf(e.sender), {
      type: 'question', message: t('verm.trust', { name: path.basename(repo) }), detail: `${repo}\n\n${t('verm.trustDetail')}`,
      buttons: [t('verm.trustYes'), t('dlg.cancel')], defaultId: 1, cancelId: 1,
    });
    if (response !== 0) return { trusted: false };
    trustRepo(repo);
    projectDocsChanged(root);
  }
  return { trusted: true };
});

/** Chooses a folder: where a shared repository goes, or one to link to. */
ipcMain.handle('prj:sync-pick-folder', async (e, purpose) => {
  const r = await dialog.showOpenDialog(winOf(e.sender), {
    title: t(purpose === 'create' ? 'sync.pickCreate' : purpose === 'clone' ? 'sync.pickCloneTo' : 'sync.pickLink'),
    buttonLabel: t(purpose === 'create' ? 'sync.pickCreateBtn' : 'sync.pickBtn'),
    properties: ['openDirectory', 'createDirectory', 'treatPackageAsDirectory'],
  });
  return r.canceled ? null : r.filePaths[0] || null;
});
ipcMain.handle('prj:sync-create-shared', syncOp(async (root, win, folder) => {
  if (!folder) return null;
  const r = await sync.createShared(root, folder);
  afterSync(root);
  return r;
}));
ipcMain.handle('prj:sync-connect', syncOp(async (root, win, url) => {
  const r = await sync.connect(root, url);
  afterSync(root);
  return r;
}));
ipcMain.handle('prj:sync-disconnect', syncOp(async (root, win) => {
  const { response } = await dialog.showMessageBox(win, {
    type: 'question', message: t('sync.disconnectAsk'), detail: t('sync.disconnectDetail'),
    buttons: [t('sync.disconnect'), t('dlg.cancel')], defaultId: 1, cancelId: 1,
  });
  if (response !== 0) return null;
  return { state: await sync.disconnect(root) };
}));
ipcMain.handle('prj:sync-run', syncOp(async (root, win) => {
  if (!(await confirmUnsaved(root, win))) return null;
  const r = await sync.synchronize(root);
  afterSync(root);
  return r;
}));
// page History and sharing of the project window (errors of versions and git, as they are worded)
const histOp = (fn) => async (e, arg) => {
  const root = projectRootOf(e);
  if (!root) return { error: 'no project' };
  try { return await fn(root, winOf(e.sender), arg || {}); }
  catch (err) { return { error: String(err.message || err).split('\n')[0], code: err.code || 'ERROR' }; }
};
ipcMain.handle('prj:history', histOp(async (root) => {
  const r = await git.repoRoot(root).catch(() => null);
  const repo = r && trustedRepo(r) ? r : null;
  return { entries: await projectLog(root, { git, repo }), git: !!repo };
}));
ipcMain.handle('prj:history-view', histOp((root, _win, o) => openView(root, o.path, o)));
ipcMain.handle('prj:history-print', histOp((root, win, o) => printVersion(root, o.path, o, win)));
ipcMain.handle('prj:history-menu', (e) => new Promise((resolve) => {
  const pick = (id) => () => resolve(id);
  Menu.buildFromTemplate([{ label: t('hist.compare'), click: pick('compare') }, { type: 'separator' }, { label: t('hist.restore'), click: pick('restore') }])
    .popup({ window: winOf(e.sender), callback: () => setTimeout(() => resolve(null), 50) });
}));
ipcMain.handle('prj:history-restore', histOp((root, _win, o) => restoreVersion(root, o.path, o.version)));
ipcMain.handle('prj:sync-abort', syncOp(async (root) => { const state = await sync.abort(root); afterSync(root); return { state }; }));
ipcMain.handle('prj:sync-conflict', syncOp((root, win, rel) => sync.conflictFile(root, rel)));
ipcMain.handle('prj:sync-resolve', syncOp(async (root, win, rel, choice) => ({ state: await sync.resolveFile(root, rel, choice) })));
ipcMain.handle('prj:sync-finish', syncOp(async (root) => { const r = await sync.finish(root); afterSync(root); return r; }));
ipcMain.handle('prj:sync-dismiss', syncOp((root) => { sync.dismissNotice(root); return {}; }));

/**
 * Opens a shared project (clone): the address, where to put it (asked when not given), the
 * identity whose access to the server is used; then the project window.
 */
ipcMain.handle('prj:sync-clone', async (e, { url, folder = null, identity = null } = {}) => {
  const from = winOf(e.sender);
  try {
    let parent = folder;
    if (!parent) {
      const r = await dialog.showOpenDialog(from, { title: t('sync.pickCloneTo'), buttonLabel: t('sync.pickBtn'), properties: ['openDirectory', 'createDirectory'] });
      if (r.canceled || !r.filePaths[0]) return null;
      parent = r.filePaths[0];
    }
    const { root } = await sync.clone(url, parent, undefined, identity ? identities.get(identity) : null);
    const opened = await openProjectAt(root, from);
    if (opened && from && from === homeWin && !homeWin.isDestroyed()) homeWin.close();
    return { root };
  } catch (err) { return syncError(err); }
});

// ------------------------------------------------------------------ identities (profile page)
/** Every manager window shows the identities again. */
function identitiesChanged() {
  for (const wc of allContents()) wc.send('identities:changed');
}
const idError = (err) => ({ error: t(`id.err.${err.code}`), code: err.code });
const ofIdentities = (err) => !(err instanceof GitError) && /^(NO_IDENTITY|IDENTITY_INCOMPLETE|BAD_EMAIL|ACCOUNT_INCOMPLETE)$/.test(err.code || '');
const idOp = (fn) => async (e, ...args) => {
  try { const r = await fn(winOf(e.sender), ...args); identitiesChanged(); return r ?? {}; }
  catch (err) { return ofIdentities(err) ? idError(err) : syncError(err); }
};
ipcMain.handle('id:list', async () => {
  if (!identities.list().length) {
    try { if (identities.importGlobal(await git.globalIdentity())) identitiesChanged(); } catch { /* no git: no identity to import */ }
  }
  return { identities: identities.list(), canEncrypt: identities.canEncrypt(), defaultId: identities.defaultId() };
});
ipcMain.handle('id:save', idOp((win, x) => (x.id ? identities.update(x.id, x) : identities.add(x))));
ipcMain.handle('id:default', idOp((win, id) => identities.setDefault(id)));
ipcMain.handle('id:remove', idOp(async (win, id) => {
  const x = identities.get(id);
  if (!x) return null;
  const { response } = await dialog.showMessageBox(win, {
    type: 'warning', message: t('id.removeAsk', { name: x.label }), detail: t('id.removeDetail'),
    buttons: [t('id.remove'), t('dlg.cancel')], defaultId: 1, cancelId: 1,
  });
  if (response !== 0) return { canceled: true };
  identities.remove(id);
  return null;
}));
ipcMain.handle('id:remove-account', idOp((win, id, host) => identities.removeAccount(id, host)));
ipcMain.handle('id:add-account', idOp((win, id, a) => identities.addAccount(id, a)));
/**
 * Access to a server, from the dialog "Sign in to <host>": the token is tried on the repository
 * (`url`) first, and kept only when the server accepts it. `identity`: an id, or {name, email}
 * for a new one. Returns {identity} (its id).
 */
ipcMain.handle('id:login', async (e, { identity, url, user, token, remember = true }) => {
  try {
    if (!String(token || '').trim()) return { error: t('id.err.ACCOUNT_INCOMPLETE') };
    try { await git.lsRemote(url, { creds: { user: String(user || '').trim(), token: String(token).trim() } }); }
    catch (err) {
      if (['AUTH', 'FORBIDDEN'].includes(err.code)) return { error: t('id.err.REFUSED'), code: err.code };
      if (err.code === 'MISSING') return { error: t('id.err.NO_ACCESS'), code: err.code };
      throw err;
    }
    const id = typeof identity === 'string' ? identity : identities.add(identity || {}).id;
    identities.addAccount(id, { host: hostOf(url), user, token, remember });
    identitiesChanged();
    return { identity: id };
  } catch (err) { return ofIdentities(err) ? idError(err) : syncError(err); }
});

ipcMain.on('doc:state', (e, { dirty, content }) => {
  const s = stateOf(e);
  if (!s) return;
  const was = s.dirty;
  s.dirty = !!dirty;
  if (content !== undefined) s.content = content;
  if (was !== s.dirty) s.win.setDocumentEdited(s.dirty);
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
  const root = s.projectRoot;
  if (root && project.findProjectRoot(target) === root) {
    try { project.movedInProject(root, path.relative(root, old), path.relative(root, target)); } catch { /* reported by the next scan */ }
  }
  sendProjectContext(s);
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
  const r = await dialog.showSaveDialog(parentOf(s), { title: t('dlg.moveTitle'), buttonLabel: t('dlg.move'), defaultPath: s.filePath,
    filters: [{ name: t('dlg.markdown'), extensions: ['md', 'markdown'] }] });
  if (r.canceled || !r.filePath) return null;
  if (fs.existsSync(r.filePath) && !samePath(r.filePath, s.filePath)) {
    try { fs.unlinkSync(r.filePath); } catch (err) { return { error: err.message }; }   // the dialog asked to replace it
  }
  return moveDocument(s, r.filePath);
});

// ---- the shell of a window: top bar and column of open documents (renderer/shell.js)
const shellHost = (e) => [...hosts.values()].find((h) => !h.isDestroyed() && h.shell.webContents === e.sender) || null;
const shellDoc = (e, id) => { const h = shellHost(e); return h && h.views.has(Number(id)) ? docs.get(Number(id)) : null; };
ipcMain.on('shell:activate', (e, id) => { const d = shellDoc(e, id); if (d) d.host.activate(d.id); });
ipcMain.on('shell:close', (e, id) => shellDoc(e, id)?.win.close());
ipcMain.on('shell:move', (e, id, index) => { const h = shellHost(e); if (h) { h.move(Number(id), Number(index)); refreshHost(h); } });
ipcMain.on('shell:new', (e) => { const h = shellHost(e); if (h) createDocWindow({ key: h.key }); });
ipcMain.on('shell:open', (e) => { const h = shellHost(e); if (h) openDialog(h.win); });
ipcMain.on('shell:show-project', (e) => { const h = shellHost(e); if (h?.key) openProjectWindow(h.key); });
/** The project button: the windows open now, the recent projects, open or create a project. */
ipcMain.on('shell:projects', (e, x, y) => {
  const h = shellHost(e);
  if (!h) return;
  const open = [...hosts.values()].filter((o) => !o.isDestroyed());
  const label = (o) => `${o.key ? projectName(o.key) : t('shell.noProject')}  (${o.views.size})`;
  const recent = getSettings().recentProjects.filter((r) => !hosts.has(r) && isProjectDir(r)).slice(0, 8);
  const tpl = [
    ...open.map((o) => ({ label: label(o), type: 'checkbox', checked: o === h, click: () => { if (o.win.isMinimized()) o.win.restore(); o.win.focus(); } })),
    ...(recent.length ? [{ type: 'separator' }, ...recent.map((r) => ({ label: projectName(r), sublabel: tildify(r), click: () => openProjectAt(r, h.win) }))] : []),
    { type: 'separator' },
    { label: t('shell.openProject'), click: () => chooseProject({ create: false }) },
    { label: t('menu.newProject'), click: () => chooseProject({ create: true }) },
  ];
  Menu.buildFromTemplate(tpl).popup({ window: h.win, x: Math.round(x), y: Math.round(y) });
});

ipcMain.on('doc:close-now', (e) => { const s = stateOf(e); if (s) { s.force = true; s.win.close(); } });
ipcMain.on('doc:new', (e) => createDocWindow({ key: stateOf(e)?.host?.key ?? '' }));
ipcMain.on('doc:open-dialog', (e) => openDialog(winOf(e.sender)));
ipcMain.on('doc:open-path', (e, p) => {
  const s = stateOf(e);
  const abs = s?.filePath ? path.resolve(path.dirname(s.filePath), p) : p;
  if (fs.existsSync(abs)) openPaths([abs], winOf(e.sender));
});
ipcMain.on('app:open-external', (_e, url) => openExternal(url));
ipcMain.on('app:reveal', (e) => { const s = stateOf(e); if (s?.filePath) shell.showItemInFolder(s.filePath); });
ipcMain.on('app:manage-templates', (e, id) => openTemplateManager(id, senderProjectRoot(e)));
ipcMain.handle('settings:set', (_e, patch) => applySettings(patch));
ipcMain.handle('templates:list', (e) => templateList(senderProjectRoot(e)));
ipcMain.handle('templates:load', (e, id) => templates.loadTemplate(id, senderProjectRoot(e)));
// ---- document templates (New from Template…), for document and project windows
/** The project folder a window creates documents in: the document's folder, or the one asked. */
function creationPlace(e, folder) {
  const s = stateOf(e);
  if (s) {
    const root = s.projectRoot;
    return { root, folder: root && s.filePath ? path.relative(root, path.dirname(s.filePath)).split(path.sep).join('/') : '' };
  }
  const root = projectRootOf(e);
  return { root, folder: root ? folder || '' : '' };
}
/** Name for {{author}}: the identity of the project's repository, else the first identity. */
async function authorName(root) {
  try {
    const id = root ? await repoIdentityId(root) : null;
    return (id ? identities.get(id)?.name : identities.list()[0]?.name) || '';
  } catch { return ''; }
}
ipcMain.handle('dtpl:list', (e) => docTemplates.listDocTemplates(templates.docDirs(senderProjectRoot(e)), lang()));
ipcMain.handle('dtpl:context', async (e, folder) => {
  const { root, folder: f } = creationPlace(e, folder);
  let code = '';
  try { code = root ? project.nextCode(root, f) : ''; } catch { /* no code */ }
  return { inProject: !!root, project: root ? project.readProject(root).name : '', folder: f, code, author: await authorName(root),
           recent: getSettings().recentDocTemplates || [] };
});
ipcMain.handle('dtpl:create', async (e, id, values, folder) => {
  const { root, folder: f } = creationPlace(e, folder);
  try {
    if (!id) {   // an empty document
      if (!root) { createDocWindow(); return { ok: true }; }
      const rel = project.createDocument(root, f, { code: values?.code || '', title: values?.input || '' });
      openPaths([projectPath(root, rel)]);
      return { ok: true };
    }
    const r = docTemplates.createFromTemplate({ dirs: templates.docDirs(root), id, lang: lang(), values: values || {},
                                               author: await authorName(root), projectRoot: root, folder: f });
    setSettings({ recentDocTemplates: [id, ...(getSettings().recentDocTemplates || []).filter((x) => x !== id)].slice(0, 6) });
    if (r.rel) openPaths([projectPath(root, r.rel)]);
    else createDocWindow({ content: r.content, title: r.fileName });
    return { ok: true };
  } catch (err) {
    if (err.code === 'MISSING') return { error: t('dtp.missing'), key: err.key };
    if (err.code === 'EXISTS') return { error: t('dtp.exists', { name: err.other }) };
    if (err.code === 'DUPLICATE_CODE') return { error: t('mf.duplicateCode', { code: values?.code, path: err.other }) };
    if (err.code === 'BAD_NAME') return { error: t('pm.err.badName') };
    return { error: err.message };
  }
});

// ---- Save as Template… (document windows)
ipcMain.handle('dtpl:save-context', (e) => {
  const s = stateOf(e);
  if (!s) return null;
  const root = s.projectRoot;
  const rel = root && s.filePath ? path.relative(root, s.filePath).split(path.sep).join('/') : null;
  const versions = rel ? project.savedVersions(root, rel).length : 0;
  const moveBlock = !s.filePath ? 'unsaved' : s.readOnly || s.view ? 'readOnly' : versions ? 'versions' : null;
  return { inProject: !!root, project: root ? project.readProject(root).name : '', fileName: s.filePath ? path.basename(s.filePath) : '',
           canMove: !moveBlock, moveBlock, versions,
           libraries: libraries.list().filter((l) => libraries.writable(l.id)).map((l) => ({ id: l.id, name: l.name })) };
});
ipcMain.handle('dtpl:save-as', async (e, data) => {
  const s = stateOf(e);
  if (!s) return { error: 'no document' };
  const root = s.projectRoot;
  const dirs = templates.docDirs(root);
  const lib = /^library:(.+)$/.exec(data.scope || '')?.[1];
  const scope = data.scope === 'project' && root ? 'project' : lib && libraries.writable(lib) ? data.scope : 'user';
  const scopeDir = dirs.find((d) => d.scope === scope || (d.scope === 'library' && `library:${d.library}` === scope))?.dir;
  if (!scopeDir) return { error: `No such library: ${lib}` };
  if (!String(data.name || '').trim()) return { error: t('sat.noName'), key: 'name' };
  let id;
  try {
    id = docTemplates.saveDocTemplate({ dirs, scopeDir, t: data, text: data.text, docDir: s.filePath ? path.dirname(s.filePath) : null });
  } catch (err) { return { error: err.message }; }
  if (data.move) {
    // the template took the document's place: the file goes to the bin, its record goes
    const rel = root && s.filePath ? path.relative(root, s.filePath).split(path.sep).join('/') : null;
    if (!s.filePath || (rel && project.savedVersions(root, rel).length)) return { ok: true, id, moved: false };
    try {
      await shell.trashItem(s.filePath);
      if (rel) project.forgetDocument(root, rel);
    } catch (err) { return { ok: true, id, moved: false, error: err.message }; }
    s.force = true;
    s.win.close();
  }
  templatesChanged(root || undefined);
  return { ok: true, id, moved: !!data.move };
});
/** Opens the project document `rel` (or brings its window forward) and runs a menu command there. */
function openAndRun(root, rel, cmd) {
  const abs = projectPath(root, rel);
  if (!abs) return;
  const found = () => [...docs.values()].find((d) => d.filePath && path.resolve(d.filePath) === path.resolve(abs) && !d.view);
  const send = (st) => st.win.webContents.send('menu', cmd);
  const open = found();
  if (open) { open.win.focus(); send(open); return; }
  openPaths([abs]);
  const st = found();
  if (st) st.win.webContents.once('did-finish-load', () => setTimeout(() => { if (!st.win.isDestroyed()) send(st); }, 900));
}
ipcMain.on('prj:save-as-template', (e, rel) => { const root = projectRootOf(e); if (root) openAndRun(root, rel, 'saveAsTemplate'); });

ipcMain.handle('templates:copy-to-project', (e, id) => {
  const root = senderProjectRoot(e);
  if (!root) return { error: 'not in a project' };
  try { templates.copyTemplateToProject(id, root); } catch (err) { return { error: err.message }; }
  templatesChanged(root);
  return { ok: true };
});

ipcMain.handle('doc:relative-path', (e, abs) => {
  const s = stateOf(e);
  if (!s?.filePath) return abs.split(path.sep).join('/');
  return path.relative(path.dirname(s.filePath), abs).split(path.sep).join('/');
});

// an image pasted from the clipboard: saved as assets/image-<date>-<time>.<ext> next to the document
const PASTE_TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg' };
ipcMain.handle('doc:save-pasted-image', (e, bytes, type) => {
  const s = stateOf(e);
  if (!s || s.readOnly || s.view) return { error: t('img.readOnly') };
  if (!s.filePath) return { error: t('img.saveFirst') };
  const ext = PASTE_TYPES[type];
  if (!ext) return { error: t('img.badType', { type }) };
  const buf = Buffer.from(bytes);
  if (!buf.length || buf.length > 50 * 1024 * 1024) return { error: t('img.badType', { type }) };
  const dir = path.join(path.dirname(s.filePath), 'assets');
  const d = new Date();
  const p2 = (n) => String(n).padStart(2, '0');
  const base = `image-${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;
  try {
    fs.mkdirSync(dir, { recursive: true });
    let name = `${base}.${ext}`;
    for (let n = 2; fs.existsSync(path.join(dir, name)); n++) name = `${base}-${n}.${ext}`;
    fs.writeFileSync(path.join(dir, name), buf, { flag: 'wx' });
    return { rel: `assets/${name}` };
  } catch (err) { return { error: err.message }; }
});

ipcMain.handle('doc:pick-image', async (e) => {
  const s = stateOf(e);
  const r = await dialog.showOpenDialog(parentOf(s), {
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
    const base = s.filePath || s.view?.filePath || '';
    outPath = path.join(os.tmpdir(), 'mdquillpress', `${Date.now()}-${path.basename(base || 'preview', path.extname(base))}${s.view?.version ? `-v${s.view.version}` : ''}.pdf`);
  } else {
    let name;
    try { name = pdfName(content, s.filePath || s.view?.filePath, templateId, true); } catch { name = t('app.untitled'); }
    if (s.view?.version) name = `${name} v${s.view.version}`;
    const dir = s.lastPdf ? path.dirname(s.lastPdf) : s.filePath ? path.dirname(s.filePath) : app.getPath('documents');
    const r = await dialog.showSaveDialog(parentOf(s), { defaultPath: path.join(dir, `${name}.pdf`), filters: [{ name: t('dlg.pdf'), extensions: ['pdf'] }] });
    if (r.canceled || !r.filePath) return null;
    outPath = r.filePath;
  }
  try {
    // a window showing a version prints that version: its cartiglio, a working copy only for a work commit
    const working = s.view ? s.view.kind === 'commit' : await versions.working({ ...verCtx(s), content });
    const filePath = s.filePath || s.view?.filePath || null;
    // the window resolves the template (metadata, or a choice in the toolbar over them)
    await exportPdf({ markdown: content, filePath, templateId, outPath, lang: lang(), layers: s.view ? s.view.layers : metaLayersFor(s.filePath), working,
                      forceTemplate: !!templateId });
  } catch (err) {
    dialog.showErrorBox(t('dlg.exportFailed'), err.message);
    return { error: err.message };
  }
  if (preview) showPdf(outPath, parentOf(s));
  else {
    s.lastPdf = outPath;
    const after = getSettings().afterExport;
    if (after === 'preview') showPdf(outPath, parentOf(s), false);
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
ipcMain.handle('tpl:init', () => ({ lang: lang(), settings: getSettings(), templates: templateList(templatesRoot), project: projectOf(templatesRoot),
                                   platform: process.platform }));
ipcMain.handle('tpl:read', (_e, id) => templates.readTemplateFiles(id, templatesRoot));
// document templates and export/import of both kinds, for the manager's Documents tab
ipcMain.handle('dtm:list', () => docTemplates.listDocTemplates(templates.docDirs(templatesRoot), lang()));
ipcMain.handle('dtm:read', (_e, id) => templates.readDocTemplateFiles(id, templatesRoot));
ipcMain.handle('dtm:save', (_e, id, manifest, text) => { templates.saveDocTemplateFiles(id, manifest, text, templatesRoot); libraryWritten(); return true; });
ipcMain.handle('dtm:new', (_e, name, scope) => { const id = templates.createDocTemplate(name, tplScope(scope)); libraryWritten(); return id; });
ipcMain.handle('tpl:duplicate-kind', (_e, kind, id, name, scope) => {
  const nid = templates.duplicateKind(kind, id, name, tplScope(scope));
  if (kind === 'print') templatesChanged(); else libraryWritten();
  return nid;
});
ipcMain.handle('tpl:copy-kind', (_e, kind, id) => {
  if (!templatesRoot) return null;
  const nid = templates.copyKindToProject(kind, id, templatesRoot);
  if (kind === 'print') templatesChanged();
  return nid;
});
ipcMain.handle('dtm:delete', async (e, id) => {
  const info = templates.readDocTemplateFiles(id, templatesRoot);
  const { response } = await dialog.showMessageBox(winOf(e.sender), {
    type: 'warning', message: t('tpl.confirmDelete', { name: info?.manifest.name ?? id }),
    buttons: [t('tpl.delete'), t('dlg.cancel')], defaultId: 1, cancelId: 1,
  });
  if (response !== 0) return false;
  await templates.deleteKind('documents', id, templatesRoot);
  libraryWritten();
  return true;
});
ipcMain.on('tpl:reveal-kind', (_e, kind, id) => { const d = templates.kindDir(kind, id, templatesRoot); if (d) shell.openPath(d); });
ipcMain.handle('tpl:export', async (e, kind, id) => {
  const r = await dialog.showSaveDialog(winOf(e.sender), {
    defaultPath: path.join(app.getPath('documents'), `${id}.mdqtemplate`), filters: [{ name: t('tpl.bundle'), extensions: ['mdqtemplate'] }],
  });
  if (r.canceled || !r.filePath) return false;
  try { fs.writeFileSync(r.filePath, templates.exportKind(kind, id, templatesRoot)); return true; }
  catch (err) { dialog.showErrorBox(t('tpl.export'), err.message); return false; }
});
ipcMain.handle('tpl:import-file', async (e, scope) => {
  const r = await dialog.showOpenDialog(winOf(e.sender), {
    properties: ['openFile'], filters: [{ name: t('tpl.bundle'), extensions: ['mdqtemplate'] }],
  });
  if (r.canceled || !r.filePaths[0]) return null;
  try {
    const res = templates.importBundle(fs.readFileSync(r.filePaths[0], 'utf8'), tplScope(scope));
    if (res.kind === 'print') templatesChanged(); else libraryWritten();
    return res;
  } catch (err) { dialog.showErrorBox(t('tpl.importFile'), err.message); return null; }
});
// scope: 'user' (global) or 'project' (the manager's project)
const tplScope = (scope) => {
  const lib = /^library:(.+)$/.exec(scope || '')?.[1];
  if (lib) {
    if (!libraries.list().some((l) => l.id === lib)) throw new Error(`No such library: ${lib}`);
    if (!libraries.writable(lib)) throw new Error(t('lib.readOnly'));
    return { projectRoot: templatesRoot, scope };
  }
  return { projectRoot: templatesRoot, scope: scope === 'project' && templatesRoot ? 'project' : 'user' };
};

// ---- shared libraries (manager)
const libraryInfo = () => ({
  libraries: libraries.list().map((l) => ({ ...l, writable: libraries.writable(l.id) })),
  identities: identities.list().map((x) => ({ id: x.id, name: x.name, email: x.email })), defaultIdentity: identities.defaultId(),
});
ipcMain.handle('lib:list', () => libraryInfo());
ipcMain.handle('tpl:copy-to', (_e, kind, id, scope) => {
  const nid = templates.copyKindTo(kind, id, tplScope(scope).scope, templatesRoot);
  templatesChanged();
  return nid;
});
ipcMain.handle('lib:add', async (_e, { url, name, identity }) => {
  try { await libraries.add({ url, name, identityId: identity || identities.defaultId() || null }); }
  catch (err) { return { error: err.code === 'EXISTS' ? t('lib.exists') : syncError(err)?.error || err.message }; }
  templatesChanged();
  return libraryInfo();
});
ipcMain.handle('lib:sync', async () => { await syncLibraries({ force: true }); return libraryInfo(); });
ipcMain.handle('lib:rename', (_e, id, name) => { libraries.rename(id, name); templatesChanged(); return libraryInfo(); });
ipcMain.handle('lib:remove', async (e, id) => {
  const l = libraries.list().find((x) => x.id === id);
  if (!l) return libraryInfo();
  const { response } = await dialog.showMessageBox(winOf(e.sender), {
    type: 'warning', message: t('lib.confirmRemove', { name: l.name }), detail: t('lib.confirmRemoveDetail'),
    buttons: [t('lib.remove'), t('dlg.cancel')], defaultId: 1, cancelId: 1,
  });
  if (response === 0) { libraries.remove(id); templatesChanged(); }
  return libraryInfo();
});
ipcMain.handle('tpl:new', (_e, name, scope) => { const id = templates.createTemplate(name, tplScope(scope)); templatesChanged(); return id; });
ipcMain.handle('tpl:duplicate', (_e, id, name, scope) => { const nid = templates.duplicateTemplate(id, name, tplScope(scope)); templatesChanged(); return nid; });
ipcMain.handle('tpl:copy-to-project', (_e, id) => {
  if (!templatesRoot) return null;
  const nid = templates.copyTemplateToProject(id, templatesRoot);
  templatesChanged();
  return nid;
});
ipcMain.handle('tpl:save', (_e, id, manifest, files) => { templates.saveTemplate(id, manifest, files, templatesRoot); templatesChanged(); return true; });
ipcMain.handle('tpl:delete', async (e, id) => {
  const info = templates.readTemplateFiles(id, templatesRoot);
  const { response } = await dialog.showMessageBox(winOf(e.sender), {
    type: 'warning', message: t('tpl.confirmDelete', { name: info?.manifest.name ?? id }),
    buttons: [t('tpl.delete'), t('dlg.cancel')], defaultId: 1, cancelId: 1,
  });
  if (response !== 0) return false;
  await templates.deleteTemplate(id, templatesRoot);
  // the defaults are global: reset them only when no global template has that id any more
  if (!templates.templateDir(id)) {
    if (getSettings().defaultTemplate === id) applySettings({ defaultTemplate: 'modern' });
    if (getSettings().exportTemplate === id) applySettings({ exportTemplate: 'modern' });
  }
  templatesChanged();
  return true;
});
ipcMain.handle('tpl:import', async (e, scope) => {
  const r = await dialog.showOpenDialog(winOf(e.sender), { properties: ['openDirectory'] });
  if (r.canceled) return null;
  try { const id = templates.importTemplate(r.filePaths[0], tplScope(scope)); templatesChanged(); return id; }
  catch (err) { dialog.showErrorBox(t('tpl.import'), err.message); return null; }
});
ipcMain.handle('tpl:set-asset', async (e, id, name, remove) => {
  let src = null;
  if (!remove) {
    const r = await dialog.showOpenDialog(winOf(e.sender), {
      properties: ['openFile'], filters: [{ name: t('dlg.images'), extensions: ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp'] }],
    });
    if (r.canceled) return false;
    src = r.filePaths[0];
  }
  templates.setTemplateAsset(id, name, src, templatesRoot);
  templatesChanged();
  return true;
});
ipcMain.on('tpl:reveal', (_e, id) => { const d = templates.templateDir(id, templatesRoot); if (d) shell.openPath(d); });
// kind: 'preview', 'export' or 'both'
ipcMain.handle('tpl:set-default', (_e, id, kind = 'both') => applySettings({
  ...(kind !== 'export' ? { defaultTemplate: id } : {}), ...(kind !== 'preview' ? { exportTemplate: id } : {}),
}));
ipcMain.handle('tpl:try', async (e, id) => {
  const sample = path.join(app.getAppPath(), 'samples', lang() === 'it' ? 'guida.md' : 'guide.md');
  const outPath = path.join(os.tmpdir(), 'mdquillpress', `${Date.now()}-${id}.pdf`);
  try {
    await exportPdf({ markdown: fs.readFileSync(sample, 'utf8'), filePath: sample, templateId: id, outPath, lang: lang(), forceTemplate: true,
                      projectRoot: templatesRoot });
    showPdf(outPath, winOf(e.sender));
    return true;
  } catch (err) {
    dialog.showErrorBox(t('dlg.exportFailed'), err.message);
    return false;
  }
});

/**
 * Sends every window the templates of its own project. With `root`, only the windows of that
 * project change (a project template was edited or synchronized).
 */
function templatesChanged(root) {
  libraryWritten();
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.webContents || hostOfWindow(w)) continue;
    const r = windowProjectRoot(w);
    if (root === undefined || r === root) w.webContents.send('templates:changed', templateList(r));
  }
  for (const d of docs.values()) {
    const r = docRoot(d);
    if ((root === undefined || r === root) && !d.wc.isDestroyed()) d.wc.send('templates:changed', templateList(r));
  }
  setMenu();
}
