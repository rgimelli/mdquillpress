// YAML front matter: `---` on the first line, closed by `---` or `...`.
// Every scalar is read as a string (failsafe schema), so `version: 1.0` stays "1.0";
// use asBool() for flags such as `toc: false`.
import { load, FAILSAFE_SCHEMA } from 'js-yaml';

export function splitFrontMatter(text) {
  const src = text.replace(/^﻿/, '');
  const m = src.match(/^---[ \t]*\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/);
  if (!m) return { yaml: null, body: src, lineOffset: 0 };
  const lineOffset = m[0].split('\n').length - (m[0].endsWith('\n') ? 1 : 0);
  return { yaml: m[1], body: src.slice(m[0].length), lineOffset };
}

export function parseFrontMatter(text) {
  const { yaml, body, lineOffset } = splitFrontMatter(text);
  let meta = {};
  let error = null;
  if (yaml !== null) {
    try {
      const v = load(yaml, { schema: FAILSAFE_SCHEMA });
      if (v && typeof v === 'object' && !Array.isArray(v)) meta = v;
    } catch (e) {
      error = e.message.split('\n')[0];
    }
  }
  return { meta, body, lineOffset, error };
}

export function asBool(v, fallback) {
  if (v === undefined || v === null || v === '') return fallback;
  if (typeof v === 'boolean') return v;
  const s = String(v).trim().toLowerCase();
  if (['false', 'no', 'off', '0'].includes(s)) return false;
  if (['true', 'yes', 'on', '1'].includes(s)) return true;
  return fallback;
}

/** Plain text for a metadata value: lists are joined, mappings give "". */
export function metaText(v) {
  if (v === undefined || v === null) return '';
  if (Array.isArray(v)) return v.map(metaText).filter(Boolean).join(', ');
  if (typeof v === 'object') return '';
  return String(v);
}
