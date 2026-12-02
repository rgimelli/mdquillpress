// macOS shows the bundle name of node_modules/electron/dist/Electron.app in the menu bar and the
// Dock while developing (`npm start`), whatever app.setName() says. This renames that development
// bundle to mdQuillPress and re-signs it ad hoc. Packaged builds are not affected.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

if (process.platform !== 'darwin') process.exit(0);
const appDir = path.resolve('node_modules/electron/dist/Electron.app');
const plist = path.join(appDir, 'Contents/Info.plist');
if (!fs.existsSync(plist)) process.exit(0);
const NAME = 'mdQuillPress';
const get = (key) => { try { return execFileSync('/usr/libexec/PlistBuddy', ['-c', `Print :${key}`, plist]).toString().trim(); } catch { return null; } };
const set = (key, value) => {
  const op = get(key) === null ? `Add :${key} string ${value}` : `Set :${key} ${value}`;
  execFileSync('/usr/libexec/PlistBuddy', ['-c', op, plist]);
};
if (get('CFBundleName') === NAME && get('CFBundleDisplayName') === NAME) process.exit(0);
set('CFBundleName', NAME);
set('CFBundleDisplayName', NAME);
try { execFileSync('codesign', ['--force', '--deep', '--sign', '-', appDir], { stdio: 'ignore' }); } catch { /* ad hoc re-sign is best effort */ }
console.log(`Development Electron.app renamed to ${NAME}`);
