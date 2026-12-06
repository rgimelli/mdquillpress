// Git for the "with git" packages: downloads dugite-native (the git build of GitHub Desktop) for a
// platform and architecture, checks its SHA-256, unpacks it into build/git/<platform>-<arch> and
// removes what mdQuillPress never runs (Git Credential Manager and its .NET runtime, git-lfs,
// scalar, servers, GUI tools). The app finds it there in development and in resources/git once
// packaged (electron-builder.with-git.yml).
//
//   node scripts/fetch-git.mjs                     current platform and architecture
//   node scripts/fetch-git.mjs darwin arm64 x64    a platform and one or more architectures
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = JSON.parse(fs.readFileSync(path.join(root, 'scripts', 'git-dist.json'), 'utf8'));
const cacheDir = path.join(root, 'build', 'git-cache');

// file names never needed (anywhere in the tree)
const DROP = [
  /^git-lfs(\.exe)?$/i, /^git-credential-manager/i, /^git-credential-helper-selector/i, /^scalar(\.exe)?$/i,
  /^git-(daemon|shell|imap-send|http-backend|http-push|cvsserver|instaweb|p4|svn|archimport|cvsexportcommit|cvsimport|send-email|quiltimport|request-pull|web--browse)(\.exe)?$/i,
  /^git-(gui|citool)/i, /^gitk/i,
  // Git Credential Manager: .NET runtime, Avalonia UI, MSAL
  /^(Avalonia|SkiaSharp|HarfBuzzSharp|Microsoft\.|System\.|mscorlib|netstandard|WindowsBase|gcmcore|GitHub|GitLab|Atlassian|Tmds|MicroCom)/i,
  /^lib(SkiaSharp|HarfBuzzSharp|AvaloniaNative|coreclr|clrjit|clrgc|clrgcexp|hostfxr|hostpolicy|mscordaccore|mscordbi|System\.)/i,
  /^(av_libglesv2|msalruntime|createdump)/i, /\.(deps|runtimeconfig)\.json$/i, /\.exe\.config$/i, /\.pdb$/i,
  /^NOTICE$/, /^uninstall\.sh$/,   // Git Credential Manager's
];
// folders never needed: GCM's translations, merge tool scripts
const DROP_DIRS = new Set(['cs', 'de', 'es', 'fr', 'it', 'ja', 'ko', 'pl', 'pt-BR', 'ru', 'tr', 'zh-Hans', 'zh-Hant', 'mergetools']);

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

async function download(url, file) {
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
}

/** Removes what DROP and DROP_DIRS name; only inside libexec/git-core and bin folders for DROP_DIRS. */
function prune(dir) {
  let removed = 0;
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) {
        if (DROP_DIRS.has(e.name) && /git-core$|[\\/]bin$/.test(d)) { fs.rmSync(p, { recursive: true, force: true }); removed++; }
        else walk(p);
      } else if (DROP.some((re) => re.test(e.name))) { fs.rmSync(p, { force: true }); removed++; }
    }
  };
  walk(dir);
  return removed;
}

function size(dir) {
  let n = 0;
  const seen = new Set();
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile()) { const s = fs.statSync(p); const k = `${s.dev}:${s.ino}`; if (!seen.has(k)) { seen.add(k); n += s.size; } }
    }
  };
  walk(dir);
  return n;
}

/** Git is GPL-2.0: its license text and where its source is go with it. */
async function licenseFiles(out) {
  const copying = path.join(cacheDir, `COPYING-${dist.version}`);
  if (!fs.existsSync(copying)) await download(`https://raw.githubusercontent.com/git/git/v${dist.version}/COPYING`, copying);
  fs.copyFileSync(copying, path.join(out, 'COPYING'));
  fs.writeFileSync(path.join(out, 'README-mdQuillPress.txt'), [
    `Git ${dist.version}, included in mdQuillPress "with git" packages.`,
    '',
    'Git is free software, distributed under the GNU General Public License version 2 (see COPYING).',
    `Source code of git: https://github.com/git/git/tree/v${dist.version}`,
    `This build (dugite-native, from GitHub Desktop): ${dist.source}/releases/tag/v${dist.version}`,
    'mdQuillPress removed from it the parts it does not use (Git Credential Manager, git-lfs, scalar,',
    'server and GUI tools); nothing else was changed.',
    '',
  ].join('\n'));
}

async function fetchGit(platform, arch) {
  const key = `${platform}-${arch}`;
  const build = dist.builds[key];
  if (!build) throw new Error(`No git build for ${key} (scripts/git-dist.json has ${Object.keys(dist.builds).join(', ')})`);
  fs.mkdirSync(cacheDir, { recursive: true });
  const archive = path.join(cacheDir, path.basename(new URL(build.url).pathname));
  if (!fs.existsSync(archive) || sha256(archive) !== build.sha256) {
    console.log(`git ${dist.version} ${key}: downloading`);
    await download(build.url, archive);
  }
  const got = sha256(archive);
  if (got !== build.sha256) { fs.rmSync(archive, { force: true }); throw new Error(`${key}: SHA-256 ${got}, expected ${build.sha256}`); }

  const out = path.join(root, 'build', 'git', key);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  execFileSync('tar', ['-xzf', archive, '-C', out], { stdio: 'inherit' });   // bsdtar on macOS and Windows 10+, GNU tar on Linux
  const removed = prune(out);
  await licenseFiles(out);
  console.log(`git ${dist.version} ${key}: build/git/${key}, ${(size(out) / 1048576).toFixed(1)} MB (${removed} items removed)`);
}

const [platform = process.platform, ...archs] = process.argv.slice(2);
for (const arch of archs.length ? archs : [process.arch]) await fetchGit(platform, arch);
