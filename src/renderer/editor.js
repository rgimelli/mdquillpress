// CodeMirror 6 editor for Markdown, with the formatting commands used by toolbar and menu.
import { EditorView, keymap, lineNumbers, highlightActiveLineGutter, highlightSpecialChars, drawSelection,
         dropCursor, rectangularSelection, crosshairCursor, highlightActiveLine } from '@codemirror/view';
import { EditorState, Compartment, EditorSelection } from '@codemirror/state';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { languages } from '@codemirror/language-data';
import { syntaxHighlighting, HighlightStyle, bracketMatching, foldGutter, indentOnInput, foldKeymap } from '@codemirror/language';
import { searchKeymap, highlightSelectionMatches, openSearchPanel, search } from '@codemirror/search';
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { tags } from '@lezer/highlight';
import { pasteURLAsLink } from '@codemirror/lang-markdown';
import { yamlFrontmatter } from '@codemirror/lang-yaml';

const mdHighlight = HighlightStyle.define([
  { tag: tags.heading1, class: 'cm-h cm-h1' }, { tag: tags.heading2, class: 'cm-h cm-h2' },
  { tag: tags.heading3, class: 'cm-h cm-h3' }, { tag: [tags.heading4, tags.heading5, tags.heading6], class: 'cm-h' },
  { tag: tags.strong, class: 'cm-strong' }, { tag: tags.emphasis, class: 'cm-em' },
  { tag: tags.strikethrough, class: 'cm-strike' }, { tag: tags.link, class: 'cm-link' }, { tag: tags.url, class: 'cm-url' },
  { tag: tags.monospace, class: 'cm-mono' }, { tag: tags.quote, class: 'cm-quote' },
  { tag: [tags.processingInstruction, tags.contentSeparator], class: 'cm-mark' }, { tag: tags.list, class: 'cm-list' },
  { tag: tags.meta, class: 'cm-meta' }, { tag: tags.comment, class: 'cm-comment' },
  { tag: [tags.keyword, tags.operatorKeyword, tags.modifier], class: 'cm-kw' },
  { tag: [tags.string, tags.special(tags.string), tags.regexp], class: 'cm-str' },
  { tag: [tags.number, tags.bool, tags.null, tags.atom], class: 'cm-num' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], class: 'cm-fn' },
  { tag: [tags.typeName, tags.className, tags.namespace], class: 'cm-type' },
  { tag: [tags.propertyName, tags.attributeName], class: 'cm-prop' }, { tag: tags.tagName, class: 'cm-tag' },
  { tag: tags.invalid, class: 'cm-invalid' },
]);

