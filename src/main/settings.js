// User settings, stored as JSON in the app's user data folder.
import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

export const DEFAULTS = {
  language: 'en',                 // en | it | auto (system)
  theme: 'system',
  autosave: true,
  autosaveDelay: 2,
  fontSize: 14,                   // editor text, px (⌘+ / ⌘− in the editor)
  previewZoom: 1,                 // live preview, 0.5…3 (⌘+ / ⌘− in the preview)
  lineNumbers: true,
  wrap: true,
  syncScroll: true,
  outline: false,
  viewMode: 'split',
  splitRatio: 0.5,
  defaultTemplate: 'modern',      // template of the live preview
  exportTemplate: 'modern',       // template of the PDF export
  afterExport: 'preview',        // preview (in-app viewer) | system (default PDF app) | none
  recent: [],
  recentProjects: [],             // project roots, newest first
  templateLibraries: [],          // shared template libraries: {id, url, name, identity, writable, syncedAt, error}
  recentDocTemplates: [],         // ids of the document templates used last, newest first
  trustedRepos: [],               // git repositories the user trusts (real paths), see main/git.js
  syncAutoFetch: true,            // shared projects: look for changes of the others every 5 minutes (S4)
  settingsVersion: 2,
};

let cache = null;
const file = () => path.join(app.getPath('userData'), 'settings.json');

export function getSettings() {
  if (!cache) {
    try {
      const saved = JSON.parse(fs.readFileSync(file(), 'utf8'));
      if (saved.openAfterExport === false && !saved.afterExport) saved.afterExport = 'none';
      delete saved.openAfterExport;
      if (!saved.exportTemplate && saved.defaultTemplate) saved.exportTemplate = saved.defaultTemplate;
      if (!(saved.settingsVersion >= 2)) {   // 1.2: English is the default language
        if (!saved.language || saved.language === 'auto') saved.language = 'en';
        saved.settingsVersion = 2;
      }
      cache = { ...DEFAULTS, ...saved };
    }
    catch { cache = { ...DEFAULTS }; }
  }
  return cache;
}

export function setSettings(patch) {
  cache = { ...getSettings(), ...patch };
  try {
    fs.mkdirSync(path.dirname(file()), { recursive: true });
    fs.writeFileSync(file(), JSON.stringify(cache, null, 2));
  } catch (e) { console.error('settings:', e.message); }
  return cache;
}

export function addRecentProject(root) {
  setSettings({ recentProjects: [root, ...getSettings().recentProjects.filter((r) => r !== root)].slice(0, 10) });
}

export function addRecent(p) {
  const recent = [p, ...getSettings().recent.filter((r) => r !== p)].slice(0, 12);
  setSettings({ recent });
  app.addRecentDocument(p);
}
