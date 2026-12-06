// Versions and approval states of a document: the rules only, no files and no git (those are in
// main/versions.js). Shared so that the tests and, if useful, the renderer can use them.
//
// States: draft → review → approved → obsolete, with "back to draft" from review and
// "reactivate" from obsolete. Editing an approved document (or one in review) brings it back to
// draft; its version becomes "working" until the next version is saved.
// Numbers are major.minor: saving a version raises the minor (0.1, 0.2, 1.1…), approving proposes
// the next major (1.0, 2.0…). The status is kept as its label (it is printed in the cartiglio);
// statusKey() reads labels of either language, the keys themselves and nothing else.
import { dump, load, FAILSAFE_SCHEMA } from 'js-yaml';
import { splitFrontMatter } from './frontmatter.js';

export const STATUSES = ['draft', 'review', 'approved', 'obsolete'];

const STATUS_LABELS = {
  it: { draft: 'Bozza', review: 'In revisione', approved: 'Approvato', obsolete: 'Obsoleto' },
  en: { draft: 'Draft', review: 'In review', approved: 'Approved', obsolete: 'Obsolete' },
};

// the action that leads to each state, from a given state
const ACTION_LABELS = {
  it: { review: 'Invia in revisione', approved: 'Approva', obsolete: 'Rendi obsoleto', draft: 'Rimanda in bozza', reactivate: 'Riattiva' },
  en: { review: 'Send for review', approved: 'Approve', obsolete: 'Mark obsolete', draft: 'Back to draft', reactivate: 'Reactivate' },
};

const MESSAGES = {
  it: {
    UNSAVED: 'Salva il documento prima.',
    DIRTY: 'Ci sono modifiche non salvate: salva il documento prima.',
    UNCHANGED: 'Nessuna modifica dall’ultima versione ({version}).',
    TRANSITION: 'Da «{from}» non si può passare a «{to}».',
    APPROVER: 'Indica chi approva.',
    VERSION: 'Versione non valida: usa major.minor, ad esempio 2.0.',
    VERSION_LOW: 'La versione deve essere successiva alla {last}.',
    SHADOWED: 'Stato e versione sono scritti nel front matter ({keys}): spostali nel progetto con «Sposta nel progetto».',
    NO_GIT: 'Serve un repository git attendibile.',
    NO_OBJECT: 'Il contenuto della versione {version} non è nel repository.',
    NO_VERSION: 'Versione {version} non trovata.',
    TAG_EXISTS: 'Il tag {tag} esiste già.',
    GIT: 'Git: {message}',
    ARCHIVE: 'La versione è approvata, ma il PDF non è stato archiviato: {message}',
  },
  en: {
    UNSAVED: 'Save the document first.',
    DIRTY: 'There are unsaved changes: save the document first.',
    UNCHANGED: 'No changes since the last version ({version}).',
    TRANSITION: 'A document cannot go from “{from}” to “{to}”.',
    APPROVER: 'Say who approves.',
    VERSION: 'Not a valid version: use major.minor, for example 2.0.',
    VERSION_LOW: 'The version must come after {last}.',
    SHADOWED: 'Status and version are written in the front matter ({keys}): move them to the project with “Move to project”.',
    NO_GIT: 'This needs a trusted git repository.',
    NO_OBJECT: 'The content of version {version} is not in the repository.',
    NO_VERSION: 'Version {version} not found.',
    TAG_EXISTS: 'Tag {tag} already exists.',
    GIT: 'Git: {message}',
    ARCHIVE: 'The version is approved, but its PDF could not be archived: {message}',
  },
};

const pick = (table, lang) => table[lang] || table.en;

/** A user-facing error with a code (and the form field it belongs to, if any). */
export class VersionError extends Error {
  constructor(code, lang = 'en', data = {}, key = null) {
    const text = pick(MESSAGES, lang)[code] || code;
    super(text.replace(/\{(\w+)\}/g, (_, k) => (data[k] ?? '')));
    this.code = code;
    this.key = key;
  }
}