export function createEditor(parent, { doc, onChange, onSelection, onScroll, onDropFiles, onPasteImages, settings, readOnly, keys }) {
  const wrap = new Compartment();
  const numbers = new Compartment();
  const ro = new Compartment();
  const fontSize = new Compartment();
  const fontTheme = (px) => EditorView.theme({ '&': { fontSize: `${px}px` } });
  // CodeMirror's own light/dark rules (search panel, buttons, tooltips) follow the app theme
  const dark = new Compartment();
  const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');

  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc,
      extensions: [
        numbers.of(settings.lineNumbers ? [lineNumbers(), foldGutter()] : []),
        highlightActiveLineGutter(), highlightSpecialChars(), history(), drawSelection(), dropCursor(),
        EditorState.allowMultipleSelections.of(true), indentOnInput(),
        syntaxHighlighting(mdHighlight), bracketMatching(), closeBrackets(),
        rectangularSelection(), crosshairCursor(), highlightActiveLine(), highlightSelectionMatches(),
        search({ top: true }),
        keymap.of([...(keys || []), ...closeBracketsKeymap, ...defaultKeymap, ...searchKeymap, ...historyKeymap,
                   ...foldKeymap, indentWithTab]),
        yamlFrontmatter({ content: markdown({ base: markdownLanguage, codeLanguages: languages }) }),
        pasteURLAsLink,
        wrap.of(settings.wrap ? EditorView.lineWrapping : []),
        ro.of(EditorState.readOnly.of(!!readOnly)),
        fontSize.of(fontTheme(settings.fontSize || 14)),
        dark.of(EditorView.darkTheme.of(darkQuery.matches)),
        EditorView.contentAttributes.of({ spellcheck: 'true', autocorrect: 'off', autocapitalize: 'off' }),
        EditorView.updateListener.of((u) => {
          if (u.docChanged) onChange?.(u);
          if (u.selectionSet || u.docChanged) onSelection?.(u.state);
        }),
        EditorView.domEventHandlers({
          scroll: () => onScroll?.(),
          drop: (e) => {
            if (!e.dataTransfer?.files?.length) return false;
            e.preventDefault();
            const pos = view.posAtCoords({ x: e.clientX, y: e.clientY }) ?? view.state.selection.main.head;
            onDropFiles?.([...e.dataTransfer.files], pos);
            return true;
          },
          // an image in the clipboard (a screenshot, an image copied from a page or a file copied
          // in the file manager); text with an image beside it (Word, a web page) pastes as text
          paste: (e) => {
            const cd = e.clipboardData;
            if (!onPasteImages || !cd || view.state.readOnly) return false;
            const images = [...cd.files].filter((f) => f.type.startsWith('image/'));
            if (!images.length || cd.getData('text/plain').trim()) return false;
            e.preventDefault();
            onPasteImages(images, view.state.selection.main);
            return true;
          },
        }),
      ],
    }),
  });

  darkQuery.addEventListener('change', (e) => view.dispatch({ effects: dark.reconfigure(EditorView.darkTheme.of(e.matches)) }));

  return {
    view,
    setWrap: (on) => view.dispatch({ effects: wrap.reconfigure(on ? EditorView.lineWrapping : []) }),
    setLineNumbers: (on) => view.dispatch({ effects: numbers.reconfigure(on ? [lineNumbers(), foldGutter()] : []) }),
    setReadOnly: (on) => view.dispatch({ effects: ro.reconfigure(EditorState.readOnly.of(on)) }),
    setFontSize: (px) => view.dispatch({ effects: fontSize.reconfigure(fontTheme(px)) }),
  };
}

// ------------------------------------------------------------------ formatting commands

/** Wrap or unwrap the selections with an inline marker (**, *, ~~, `). */
export function toggleInline(view, marker) {
  const { state } = view;
  const n = marker.length;
  view.dispatch(state.changeByRange((r) => {
    const text = state.sliceDoc(r.from, r.to);
    const before = state.sliceDoc(r.from - n, r.from);
    const after = state.sliceDoc(r.to, r.to + n);
    if (before === marker && after === marker) {
      return { changes: [{ from: r.from - n, to: r.from }, { from: r.to, to: r.to + n }],
               range: EditorSelection.range(r.from - n, r.to - n) };
    }
    if (text.length >= 2 * n && text.startsWith(marker) && text.endsWith(marker)) {
      return { changes: { from: r.from, to: r.to, insert: text.slice(n, -n) }, range: EditorSelection.range(r.from, r.to - 2 * n) };
    }
    if (r.empty) {
      const word = state.wordAt(r.head);
      if (word) {
        return { changes: [{ from: word.from, insert: marker }, { from: word.to, insert: marker }],
                 range: EditorSelection.cursor(r.head + n) };
      }
      return { changes: { from: r.from, insert: marker + marker }, range: EditorSelection.cursor(r.from + n) };
    }
    return { changes: [{ from: r.from, insert: marker }, { from: r.to, insert: marker }],
             range: EditorSelection.range(r.from + n, r.to + n) };
  }), { scrollIntoView: true, userEvent: 'input' });
  view.focus();
  return true;
}

function selectedLines(state) {
  const lines = new Set();
  for (const r of state.selection.ranges) {
    for (let l = state.doc.lineAt(r.from).number; l <= state.doc.lineAt(r.to).number; l++) lines.add(l);
  }
  return [...lines].sort((a, b) => a - b).map((n) => state.doc.line(n));
}

