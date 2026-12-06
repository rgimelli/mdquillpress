// Versions and approval states of documents: where the data live, git, the "back to draft" rule.
// No Electron here, so the tests can use it. The rules themselves are in shared/versions.js.
//
// A document of a project keeps everything in its record, .mdquill/meta/<id>.yml:
//   doc.status, doc.approver                     state (its key: draft, review, approved, obsolete) and approver
//   meta.cartiglio.{version, date, history}      what the cartiglio page prints
//   versions: [{version, date, status, blob, approver?, note?, tag?}]   newest first
//   annulled: [{version, status, date, blob?, tag?, to, restored}]   versions a restore took away
//                                                (a synchronization keeps them out, see sync-merge.js)
// `blob` is git's object id of the file at that version: it tells whether the document changed
// since, and with git it is how the content of that version is read back (compare, restore).
// A lone document keeps status, approver and cartiglio (with `hash`, of the body only) in its
// front matter; it has no stored contents, so no compare and no restore.
// Without git (or in a repository the user does not trust) a version is a label and a history
// row; with git, saving a version commits the file and its record, approving also tags it.
import fs from 'node:fs';
import path from 'node:path';
import { blobHash } from './git.js';
import * as project from './project.js';
import { resolveMeta } from '../shared/metadata.js';
import { parseFrontMatter, metaText } from '../shared/frontmatter.js';
import {
  VersionError, statusKey, statusLabel, allowedTransitions, actionsFrom, revertsOnEdit, nextMinor,
  nextMajor, checkNewVersion, today, historyRow, tagName, countChangedLines, editFrontMatter, bodyOf, historyAt, restoreSubject,
} from '../shared/versions.js';

const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const posix = (p) => p.split(path.sep).join('/');
const list = (v) => (Array.isArray(v) ? v.filter(isMap) : []);

// keys that, written in the front matter of a project document, would hide what the record says
const SHADOWING = ['status', 'version', 'cartiglio'];

/**
 * @param {object} o
 * @param {object} [o.git] the service of main/git.js (none: versions without git)
 * @param {(root: string) => boolean} [o.isTrusted] whether the user trusts a repository
 * @param {() => string} [o.lang] language of the labels written (status, history)
 * @param {() => Date} [o.now]
 * @param {(a: {filePath: string, root: string, id: string, version: string}) => Promise<string|null>} [o.archive]
 *   on approval of a project document, after its record is written and before the commit: makes
 *   the archived copy of the version (the PDF) and returns its absolute path, or null for none
 */
