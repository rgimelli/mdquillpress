// What a synchronization can merge by itself, and how a conflicted text file is shown to the
// user. No Electron and no git here: the tests give it texts.
//
// A document's record (.mdquill/meta/<id>.yml) changes on both sides whenever two people save or
// approve versions of the same document; git sees two edits of the same lines. The record is a
// structure, so it merges as one (decision S9):
//   - a key changed on one side only takes that side;
//   - `versions` and `meta.cartiglio.history` are lists of events: the entries of both sides are
//     kept (an entry is the same on both sides when version, status and date match), newest first;
//   - `annulled` lists the versions a restore took away (main/versions.js): it is merged the same
//     way, and every event it names leaves the merged `versions` and history, so a version one
//     side annulled does not come back from the other side's copy;
//   - the fields that repeat the newest event (doc.status, doc.approver, cartiglio version and
//     date, meta.version) follow the newest entry of the merged history when the two sides
//     disagree, or when an annulled event was taken out;
//   - `hash` is only a hint to find a moved file: ours is kept;
//   - anything else changed differently on both sides is a conflict left to the user.
import { load, dump, FAILSAFE_SCHEMA } from 'js-yaml';
import { compareVersions, statusKey } from '../shared/versions.js';

const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const RANK = { draft: 0, review: 1, approved: 2, obsolete: 3 };

function parse(text) {
  if (text === null || text === undefined) return null;
  const v = load(String(text), { schema: FAILSAFE_SCHEMA });
  return isMap(v) ? v : {};
}

/** Newest first: by version, then by date, then by how far along the approval it is. */
function newestFirst(a, b) {
  return compareVersions(b.version, a.version) || String(b.date ?? '').localeCompare(String(a.date ?? ''))
    || (RANK[statusKey(String(b.status ?? ''))] ?? 0) - (RANK[statusKey(String(a.status ?? ''))] ?? 0);
}

const eventKey = (e) => JSON.stringify([String(e?.version ?? ''), String(e?.status ?? ''), String(e?.date ?? '')]);
const annulledKey = (e) => JSON.stringify([String(e?.version ?? ''), String(e?.status ?? ''), String(e?.date ?? ''), String(e?.blob ?? ''), String(e?.restored ?? '')]);
// the same event, whatever language its status is written in
const sameEvent = (a, e) => String(a.version ?? '') === String(e.version ?? '') && String(a.date ?? '') === String(e.date ?? '')
  && (statusKey(String(a.status ?? '')) || String(a.status ?? '')) === (statusKey(String(e.status ?? '')) || String(e.status ?? ''));

/** Union of two lists of events (only a restore removes one); null when an event differs on the two sides. */
function mergeEvents(base, ours, theirs, eventKey) {
  const b = new Map((Array.isArray(base) ? base : []).filter(isMap).map((e) => [eventKey(e), e]));
  const out = new Map();
  for (const e of (Array.isArray(ours) ? ours : []).filter(isMap)) out.set(eventKey(e), e);
  for (const e of (Array.isArray(theirs) ? theirs : []).filter(isMap)) {
    const k = eventKey(e);
    if (!out.has(k) || same(out.get(k), e)) { out.set(k, e); continue; }
    if (same(out.get(k), b.get(k))) out.set(k, e);       // changed by them only
    else if (!same(e, b.get(k))) return null;            // changed by both
  }
  return [...out.values()].sort(newestFirst);
}

const LISTS = new Map([['versions', eventKey], ['meta.cartiglio.history', eventKey], ['annulled', annulledKey]]);
const DERIVED = new Set(['doc.status', 'doc.approver', 'meta.cartiglio.version', 'meta.cartiglio.date', 'meta.version']);

function mergeMaps(base, ours, theirs, at, conflicts, derived) {
  const out = {};
  const keys = [...new Set([...Object.keys(ours || {}), ...Object.keys(theirs || {})])];
  for (const k of keys) {
    const p = at ? `${at}.${k}` : k;
    const b = base?.[k];
    const o = ours?.[k];
    const t = theirs?.[k];
    let v;
    if (same(o, t)) v = o;
    else if (same(o, b)) v = t;
    else if (same(t, b)) v = o;
    else if (LISTS.has(p)) {
      v = mergeEvents(b, o, t, LISTS.get(p));
      if (v === null) { conflicts.push(p); v = o; }
    } else if (isMap(o) && isMap(t)) v = mergeMaps(isMap(b) ? b : {}, o, t, p, conflicts, derived);
    else if (p === 'hash') v = o;
    else if (DERIVED.has(p)) { derived.push(p); v = o; }
    else { conflicts.push(p); v = o; }
    if (v !== undefined) out[k] = v;
  }
  return out;
}

/**
 * Takes the events `annulled` names out of `versions` and the cartiglio history. A version is
 * annulled when version, status and date match and, if both have one, the content (blob): a
 * version saved again with the same number the same day stays. A history row goes when it
 * matches and no remaining version does. Returns whether anything was taken out.
 */