const LIST_RE = /^(\s*)(?:[-*+] \[[ xX]\] |[-*+] |\d+[.)] |> ?)?/;

/** Sets (or removes, when all lines already have it) a line prefix: "- ", "1. ", "- [ ] ", "> ". */
export function toggleLinePrefix(view, kind) {
  const { state } = view;
  const lines = selectedLines(state).filter((l, i, a) => a.length === 1 || l.text.trim());
  const has = (t) => ({
    bullet: /^\s*[-*+] (?!\[[ xX]\])/, numbered: /^\s*\d+[.)] /, task: /^\s*[-*+] \[[ xX]\] /, quote: /^\s*>/,
  }[kind].test(t));
  const all = lines.every((l) => has(l.text));
  let n = 0;
  const changes = lines.map((l) => {
    const m = l.text.match(LIST_RE);
    const indent = m[1];
    const oldLen = m[0].length;
    let prefix = '';
    if (!all) prefix = { bullet: '- ', numbered: `${++n}. `, task: '- [ ] ', quote: '> ' }[kind];
    return { from: l.from, to: l.from + oldLen, insert: indent + prefix };
  });
  view.dispatch({ changes, userEvent: 'input' });
  view.focus();
  return true;
}

export function setHeading(view, level) {
  const { state } = view;
  const changes = selectedLines(state).map((l) => {
    const m = l.text.match(/^(\s{0,3}#{1,6}\s+)?/);
    return { from: l.from, to: l.from + (m[0] || '').length, insert: level ? '#'.repeat(level) + ' ' : '' };
  });
  view.dispatch({ changes, userEvent: 'input' });
  view.focus();
  return true;
}

export function insertBlock(view, text, { selectFrom, selectTo } = {}) {
  const { state } = view;
  const r = state.selection.main;
  const line = state.doc.lineAt(r.from);
  const atStart = r.from === line.from;
  const prevBlank = line.number === 1 || !state.doc.line(Math.max(1, line.number - 1)).text.trim();
  let pre = '';
  if (!atStart) pre = '\n\n';
  else if (!prevBlank && line.text.trim() === '' && line.number > 1) pre = '\n';
  else if (!prevBlank) pre = '\n';
  const insert = `${pre}${text}\n`;
  const start = r.from + pre.length;
  view.dispatch({
    changes: { from: r.from, to: r.to, insert },
    selection: selectFrom !== undefined ? EditorSelection.range(start + selectFrom, start + (selectTo ?? selectFrom))
      : EditorSelection.cursor(r.from + insert.length),
    scrollIntoView: true, userEvent: 'input',
  });
  view.focus();
  return true;
}

export function insertLink(view, image = false, url = '') {
  const { state } = view;
  const r = state.selection.main;
  const text = state.sliceDoc(r.from, r.to);
  const isUrl = /^(https?:\/\/|mailto:)\S+$/.test(text);
  const label = isUrl ? '' : text;
  const target = isUrl ? text : url || 'https://';
  const insert = `${image ? '!' : ''}[${label}](${target})`;
  const urlStart = r.from + (image ? 1 : 0) + label.length + 3;
  view.dispatch({
    changes: { from: r.from, to: r.to, insert },
    selection: label || url ? EditorSelection.range(urlStart, urlStart + target.length)
      : EditorSelection.cursor(r.from + (image ? 2 : 1)),
    scrollIntoView: true, userEvent: 'input',
  });
  view.focus();
  return true;
}

export function insertCodeBlock(view) {
  const { state } = view;
  const r = state.selection.main;
  const text = state.sliceDoc(r.from, r.to);
  return insertBlock(view, '```\n' + text + (text && !text.endsWith('\n') ? '\n' : '') + '```', { selectFrom: 3 });
}

export function insertTable(view) {
  return insertBlock(view, '| Column 1 | Column 2 | Column 3 |\n| --- | --- | --- |\n|  |  |  |\n|  |  |  |', { selectFrom: 2, selectTo: 10 });
}

export function insertFrontMatter(view, today) {
  const { state } = view;
  if (/^---\s*\n/.test(state.doc.toString())) {
    view.dispatch({ selection: EditorSelection.cursor(4), scrollIntoView: true });
    view.focus();
    return true;
  }
  const fm = `---\ntitle: \nsubtitle: \nauthor: \ndate: ${today}\nversion: "1.0"\n# template: modern\n# toc: true\n# watermark: Draft\n---\n\n`;
  view.dispatch({ changes: { from: 0, insert: fm }, selection: EditorSelection.cursor(11), scrollIntoView: true, userEvent: 'input' });
  view.focus();
  return true;
}

/** Aligns the columns of the Markdown table around the cursor. */
export function formatTable(view) {
  const { state } = view;
  const cur = state.doc.lineAt(state.selection.main.head);
  const isRow = (l) => /^\s*\|.*\|\s*$/.test(l.text);
  if (!isRow(cur)) return false;
  let first = cur.number;
  let last = cur.number;
  while (first > 1 && isRow(state.doc.line(first - 1))) first--;
  while (last < state.doc.lines && isRow(state.doc.line(last + 1))) last++;
  const rows = [];
  for (let n = first; n <= last; n++) {
    const t = state.doc.line(n).text.trim().replace(/^\||\|$/g, '');
    rows.push(t.split(/(?<!\\)\|/).map((c) => c.trim()));
  }
  const cols = Math.max(...rows.map((r) => r.length));
  const sepIdx = rows.findIndex((r) => r.every((c) => /^:?-{1,}:?$/.test(c)));
  const align = sepIdx >= 0 ? rows[sepIdx].map((c) => (c.startsWith(':') && c.endsWith(':') ? 'c' : c.endsWith(':') ? 'r' : c.startsWith(':') ? 'l' : '')) : [];
  const width = Array.from({ length: cols }, (_, i) => Math.max(3, ...rows.map((r, j) => (j === sepIdx ? 3 : [...(r[i] || '')].length))));
  const pad = (s, w, a) => {
    const d = w - [...s].length;
    if (a === 'r') return ' '.repeat(d) + s;
    if (a === 'c') return ' '.repeat(Math.floor(d / 2)) + s + ' '.repeat(Math.ceil(d / 2));
    return s + ' '.repeat(d);
  };
  const out = rows.map((r, j) => '| ' + width.map((w, i) => {
    if (j === sepIdx) {
      const a = align[i];
      return (a === 'l' || a === 'c' ? ':' : '-') + '-'.repeat(w - 2) + (a === 'r' || a === 'c' ? ':' : '-');
    }
    return pad(r[i] || '', w, align[i]);
  }).join(' | ') + ' |').join('\n');
  view.dispatch({ changes: { from: state.doc.line(first).from, to: state.doc.line(last).to, insert: out }, userEvent: 'input' });
  return true;
}

export function find(view, replace = false) {
  openSearchPanel(view);
  if (replace) setTimeout(() => view.dom.querySelector('.cm-search input[name=replace]')?.focus(), 0);
  return true;
}

export function goToLine(view, line0) {
  const n = Math.min(view.state.doc.lines, Math.max(1, Math.round(line0) + 1));
  const pos = view.state.doc.line(n).from;
  view.dispatch({ selection: EditorSelection.cursor(pos), effects: EditorView.scrollIntoView(pos, { y: 'start', yMargin: 40 }) });
  view.focus();
}

/** Zero-based (fractional) line at the top of the editor viewport. */
export function topLine(view) {
  const top = view.scrollDOM.scrollTop;
  const block = view.lineBlockAtHeight(top);
  const line = view.state.doc.lineAt(block.from).number - 1;
  const frac = block.height ? Math.min(1, Math.max(0, (top - block.top) / block.height)) : 0;
  return line + frac;
}

export function scrollToLine(view, line0) {
  const n = Math.min(view.state.doc.lines, Math.max(1, Math.floor(line0) + 1));
  const block = view.lineBlockAt(view.state.doc.line(n).from);
  view.scrollDOM.scrollTop = block.top + (line0 % 1) * block.height;
}