export function createVersions({ git = null, isTrusted = () => false, lang = () => 'en', now = () => new Date(), archive = null } = {}) {
  const fail = (code, data, key) => { throw new VersionError(code, lang(), data, key); };

  async function gitInfo(root) {
    const info = { available: false, repo: null, trusted: false };
    if (!git || !root) return info;
    try {
      info.available = !!(await git.available());
      if (info.available) info.repo = await git.repoRoot(root);
    } catch { info.available = false; }
    info.trusted = !!info.repo && !!isTrusted(info.repo);
    return info;
  }

  /** Everything known about the document on disk. ctx: {filePath, projectRoot, content, dirty} */
  async function read(ctx) {
    const { filePath, projectRoot: root } = ctx;
    const bytes = fs.readFileSync(filePath);
    const text = bytes.toString('utf8');
    const fm = parseFrontMatter(text).meta;
    const d = { ctx, text, root, project: !!root };
    if (root) {
      d.rel = posix(path.relative(root, filePath));
      d.record = project.recordFor(root, d.rel);
      d.layers = project.layersFor(root, filePath);
      const resolved = resolveMeta(text, d.layers);
      d.meta = resolved.meta;
      d.origins = resolved.origins;
      d.shadowed = SHADOWING.filter((k) => fm[k] !== undefined);
      if (isMap(fm.doc) && fm.doc.status !== undefined) d.shadowed.push('doc.status');
      d.versions = list(d.record?.extra?.versions);
      d.blob = blobHash(bytes);
      d.base = d.versions[0]?.blob || '';
      d.git = await gitInfo(root);
    } else {
      d.meta = fm;
      d.shadowed = [];
      d.versions = [];
      d.blob = blobHash(Buffer.from(bodyOf(text), 'utf8'));
      d.base = metaText(isMap(fm.cartiglio) ? fm.cartiglio.hash : '');
      d.git = { available: false, repo: null, trusted: false };
    }
    const doc = isMap(d.meta.doc) ? d.meta.doc : {};
    const c = isMap(d.meta.cartiglio) ? d.meta.cartiglio : {};
    d.statusText = metaText(doc.status ?? d.meta.status);
    d.key = statusKey(d.statusText);
    d.last = metaText(c.version) || d.versions[0]?.version || metaText(d.meta.version);
    d.history = list(c.history);
    d.code = metaText(doc.code ?? d.meta.code);
    d.owner = metaText(doc.owner ?? d.meta.owner);
    d.approver = metaText(doc.approver ?? d.meta.approver);
    // without a stored version (a document from before versions existed) the label is trusted:
    // a numbered document past draft counts as unchanged until it is edited in the app
    d.changed = d.base ? d.blob !== d.base : !(d.last && d.key && d.key !== 'draft');
    return d;
  }

  const gitReady = (d) => d.project && d.git.trusted;

  // ---- owner and approver: project, then folders, then the document (the last one set wins)

  const PEOPLE = ['owner', 'approver'];

  /** Where a source of resolveMeta comes from: {kind: project|folder|document|frontmatter, label?}. */
  function sourceOf(d, source) {
    if (!source) return null;
    if (source === 'frontmatter') return { kind: d.project ? 'frontmatter' : 'document' };
    if (source === 'document') return { kind: 'document' };
    const layer = d.layers.find((l) => l.source === source);
    return { kind: source === 'project' ? 'project' : 'folder', label: layer?.label || '' };
  }

  /**
   * An owner or approver as the version dialogs show it: its value and where it comes from, the
   * value the document would inherit without one of its own (and from where), and whether it can
   * be changed here (not when the front matter of a project document sets it: it would win).
   */
  function person(d, k) {
    const value = d[k];
    if (!d.project) return { value, from: value ? { kind: 'document' } : null, inherited: '', inheritedFrom: null, editable: true };
    const inDoc = isMap(d.meta.doc) && d.meta.doc[k] !== undefined;
    const from = value ? sourceOf(d, d.origins[inDoc ? `doc.${k}` : k]) : null;
    const above = resolveMeta('', d.layers.filter((l) => l.source !== 'document'));
    const upDoc = isMap(above.meta.doc) && above.meta.doc[k] !== undefined;
    const inherited = metaText(upDoc ? above.meta.doc[k] : above.meta[k]);
    return { value, from, inherited, inheritedFrom: inherited ? sourceOf(d, above.origins[upDoc ? `doc.${k}` : k]) : null,
             editable: from?.kind !== 'frontmatter' };
  }

  /**
   * What to write for the owner and approver given in a dialog ({owner?, approver?}): nothing for a
   * value left as it is, null (the document's own value removed: it inherits again) for the value
   * it would inherit anyway, else the value, set on the document.
   */
  function peopleChange(d, given) {
    const out = {};
    for (const k of PEOPLE) {
      if (given[k] === undefined || given[k] === null) continue;
      const v = String(given[k]).trim();
      if (v === d[k]) continue;
      const p = person(d, k);
      if (!p.editable) fail('SHADOWED', { keys: k });
      out[k] = d.project && v === p.inherited ? null : v;
    }
    return out;
  }

  /** The owner after a change of peopleChange(). */
  const ownerAfter = (d, people) => ('owner' in people ? (people.owner ?? person(d, 'owner').inherited) : d.owner);

  async function hasBlob(d, sha) {
    if (!gitReady(d) || !sha) return false;
    try { return await git.hasObject(d.git.repo, sha); } catch { return false; }
  }

  async function blobText(d, entry) {
    if (!gitReady(d)) fail('NO_GIT');
    if (!(await hasBlob(d, entry.blob))) fail('NO_OBJECT', { version: entry.version });
    return (await git.readBlob(d.git.repo, entry.blob)).toString('utf8');
  }

  const findVersion = (d, version) => d.versions.find((v) => metaText(v.version) === String(version)) || fail('NO_VERSION', { version });

  // ---- writing, in the record or in the front matter

  /**
   * Applies `change` ({status?, people?, cartiglio?, version?}) where the document keeps them;
   * people: {owner?, approver?} as peopleChange() gives it (null removes the document's own value).
   */
  function write(d, change) {
    const people = Object.entries(change.people || {});
    if (d.project) {
      project.updateRecord(d.root, d.rel, (rec) => {
        if (change.status) rec.doc.status = change.status;
        for (const [k, v] of people) { if (v === null) delete rec.doc[k]; else rec.doc[k] = v; }
        if (change.cartiglio) rec.meta.cartiglio = { ...(isMap(rec.meta.cartiglio) ? rec.meta.cartiglio : {}), ...change.cartiglio };
        if (change.cartiglio?.version) rec.meta.version = change.cartiglio.version;   // {{version}} of covers and headers
        if (change.version) rec.extra.versions = [change.version, ...list(rec.extra.versions)];
      });
      return null;
    }
    const content = editFrontMatter(d.text, (m) => {
      const inDoc = (k) => isMap(m.doc) && m.doc[k] !== undefined;
      if (change.status) { if (inDoc('status')) m.doc.status = change.status; else m.status = change.status; }
      for (const [k, v] of people) {
        if (inDoc(k)) { if (v === null) delete m.doc[k]; else m.doc[k] = v; } else if (v === null) delete m[k]; else m[k] = v;
      }
      if (change.cartiglio) m.cartiglio = { ...(isMap(m.cartiglio) ? m.cartiglio : {}), ...change.cartiglio };
      if (change.cartiglio?.version && m.version !== undefined) m.version = change.cartiglio.version;
    });
    fs.writeFileSync(d.ctx.filePath, content, 'utf8');
    return content;
  }

  /**
   * Commits the document and its record, and `extra` files or folders (and tags it); a git failure
   * is returned, not thrown. `event` ("version <id> <version>", "restore <id> <version>") goes in
   * an Mdquill-Event trailer: the project's history tells these commits from the work ones.
   */
  async function commit(d, message, tag, extra = [], event = '') {
    if (!gitReady(d)) return null;
    const repo = d.git.repo;
    const rec = project.recordFor(d.root, d.rel);
    const rels = [d.ctx.filePath, path.join(d.root, project.recordRel(rec.id)), ...extra].map((p) => posix(path.relative(repo, fs.realpathSync.native(p))));
    const full = event ? `${message}\n\nMdquill-Event: ${event}` : message;
    try {
      const id = await git.commitPaths(repo, rels, full);
      if (tag) await git.tag(repo, tag, message, id);
      return null;
    } catch (e) {
      return new VersionError('GIT', lang(), { message: String(e.stderr || e.message).split('\n')[0] }).message;
    }
  }

  const eventOf = (d, version, kind = 'version') => `${kind} ${project.recordFor(d.root, d.rel)?.id || ''} ${version}`;

  /**
   * The tag for a new version. Taken by a version a restore annulled (the number is used again):
   * that tag stays, as a trace, and the new one is "<tag>-2", "-3"…; taken otherwise: TAG_EXISTS.
   */
  async function freeTag(d, tag) {
    if (!(await git.hasTag(d.git.repo, tag))) return tag;
    if (!list(d.record?.extra?.annulled).some((a) => metaText(a.tag) === tag)) fail('TAG_EXISTS', { tag }, 'version');
    let n = 2;
    while (await git.hasTag(d.git.repo, `${tag}-${n}`)) n++;
    return `${tag}-${n}`;
  }

  /** The cartiglio fields as they were at `entry`: {status, approver, version, date, history}. */
  function stateAt(d, entry) {
    const history = historyAt(d.history, entry);
    const row = history[0] || {};
    return {
      // the approver then: of that version, else of the last approval before it
      status: metaText(entry.status) || 'draft', approver: metaText(entry.approver) || metaText(history.find((r) => metaText(r.approver))?.approver),
      version: metaText(entry.version), date: metaText(entry.date) || metaText(row.date), history,
    };
  }

  const checkWritable = (d) => {
    if (d.ctx.dirty) fail('DIRTY');
    if (d.shadowed.length) fail('SHADOWED', { keys: d.shadowed.join(', ') });
  };
  const needFile = (ctx) => { if (!ctx?.filePath) fail('UNSAVED'); };
  const label = (key) => statusLabel(key, lang());
  const subject = (d, version, note) => `${d.code || path.basename(d.ctx.filePath)} v${version}${note ? `: ${note}` : ''}`;

  async function stateOf(d) {
    const versions = [];
    for (const v of d.versions) {
      versions.push({ version: metaText(v.version), date: metaText(v.date), status: metaText(v.status), approver: metaText(v.approver),
                      note: metaText(v.note), tag: metaText(v.tag), canCompare: await hasBlob(d, metaText(v.blob)) });
    }
    let changes = null;
    if (versions[0]?.canCompare) {
      try { changes = countChangedLines(await blobText(d, d.versions[0]), d.ctx.content ?? d.text); } catch { /* left unknown */ }
    }
    const key = d.key || 'draft';
    const actions = actionsFrom(key, lang());
    return {
      saved: true, project: d.project,
      status: key, statusText: d.key ? label(d.key) : d.statusText, custom: d.key === null,
      version: d.last || null, working: d.changed, changed: d.changed, changes,
      revertsOnEdit: revertsOnEdit(key) && !d.shadowed.length, baseBlob: d.project ? d.base : '',
      git: { available: d.git.available, repo: !!d.git.repo, trusted: d.git.trusted },
      canCompare: versions.some((v) => v.canCompare),
      history: d.history.map((h) => Object.fromEntries(Object.entries(h).map(([k, v]) => [k, metaText(v)]))),
      versions, actions, next: actions[0] || null,
      proposed: { version: nextMajor(d.last), minor: nextMinor(d.last), major: nextMajor(d.last), approver: d.approver },
      people: { owner: person(d, 'owner'), approver: person(d, 'approver') },
      shadowed: d.shadowed,
    };
  }

  const blank = () => {
    const actions = [];
    return {
      saved: false, project: false, status: 'draft', statusText: label('draft'), custom: false, version: null, working: true,
      changed: true, changes: null, revertsOnEdit: false, baseBlob: '', git: { available: false, repo: false, trusted: false },
      canCompare: false, history: [], versions: [], actions, next: null, proposed: { version: '1.0', minor: '0.1', major: '1.0', approver: '' },
      people: null, shadowed: [],
    };
  };

  /**
   * After the document was saved: an approved document (or one in review) that changed since its
   * last version goes back to draft; `before` is the text on disk before the save. Returns {changed, content}: content is the new text of a lone
   * document, whose front matter was rewritten on disk.
   */
  async function afterSave(ctx, before = null) {
    if (!ctx?.filePath) return { changed: false, content: null };
    const d = await read({ ...ctx, dirty: false });
    if (!d.key || !revertsOnEdit(d.key) || d.shadowed.length) return { changed: false, content: null };
    // with a stored version, compare with it; without, with the text before this save
    const edited = d.base ? d.changed
      : before !== null && (d.project ? before !== d.text : bodyOf(before) !== bodyOf(d.text));
    if (!edited) return { changed: false, content: null };
    return { changed: true, content: write(d, { status: 'draft' }) };
  }

  return {
    afterSave,

    /**
     * Whether the text (ctx.content, else the file) changed since the last version: the PDF then
     * prints that version as a working copy. Reads only; a document without a file is a working copy.
     */
    async working(ctx) {
      if (!ctx?.filePath) return true;
      try {
        const d = await read(ctx);
        return d.changed || (typeof ctx.content === 'string' && ctx.content !== d.text);
      } catch { return false; }
    },

    /** What the toolbar shows; also applies the "back to draft" rule to changes made outside the app. */
    async state(ctx) {
      if (!ctx?.filePath) return blank();
      let d = await read(ctx);
      let content = null;
      if (d.key && revertsOnEdit(d.key) && d.base && d.changed && !d.shadowed.length) {
        content = write(d, { status: 'draft' });
        d = await read(content === null ? ctx : { ...ctx, content });
      }
      const s = await stateOf(d);
      if (content !== null) s.content = content;
      return s;
    },

    /**
     * Saves the document as the next minor version; owner and approver, when given, are set on the
     * document (see peopleChange). Returns {state, content?, warning?}.
     */
    async save(ctx, { note = '', owner, approver } = {}) {
      needFile(ctx);
      const d = await read(ctx);
      checkWritable(d);
      if (!d.changed) fail('UNCHANGED', { version: d.last });
      const people = peopleChange(d, { owner, approver });
      const version = nextMinor(d.last);
      const date = today(now());
      const key = d.key && !revertsOnEdit(d.key) ? d.key : 'draft';
      const stored = d.key === null ? d.statusText : key;
      const row = historyRow({ version, date, status: stored, owner: ownerAfter(d, people), note });
      const content = write(d, {
        status: d.key !== key || d.statusText !== key ? stored : null, people,
        cartiglio: { version, date, history: [row, ...d.history], ...(d.project ? {} : { hash: d.blob }) },
        version: d.project ? { version, date, status: key, blob: d.blob, ...(note ? { note: String(note).trim() } : {}) } : null,
      });
      const warning = d.project ? await commit(d, subject(d, version, note), '', [], eventOf(d, version)) : null;
      return this.result(ctx, content, warning);
    },

    /** Moves the document to another state; approving also saves a new version. */
    async transition(ctx, { to, approver = '', owner, version = '', note = '' } = {}) {
      needFile(ctx);
      const d = await read(ctx);
      const from = d.key || 'draft';
      if (!allowedTransitions(from).includes(to)) fail('TRANSITION', { from: d.key ? label(d.key) : d.statusText, to: label(to) });
      if (d.shadowed.length) fail('SHADOWED', { keys: d.shadowed.join(', ') });
      const date = today(now());
      let content = null;
      let warning = null;
      if (to === 'approved') {
        checkWritable(d);
        const who = String(approver || d.approver).trim();
        if (!who) fail('APPROVER', {}, 'approver');
        const v = version ? checkNewVersion(version, d.last, lang()) : nextMajor(d.last);
        const people = peopleChange(d, { owner, approver: who });
        const tag = gitReady(d) ? await freeTag(d, tagName(d.code || d.record?.id, v)) : '';
        const row = historyRow({ version: v, date, status: 'approved', owner: ownerAfter(d, people), approver: who, note });
        content = write(d, {
          status: 'approved', people,
          cartiglio: { version: v, date, history: [row, ...d.history], ...(d.project ? {} : { hash: d.blob }) },
          version: d.project ? { version: v, date, status: 'approved', blob: d.blob, approver: who, ...(note ? { note: String(note).trim() } : {}), ...(tag ? { tag } : {}) } : null,
        });
        if (d.project) {
          // the archived PDF is made from what was just written (approved, new version) and goes in the same commit
          let extra = [];
          if (archive) {
            try {
              const file = await archive({ filePath: d.ctx.filePath, root: d.root, id: project.recordFor(d.root, d.rel).id, version: v });
              if (file && fs.existsSync(file)) extra = [file];
            } catch (e) {
              warning = new VersionError('ARCHIVE', lang(), { message: String(e.message).split('\n')[0] }).message;
            }
          }
          const gitWarning = await commit(d, subject(d, v, note || label('approved')), tag, extra, eventOf(d, v));
          warning = [warning, gitWarning].filter(Boolean).join('\n') || null;
        }
      } else if (to === 'obsolete') {
        const row = historyRow({ version: d.last, date, status: 'obsolete', owner: d.owner, note });
        content = write(d, { status: 'obsolete', cartiglio: { date, history: [row, ...d.history] } });
      } else if (to === 'review' && d.changed) {
        // what goes to review is a version: with changes since the last one, it is saved as the
        // next minor (otherwise the "back to draft" rule would see the review as already edited)
        checkWritable(d);
        const v = nextMinor(d.last);
        const row = historyRow({ version: v, date, status: 'review', owner: d.owner, note });
        content = write(d, {
          status: 'review',
          cartiglio: { version: v, date, history: [row, ...d.history], ...(d.project ? {} : { hash: d.blob }) },
          version: d.project ? { version: v, date, status: 'review', blob: d.blob, ...(note ? { note: String(note).trim() } : {}) } : null,
        });
        if (d.project) warning = await commit(d, subject(d, v, note || label('review')), '', [], eventOf(d, v));
      } else {
        content = write(d, { status: to });
      }
      return this.result(ctx, content, warning);
    },

    /** Content of a version and the current one, to compare. Needs git. */
    async diff(ctx, version) {
      needFile(ctx);
      const d = await read(ctx);
      const entry = findVersion(d, version);
      return { version: metaText(entry.version), old: await blobText(d, entry), cur: ctx.content ?? d.text };
    },

    /**
     * The content of a version and the document as it was then, for a window that shows it read
     * only (and its PDF). Needs git. Returns {content, version, status, date, approver, note,
     * history, current, versions: [numbers, newest first], list: [{version, status, date, note}],
     * archived: path of its PDF or null}.
     */
    async version(ctx, version) {
      needFile(ctx);
      const d = await read(ctx);
      const entry = findVersion(d, version);
      const content = await blobText(d, entry);
      const at = stateAt(d, entry);
      const pdf = path.join(d.root, project.archiveRel(d.record?.id || '', at.version));
      return {
        content, ...at, approvedBy: metaText(entry.approver), note: metaText(entry.note), current: d.last || null,
        versions: d.versions.map((v) => metaText(v.version)),
        list: d.versions.map((v) => ({ version: metaText(v.version), status: metaText(v.status), date: metaText(v.date), note: metaText(v.note) })),
        archived: at.status === 'approved' && d.record && fs.existsSync(pdf) ? pdf : null,
      };
    },

    /**
     * Takes the document back to a version, for good: the file gets its content (changes since
     * the last version are lost), the later versions leave the record (into `annulled`) and status,
     * approver and cartiglio are those of that version again, so numbering goes on from it. The PDF
     * archived for an annulled approval moves to archive/<id>/annullate/. Needs git; one commit.
     * Returns {state, content, version, annulled: [numbers]}.
     */
    async restore(ctx, version) {
      needFile(ctx);
      const d = await read(ctx);
      if (ctx.dirty) fail('DIRTY');
      if (d.shadowed.length) fail('SHADOWED', { keys: d.shadowed.join(', ') });
      const entry = findVersion(d, version);
      const old = await blobText(d, entry);          // NO_GIT without a trusted repository
      const raw = list(d.record?.extra?.versions);
      const idx = raw.findIndex((v) => metaText(v.version) === metaText(entry.version));
      const removed = raw.slice(0, idx);
      if (!removed.length && !d.changed) return { ...(await this.result(ctx, null, null)), content: d.text, version: metaText(entry.version), annulled: [] };
      const at = stateAt(d, entry);
      const removedRows = d.history.slice(0, d.history.length - at.history.length);
      const restored = now().toISOString();
      const to = at.version;
      const key = (e) => `${metaText(e.version)}|${statusKey(metaText(e.status))}|${metaText(e.date)}`;
      const gone = new Set(removed.map(key));
      const annulled = [
        ...removed.map((v) => ({ version: metaText(v.version), status: metaText(v.status), date: metaText(v.date),
                                 ...(v.blob ? { blob: metaText(v.blob) } : {}), ...(v.tag ? { tag: metaText(v.tag) } : {}), to, restored })),
        ...removedRows.filter((r) => !gone.has(key(r))).map((r) => ({ version: metaText(r.version), status: metaText(r.status), date: metaText(r.date), to, restored })),
      ];

      fs.writeFileSync(ctx.filePath, old);
      // archived PDFs of annulled approvals: kept, out of the way
      const id = d.record.id;
      const archiveDir = path.join(d.root, path.dirname(project.archiveRel(id, 'x')));
      let movedPdf = false;
      for (const v of removed) {
        const src = path.join(d.root, project.archiveRel(id, metaText(v.version)));
        if (!fs.existsSync(src)) continue;
        const dir = path.join(archiveDir, 'annullate');
        fs.mkdirSync(dir, { recursive: true });
        const base = `${path.basename(src, '.pdf')}-${metaText(v.date) || today(now())}`;
        let dst = path.join(dir, `${base}.pdf`);
        for (let n = 2; fs.existsSync(dst); n++) dst = path.join(dir, `${base}-${n}.pdf`);
        fs.renameSync(src, dst);
        movedPdf = true;
      }
      project.updateRecord(d.root, d.rel, (rec) => {
        rec.extra.versions = raw.slice(idx);
        rec.extra.annulled = [...annulled, ...list(rec.extra.annulled)];
        rec.doc.status = at.status;
        if (at.approver) rec.doc.approver = at.approver; else delete rec.doc.approver;
        const c = isMap(rec.meta.cartiglio) ? rec.meta.cartiglio : {};
        rec.meta.cartiglio = { ...c, version: at.version, date: at.date, history: at.history };
        rec.meta.version = at.version;
      });
      const numbers = removed.map((v) => metaText(v.version));
      const warning = await commit(d, `${d.code || path.basename(ctx.filePath)} ${restoreSubject(to, [...numbers].reverse(), lang())}`, '',
        movedPdf ? [archiveDir] : [], eventOf(d, to, 'restore'));
      return { ...(await this.result({ ...ctx, content: old, dirty: false }, null, warning)), content: old, version: to, annulled: numbers };
    },

    /** @private the answer of an operation: the new state, the new text of a lone document. */
    async result(ctx, content, warning) {
      const state = await stateOf(await read(content === null ? ctx : { ...ctx, content, dirty: false }));
      return { state, version: state.version, ...(content !== null ? { content } : {}), ...(warning ? { warning } : {}) };
    },
  };
}
