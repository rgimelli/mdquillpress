// The history of a project, as the page "History and sharing" lists it. No Electron here.
//
// The events come from the records (.mdquill/meta/<id>.yml): every version, the documents made
// obsolete, the restores (from `annulled`, see main/versions.js). With git, the commits add who
// and when: the app's own commits carry an "Mdquill-Event: version|restore <id> <version>"
// trailer; the other commits (the work saved by a synchronization) are listed too, one entry per
// document they changed.
import path from 'node:path';
import * as project from './project.js';
import { statusKey } from '../shared/versions.js';

const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const list = (v) => (Array.isArray(v) ? v.filter(isMap) : []);
const text = (v) => (v === null || v === undefined ? '' : String(v));
const posix = (p) => p.split(path.sep).join('/');

/**
 * @param {string} root project root
 * @param {object} o
 * @param {object} [o.git] main/git.js service; with `repo` (its root) the commits are read too
 * @param {string|null} [o.repo] root of the trusted repository holding the project, or null
 * @returns {Promise<object[]>} newest first; each entry:
 *   {kind: 'version'|'obsolete'|'restore'|'work', id, path, version?, status?, date, at?, author?,
 *    approver?, note?, current?, archived?, annulled?: [numbers], commit?, subject?, files?: [paths]}
 */
export async function projectLog(root, { git = null, repo = null } = {}) {
  const { records } = project.readMetaRecords(root);
  const entries = [];
  for (const rec of records.values()) {
    const versions = list(rec.extra.versions);
    const current = text(rec.meta?.cartiglio?.version) || text(versions[0]?.version);
    versions.forEach((v, i) => {
      const version = text(v.version);
      const status = statusKey(text(v.status)) || text(v.status);
      entries.push({
        kind: 'version', id: rec.id, path: rec.path, version, status, date: text(v.date),
        approver: text(v.approver), note: text(v.note), current: i === 0 && version === current,
        archived: status === 'approved' && project.archiveExists(root, rec.id, version),
      });
    });
    for (const r of list(rec.meta?.cartiglio?.history)) {
      if (statusKey(text(r.status)) !== 'obsolete') continue;
      entries.push({ kind: 'obsolete', id: rec.id, path: rec.path, version: text(r.version), status: 'obsolete', date: text(r.date), note: text(r.note) });
    }
    const restores = new Map();
    for (const a of list(rec.extra.annulled)) {
      const key = `${text(a.restored)}|${text(a.to)}`;
      if (!restores.has(key)) restores.set(key, { kind: 'restore', id: rec.id, path: rec.path, version: text(a.to), date: text(a.restored).slice(0, 10), at: text(a.restored), annulled: [] });
      const e = restores.get(key);
      if (!e.annulled.includes(text(a.version))) e.annulled.push(text(a.version));
    }
    for (const e of restores.values()) { e.annulled.reverse(); entries.push(e); }
  }

  if (git && repo) {
    const prefix = posix(path.relative(repo, root));
    const inProject = (f) => (!prefix ? f : f.startsWith(`${prefix}/`) ? f.slice(prefix.length + 1) : null);
    const docs = new Set([...records.values()].map((r) => r.path));
    const byEvent = new Map();       // "version <id> <v>" → commits, newest first
    const commits = await git.log(repo);
    commits.forEach((c, i) => { c.seq = i; });
    for (const c of commits) {
      if (c.event) {
        const k = c.event.split(/\s+/).slice(0, 3).join(' ');
        if (!byEvent.has(k)) byEvent.set(k, []);
        byEvent.get(k).push(c);
        continue;
      }
      const changed = c.files.map(inProject).filter((f) => f && (docs.has(f) || /\.(md|markdown)$/i.test(f)) && !f.startsWith(`${project.PROJECT_DIR}/`));
      for (const f of changed) {
        entries.push({ kind: 'work', path: f, id: [...records.values()].find((r) => r.path === f)?.id || '', date: c.date.slice(0, 10), at: c.date,
                       author: c.author, commit: c.commit, subject: c.subject, files: changed, seq: c.seq });
      }
    }
    for (const e of entries) {
      if (e.kind !== 'version' && e.kind !== 'restore') continue;
      const c = byEvent.get(`${e.kind} ${e.id} ${e.version}`)?.[0];
      if (!c) continue;
      e.author = c.author;
      e.at = c.date;
      e.seq = c.seq;
      if (e.kind === 'version') e.commit = c.commit;
    }
  }
  const when = (e) => e.at || `${e.date}T00:00:00`;
  const rank = { restore: 3, version: 2, obsolete: 1, work: 0 };
  // commits of the same second keep git's order (seq: position in the log, newest first)
  const order = (a, b) => (a.seq !== undefined && b.seq !== undefined ? a.seq - b.seq : 0);
  return entries.sort((a, b) => Date.parse(when(b)) - Date.parse(when(a)) || order(a, b) || when(b).localeCompare(when(a)) || rank[b.kind] - rank[a.kind])
    .map(({ seq, ...e }) => e);
}