const norm = (s) => String(s ?? '').trim().toLocaleLowerCase('en');

/** The state key of a status text: "" → draft, a known label or key → its key, otherwise null. */
export function statusKey(text) {
  const s = norm(text);
  if (!s) return 'draft';
  if (STATUSES.includes(s)) return s;
  for (const labels of Object.values(STATUS_LABELS)) {
    for (const [k, v] of Object.entries(labels)) if (norm(v) === s) return k;
  }
  return null;
}

export const statusLabel = (key, lang = 'en') => pick(STATUS_LABELS, lang)[key] || key;

/**
 * What to show for a stored status: a state (its key, or a label of any language, as older files
 * have it) in the given language; anything else as it is; "" stays "".
 */
export function statusDisplay(value, lang = 'en') {
  const s = String(value ?? '').trim();
  if (!s) return '';
  const key = statusKey(s);
  return key ? statusLabel(key, lang) : s;
}

export const TRANSITIONS = { draft: ['review'], review: ['approved', 'draft'], approved: ['obsolete'], obsolete: ['draft'] };

/** The states a document can go to from `key` (an unknown status counts as draft). */
export const allowedTransitions = (key) => TRANSITIONS[key] || TRANSITIONS.draft;

/** The actions offered from a state, the usual next step first: [{to, label}]. */
export function actionsFrom(key, lang = 'en') {
  const labels = pick(ACTION_LABELS, lang);
  return allowedTransitions(key).map((to) => ({ to, action: to, label: key === 'obsolete' && to === 'draft' ? labels.reactivate : labels[to] }));
}

/** Editing a document in these states brings it back to draft. */
export const revertsOnEdit = (key) => key === 'approved' || key === 'review';

// ------------------------------------------------------------------------------------- numbers

/** [major, minor] of "1.2" (also "v1.2" and "1"), or null. */
export function parseVersion(text) {
  const m = /^v?(\d{1,6})(?:\.(\d{1,6}))?$/i.exec(String(text ?? '').trim());
  return m ? [Number(m[1]), Number(m[2] || 0)] : null;
}

export const formatVersion = ([major, minor]) => `${major}.${minor}`;

/** <0, 0, >0 like a sort comparator; unparsable versions come first. */
export function compareVersions(a, b) {
  const x = parseVersion(a);
  const y = parseVersion(b);
  if (!x || !y) return (x ? 1 : 0) - (y ? 1 : 0);
  return x[0] - y[0] || x[1] - y[1];
}

/** The version after saving one: "" → 0.1, 1.2 → 1.3. An unparsable last version gives 0.1. */
export function nextMinor(last) {
  const v = parseVersion(last);
  return v ? formatVersion([v[0], v[1] + 1]) : '0.1';
}

/** The version proposed on approval: "" or 0.x → 1.0, 1.3 → 2.0. */
export function nextMajor(last) {
  const v = parseVersion(last);
  return v ? formatVersion([v[0] + 1, 0]) : '1.0';
}

/** Checks a version chosen by hand; returns it normalised ("v2" → "2.0") or throws VersionError. */
export function checkNewVersion(candidate, last, lang = 'en') {
  const v = parseVersion(candidate);
  if (!v) throw new VersionError('VERSION', lang, {}, 'version');
  if (parseVersion(last) && compareVersions(formatVersion(v), last) <= 0) throw new VersionError('VERSION_LOW', lang, { last }, 'version');
  return formatVersion(v);
}

// ------------------------------------------------------------------------------------- history

