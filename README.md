# mdQuillPress

*[Leggi in italiano](README.it.md)*

A free, open source Markdown editor for **macOS and Windows** (Linux builds too) with live preview
and **PDF export through templates**: page size and margins, fonts, colors, cover page, table of
contents, watermark and fully customizable **header and footer** with placeholders and page numbers.

<img src="build/icon.png" width="128" alt="mdQuillPress icon">

[![Build](https://github.com/rgimelli/mdquillpress/actions/workflows/build.yml/badge.svg)](https://github.com/rgimelli/mdquillpress/actions/workflows/build.yml)

**Download:** [GitHub Releases](https://github.com/rgimelli/mdquillpress/releases) — macOS `.dmg` (Apple Silicon / Intel), Windows installer and portable `.exe`.

## Features

- **Three views**: source, split (editor + live preview, synchronized scrolling), preview. The
  preview shows the template's cover page too.
- **Editor** (CodeMirror 6): Markdown and YAML front matter highlighting, code highlighting for
  dozens of languages, search and replace, multiple cursors, list continuation, formatting
  shortcuts (bold, italic, headings, lists, tasks, quotes, links, images, code, tables), table
  alignment, drag & drop of images (inserted as relative links), outline panel.
- **Markdown**: CommonMark + GFM tables, task lists, footnotes, definition lists, admonitions
  (`::: warning` and GitHub `> [!NOTE]`), math (KaTeX), diagrams (Mermaid), page breaks (`\newpage`).
- **PDF export** with the same renderer as the preview (Chromium), offline: fonts, Mermaid and
  KaTeX are bundled. Clickable contents and PDF bookmarks, document metadata. The result opens in
  the built-in PDF viewer (or in the default app). **PDF Preview** shows it without saving.
- **Two templates at a time**: one for the live preview and one for the PDF, both chosen in the
  toolbar; their defaults are set in the template manager (**Default for Preview**, **Default for
  PDF**) or in Settings. `template:` in the front matter sets both.
- **PDF file name per template**, with placeholders: e.g. `{{filestem}} - v{{version}}` or
  `{{isodate}} {{title}}`; the front matter key `pdf-name` overrides it.
- **Templates**: three built-in (Modern, Classic, Corporate) and your own, created from scratch
  (**+ New**) or by duplicating one, and edited in the template manager (page, structure, header/footer slots or custom HTML, variables, logo,
  CSS, cover page HTML), importable as folders.
- **Files**: New, Open, Open Recent, Save, Save As, **autosave**, reload on external changes,
  warning on unsaved changes, one window per document.
- **File association**: double click a `.md` file to open it in mdQuillPress.
- **Command line**: `mdquillpress --export file.md [--out file.pdf] [--template id]`.
- **Bilingual, English and Italian**: interface and menus, built-in templates (names, labels such
  as Title/Version or Titolo/Versione), contents title, guide. The language follows the system or
  is chosen in **View › Language** (windows reload, unsaved text is kept); templates follow the
  document language (`lang: it` or `lang: en` in the front matter), else the interface language.
- **File bar** above the toolbar: click the name to rename the file, **Move…** to another folder,
  **Autosave** on/off (the same setting as in Settings).
- **Front matter editor** (toolbar button, **Format › Front Matter…**): every supported key with
  its current value, the template's variables and the document's other keys; only changed keys are
  rewritten.
- **Contents with page numbers** in the PDF; configurable section numbering (levels, separator,
  suffix).
- **File › Samples › Guide**; **Help › About** shows the version.
- Light and dark theme.

## Templates

A template is a folder:

| File | Purpose |
| --- | --- |
| `template.json` | Page, structure, header, footer, watermark, variables, assets |
| `style.css` | Style of the document (preview and PDF) |
| `cover.html` | Cover page, with placeholders (optional) |
| `header.html` | Custom header HTML (optional, otherwise left/center/right slots) |
| `logo.*` | Images referenced in `assets` |

Built-in templates live in `templates/`; user templates in the app data folder
(`~/Library/Application Support/mdQuillPress/templates` on macOS,
`%APPDATA%\mdQuillPress\templates` on Windows): **Templates › Open Templates Folder**.

### Placeholders (header, footer, cover, watermark)

| Syntax | Meaning |
| --- | --- |
| `{{title}}`, `{{author}}`, `{{anykey}}` | Front matter value, else template variable |
| `{{page}}`, `{{pages}}` | Page number, total pages (header and footer) |
| `{{today}}`, `{{isodate}}`, `{{year}}` | Today's date (long, `YYYY-MM-DD`, year) |
| `{{filename}}`, `{{filestem}}`, `{{logo}}` | File name, file name without extension, template logo |
| `{{version \| date \| "draft"}}` | First non-empty alternative; `"..."` is literal |
| `{{version ? "Version" : "Date"}}` | Condition |
| `{{#if author}}…{{else}}…{{/if}}` | Conditional block |

A front matter key set to `""` counts as given: with `{{watermark | "Confidential"}}`,
`watermark: ""` removes the default watermark.

### Languages in a template

`template.json` can translate its name, description, variables and contents title:

```json
"variables": { "label_title": "Title" },
"i18n": { "it": { "name": "Aziendale", "variables": { "label_title": "Titolo" } } }
```

### PDF file name

`"fileName": "{{filestem}}{{#if version}} - {{version}}{{/if}}"` in `template.json` (or the
**PDF file name** field of the template manager) gives the name proposed by **Export PDF** and
used by the command line.

### Front matter

```yaml
---
title: Integration plan       # or a single "#" heading
subtitle: Phase 2
author: Jane Doe
version: "Draft 2"
date: 2026-11-30
template: corporate
toc: true                     # toc-depth, toc-title, toc-pages: false (no page numbers)
cover: true
number-sections: true         # true, false, auto
number-depth: 2               # 1 = "#" only, 2 = "#" and "##"…
number-separator: "."         # between levels: 1.2
number-suffix: "."            # after the number: 1.2.
watermark: Confidential
header: { left: "{{title}}", right: "{{page}}" }   # per-document override, or header: false
footer: Integration plan       # a plain value usable as {{footer}}
page-size: A4                  # orientation: landscape, margin: 20mm
lang: en                       # language of template labels and contents title
pdf-name: "{{isodate}} {{title}}"   # PDF file name for this document
---
```

The full guide is in the app (**Help › Markdown & Template Guide**) and in `samples/`.

## Build from source

Requirements: Node.js 20+ and npm.

```bash
npm install
npm start                 # run in development
npm run dist:mac          # macOS .dmg/.zip (arm64 + x64) in release/
npm run dist:win          # Windows installer + portable in release/
node scripts/build.mjs && npx electron . --export samples/guide.md --out /tmp/guide.pdf
```

Builds are not code-signed: on macOS open the app the first time with right click › Open; on
Windows SmartScreen asks for confirmation.

### Project layout

| Path | Content |
| --- | --- |
| `src/main` | Electron main process: windows, files, menu, settings, templates, PDF export |
| `src/preload` | Context-isolated bridges |
| `src/renderer` | Editor UI, preview frame, export layout window, template manager |
| `src/shared` | Markdown rendering, front matter, placeholders, layout, i18n |
| `templates` | Built-in templates |
| `scripts` | Build (esbuild) and third-party notices generator |

## Known limitations

- The table of contents in the PDF has no page numbers (links and PDF bookmarks work).
- Header and footer also appear on the first text page; with a cover page, page numbers start
  after the cover.
- Builds for macOS and Windows are produced by electron-builder; Windows has not yet been tested
  on a real machine.

## License and acknowledgements

Copyright © 2026 Riccardo Gimelli and contributors.

mdQuillPress is free software: you can redistribute it and/or modify it under the terms of the
[GNU General Public License](LICENSE) as published by the Free Software Foundation, either
version 3 of the License, or (at your option) any later version. It is distributed in the hope
that it will be useful, but WITHOUT ANY WARRANTY; see the license for details.

It is built entirely on free and open source software. Thanks to the authors of:

| Component | Used for | License |
| --- | --- | --- |
| [Electron](https://www.electronjs.org) (Chromium, Node.js) | Desktop runtime, PDF printing | MIT (Chromium: BSD-3-Clause and others) |
| [CodeMirror 6](https://codemirror.net) | Editor | MIT |
| [markdown-it](https://github.com/markdown-it/markdown-it) and plugins (footnote, deflist, container, task-lists, anchor, texmath) | Markdown rendering | MIT, ISC, Unlicense |
| [highlight.js](https://highlightjs.org) | Code highlighting | BSD-3-Clause |
| [Mermaid](https://mermaid.js.org) | Diagrams | MIT (bundles elkjs, EPL-2.0) |
| [KaTeX](https://katex.org) | Math | MIT |
| [DOMPurify](https://github.com/cure53/DOMPurify) | HTML sanitizing | Apache-2.0 / MPL-2.0 |
| [js-yaml](https://github.com/nodeca/js-yaml) | Front matter | MIT |
| [pdf-lib](https://pdf-lib.js.org) | Cover page merge, PDF metadata | MIT |
| [Fontsource](https://fontsource.org): Inter, Source Serif 4, JetBrains Mono, Karla, Rubik, Roboto | Fonts | SIL OFL 1.1 |
| [esbuild](https://esbuild.github.io), [electron-builder](https://www.electron.build) | Build and packaging (not shipped) | MIT |

The complete list, with versions and the full license texts of every shipped package and its
dependencies, is in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) (regenerate it with
`npm run notices`), also available from **Help › Third-Party Licenses**.

The Corporate template layout is inspired by the author's earlier `md2pdf` script (pandoc +
headless Chrome).