function dropAnnulled(rec) {
  const ann = Array.isArray(rec.annulled) ? rec.annulled.filter(isMap) : [];
  if (!ann.length) return false;
  let dropped = false;
  if (Array.isArray(rec.versions)) {
    const kept = rec.versions.filter((v) => !(isMap(v) && ann.some((a) => sameEvent(a, v) && (!a.blob || !v.blob || a.blob === v.blob))));
    dropped ||= kept.length !== rec.versions.length;
    rec.versions = kept;
  }
  const history = rec.meta?.cartiglio?.history;
  if (Array.isArray(history)) {
    const live = Array.isArray(rec.versions) ? rec.versions.filter(isMap) : [];
    const kept = history.filter((r) => !(isMap(r) && ann.some((a) => sameEvent(a, r)) && !live.some((v) => sameEvent(v, r))));
    dropped ||= kept.length !== history.length;
    rec.meta.cartiglio.history = kept;
  }
  return dropped;
}

/**
 * Three-way merge of a record. Texts may be null (no such file on that side).
 * @returns {{text: string|null, conflicts: string[]}}  text null: not mergeable, conflicts says why
 */
export function mergeRecord(baseText, oursText, theirsText) {
  let base, ours, theirs;
  try { [base, ours, theirs] = [parse(baseText) || {}, parse(oursText), parse(theirsText)]; }
  catch { return { text: null, conflicts: ['yaml'] }; }
  if (!ours || !theirs) return { text: null, conflicts: ['deleted'] };
  const conflicts = [];
  const derived = [];
  const merged = mergeMaps(base, ours, theirs, '', conflicts, derived);
  if (dropAnnulled(merged)) {
    merged.doc = isMap(merged.doc) ? merged.doc : {};
    for (const p of DERIVED) if (!derived.includes(p)) derived.push(p);
  }
  if (derived.length) {
    const newest = merged.meta?.cartiglio?.history?.[0];
    if (!isMap(newest)) conflicts.push(...derived);
    else {
      const key = statusKey(String(newest.status ?? ''));
      for (const p of derived) {
        if (p === 'doc.status') merged.doc.status = key || newest.status;
        else if (p === 'doc.approver') { if (newest.approver) merged.doc.approver = newest.approver; else delete merged.doc.approver; }
        else if (p === 'meta.cartiglio.version' && newest.version) merged.meta.cartiglio.version = newest.version;
        else if (p === 'meta.cartiglio.date' && newest.date) merged.meta.cartiglio.date = newest.date;
        else if (p === 'meta.version' && newest.version) merged.meta.version = newest.version;
      }
    }
  }
  if (conflicts.length) return { text: null, conflicts };
  return { text: dump(merged, { schema: FAILSAFE_SCHEMA, lineWidth: -1, noRefs: true }), conflicts: [] };
}

/** Whether the bytes look like text (UTF-8 without NUL bytes). */
export function isText(buf) {
  if (!buf) return true;
  if (buf.includes(0)) return false;
  try { new TextDecoder('utf-8', { fatal: true }).decode(buf); return true; } catch { return false; }
}

/**
 * A file git left with conflict markers, as blocks: {text} common to both sides, or {ours, theirs}.
 * Marker lines are exactly seven characters (git's default) at the start of a line. A file
 * without a well-formed block is one block of each side whole (null when that cannot be read).
 */
export function conflictBlocks(text) {
  const lines = String(text).split(/(?<=\n)/);
  const blocks = [];
  let common = '';
  let i = 0;
  while (i < lines.length) {
    if (!/^<{7}(?:[ \r\n]|$)/.test(lines[i])) { common += lines[i++]; continue; }
    let j = i + 1;
    let ours = '';
    while (j < lines.length && !/^={7}\r?\n?$/.test(lines[j])) ours += lines[j++];
    let k = j + 1;
    let theirs = '';
    while (k < lines.length && !/^>{7}(?:[ \r\n]|$)/.test(lines[k])) theirs += lines[k++];
    if (j >= lines.length || k >= lines.length) return null;   // a marker without its end
    if (common) blocks.push({ text: common });
    common = '';
    blocks.push({ ours, theirs });
    i = k + 1;
  }
  if (common) blocks.push({ text: common });
  return blocks.some((b) => 'ours' in b) ? blocks : null;
}

/** The text of resolved blocks: choices[i] is 'ours', 'theirs' or 'both' for the i-th conflict block. */
export function joinBlocks(blocks, choices) {
  let n = 0;
  return blocks.map((b) => {
    if ('text' in b) return b.text;
    const c = choices[n++];
    if (c === 'ours') return b.ours;
    if (c === 'theirs') return b.theirs;
    if (c === 'both') return b.ours + (b.ours && !b.ours.endsWith('\n') ? '\n' : '') + b.theirs;
    throw new Error(`Block ${n} not resolved`);
  }).join('');
}