/** Today as YYYY-MM-DD in local time. */
export function today(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** A row of cartiglio.history without empty fields. */
export function historyRow({ version, date, status, owner, approver, note }) {
  const row = {};
  for (const [k, v] of Object.entries({ version, date, status, owner, approver, note })) {
    const s = String(v ?? '').trim();
    if (s) row[k] = s;
  }
  return row;
}

/**
 * The rows of a history (newest first) as they were when `entry` ({version, status}) was saved:
 * from its row on. Without a row for it, the rows of that version and earlier ones.
 */
export function historyAt(history, entry) {
  const rows = Array.isArray(history) ? history : [];
  const v = String(entry?.version ?? '');
  const key = statusKey(String(entry?.status ?? ''));
  const i = rows.findIndex((r) => String(r?.version ?? '') === v && statusKey(String(r?.status ?? '')) === key);
  if (i >= 0) return rows.slice(i);
  return rows.filter((r) => compareVersions(String(r?.version ?? ''), v) <= 0);
}

const RESTORE_SUBJECT = {
  it: { one: 'ripristinata v{version}', more: 'ripristinata v{version}, annullate {list}' },
  en: { one: 'restored v{version}', more: 'restored v{version}, annulled {list}' },
};

/** What a restore commit says after the document's code: "restored v1.1, annulled v1.2, v2.0". */
export function restoreSubject(version, annulled, lang = 'en') {
  const t = pick(RESTORE_SUBJECT, lang);
  const list = [...new Set(annulled.map((v) => `v${v}`))].join(', ');
  return (list ? t.more : t.one).replace('{version}', version).replace('{list}', list);
}

/** The git tag of a version: "<code or id>/v<version>", with what git refuses in a tag replaced. */
export function tagName(code, version) {
  const base = String(code || 'doc').normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9._-]+/g, '-').replace(/\.{2,}/g, '.').replace(/^[-.]+|[-.]+$/g, '').replace(/\.lock$/i, '') || 'doc';
  return `${base}/v${version}`;
}

// ------------------------------------------------------------------------------------- changes

/** Lines added plus lines removed between two texts (a line diff, as "+N" in the toolbar). */
export function countChangedLines(a, b) {
  const x = String(a ?? '').replace(/\r\n/g, '\n').split('\n');
  const y = String(b ?? '').replace(/\r\n/g, '\n').split('\n');
  let s = 0;
  while (s < x.length && s < y.length && x[s] === y[s]) s++;
  let ex = x.length;
  let ey = y.length;
  while (ex > s && ey > s && x[ex - 1] === y[ey - 1]) { ex--; ey--; }
  const n = ex - s;
  const m = ey - s;
  if (!n || !m) return n + m;
  if (n * m > 4_000_000) return n + m;            // too big for the table: count every line as changed
  // longest common subsequence, one row at a time
  let prev = new Int32Array(m + 1);
  let cur = new Int32Array(m + 1);
  for (let i = 1; i <= n; i++) {
    const xi = x[s + i - 1];
    for (let j = 1; j <= m; j++) cur[j] = xi === y[s + j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]);
    [prev, cur] = [cur, prev];
  }
  return n + m - 2 * prev[m];
}

// ------------------------------------------------------------------------------- front matter

const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * Changes the front matter of `text` with `mutate(meta)` (a plain object it may change in place)
 * and returns the new text; the body is left as it is. A document without front matter gets one.
 * Throws if the front matter is not valid YAML (nothing would be safe to rewrite).
 */
export function editFrontMatter(text, mutate) {
  const src = String(text ?? '').replace(/^﻿/, '');
  const { yaml, body } = splitFrontMatter(src);
  let meta = {};
  if (yaml !== null) {
    const v = load(yaml, { schema: FAILSAFE_SCHEMA });
    if (isMap(v)) meta = v;
  }
  mutate(meta);
  const nl = /\r\n/.test(src) ? '\r\n' : '\n';
  const out = dump(meta, { schema: FAILSAFE_SCHEMA, lineWidth: -1, noRefs: true }).trimEnd().split('\n').join(nl);
  return `---${nl}${Object.keys(meta).length ? out + nl : ''}---${nl}${body}`;
}

/** The body of a document (what follows the front matter): what a lone document's hash covers. */
export const bodyOf = (text) => splitFrontMatter(String(text ?? '')).body;
