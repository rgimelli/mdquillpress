# 📚 Reference

[← Overview](../README.md) · [Documentation](README.md)

Template files, placeholders, front matter keys, project files and keyboard shortcuts, for
whoever designs templates or wants to know exactly what goes where.

## Print templates

A template is a folder:

| File | Purpose |
| --- | --- |
| `template.json` | Page, structure, header, footer, watermark, variables, assets |
| `style.css` | Style of the document (preview and PDF) |
| `cover.html` | Cover page, with placeholders (optional) |
| `revisions.html` | Revision history page, with placeholders (optional, otherwise the built-in layout) |
| `header.html` | Custom header HTML (optional, otherwise left/center/right slots) |
| `logo.*` | Images referenced in `assets` |

Templates live in three places, searched in this order:

- **Project**: `<project>/.mdquill/templates/print/` — they travel with the project, so whoever
  shares it gets them; a project template replaces a global or built-in one with the same id.
- **Global** (yours): the app data folder (`~/Library/Application Support/mdQuillPress/templates/print`
  on macOS, `%APPDATA%\mdQuillPress\templates\print` on Windows): **Templates › Open Templates Folder**.
  Templates saved by 1.4 and earlier in `templates/` are moved there at the first start.
- **Built-in**: `templates/print/` in the app, read-only.

In the template manager (opened from a project) **New in Project** and **Copy to Project** put a
template in the project.

### Document templates

**File › New from Template…** (⇧⌘N) creates a document from a template: a folder with
`template.yml` and `template.md` (`template.<lang>.md` for a language), and optionally `assets/`
(copied next to the new document).

```yaml
name: Meeting minutes
description: Date, attendees, agenda, decisions and action items
title: "{{isodate}} {{input}}"     # title of the new document; {{input}} is what you type
fileName: "{{code}} {{title}}"     # optional; default: code and title in a project, title outside
inputLabel: Meeting
fields: [{ key: attendees, label: Attendees, required: false }]   # {{input.attendees}}
meta: { author: "{{author}}" }      # metadata of the new document
```

**Shared libraries** (Templates › Manage Templates… › Libraries…): a git repository of templates
(`print/<id>`, `documents/<id>`) that a team shares, with the identities used for project sync.
Its templates come after the project's and before the global ones; the server always wins, and
what you save in a library is sent at once when the server lets you write.

Templates of both kinds are managed in **Templates › Manage Templates…** (tabs Print and
Documents); **Export…** writes one template as a `.mdqtemplate` file, **Import…** reads one.

**File › Save as Template…** makes one from the open document (copy, or move it out of the
project when it has no saved versions); the title and the dates found in the text can become
placeholders, linked images are copied into `assets/`.

Placeholders: `{{input}}`, `{{input.<key>}}`, `{{title}}`, `{{isodate}}` (always YYYY-MM-DD),
`{{today}}`, `{{year}}`, `{{month}}`, `{{day}}`, `{{time}}`, `{{author}}`, `{{code}}`,
`{{project}}`, `{{folder}}`; `\{{` keeps a literal `{{`. Lookup order as for print templates:
project (`.mdquill/templates/documents/`), global (`templates/documents` in the app data folder),
built-in.

### Sections and revision history page

`"sections"` in `template.json` sets the order of the parts of the PDF; the template manager
shows them as a list to drag or move with the arrows. The cover is always first.

```json
"sections": ["cover", "revisions", "toc", "document"],
"revisions": { "enabled": true, "title": "", "newPage": true }
```

Each part is switched on in its own object (`cover.enabled`, `toc.enabled`,
`revisions.enabled`); templates without `sections` keep cover, contents, text. A part with
`newPage` stands on its own pages.

The **revision history page** shows the document data (code, title, version, status, owner,
approver, date) and the history table. It appears when the document has some data for it (a version, `version:`,
a code, a status, an owner or approver, or a history):

```yaml
code: PRC-004
status: Approved
owner: Head of Purchasing     # free text: a name or a role
approver: Board
cartiglio:
  version: "2.1"
  date: 2026-11-20
  history:                    # newest first
    - { version: "2.1", date: 2026-11-20, status: Approved, note: New limits }
    - { version: "2.0", date: 2026-03-02, status: Approved, note: New procedure }
```

A template can replace the built-in layout with its own `revisions.html`, where
`{{revisions.table}}` inserts the history table.

### Placeholders (header, footer, cover, watermark)

| Syntax | Meaning |
| --- | --- |
| `{{title}}`, `{{author}}`, `{{anykey}}` | Front matter value, else template variable |
| `{{page}}`, `{{pages}}` | Page number, total pages (header and footer) |
| `{{today}}`, `{{isodate}}`, `{{year}}` | Today's date (long, `YYYY-MM-DD`, year) |
| `{{filename}}`, `{{filestem}}`, `{{logo}}` | File name, file name without extension, template logo |
| `{{cartiglio.version}}`, `{{doc.code}}` | A field of a mapping in the front matter |
| `{{revisions.table}}` | Revision history table (revision history page only) |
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
revisions: true               # revision history page on/off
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

## Project files

**Project › New Project…** turns a folder (empty or not) into a project; **Project › Open
Project…** opens one, and **Project › Example Project…** copies an example to try. **Project ›
Projects Home** lists recent projects and documents. Projects open in the same window: the project
button in the top bar (**Project › Go to Project…**, ⌘J) lists them with the recent ones, and
**Project / Edit** (⇧⌘H) switches between a project's page and its open documents; **Project ›
Close Project** closes it. Documents outside any project are under **No project** ([Editor › One
window](editor.md#one-window)). Next to the documents, a hidden folder holds the project's data:

| File | Content |
| --- | --- |
| `.mdquill/project.yml` | name, description, code pattern, your fields, defaults for every document |
| `.mdquill/folders/<folder>/folder.yml` | defaults of one folder and its subfolders |
| `.mdquill/meta/<id>.yml` | one document: path, content hash, `doc` (code, status, owner, approver), other values |

A value is taken from the project, then each folder down to the document's, then the document's
metadata, then the **front matter, which wins**. The document's own metadata dialog (**Format ›
Front Matter…** in a project) shows inherited values with their source, and **Move to the
project** takes the front matter out of the file with the same PDF. Your fields (text, list or
date) are placeholders like any other: `{{department}}`; the document group is `{{doc.code}}`,
`{{doc.status}}`, `{{doc.owner}}`, `{{doc.approver}}`.

The Markdown files are never rewritten by the project. A file moved outside the app is linked
again to its data when its content is unchanged. `.mdquill/cache/` is ignored by git.

## Keyboard shortcuts

On Windows and Linux ⌘ is Ctrl and ⌥ is Alt; ⌃1…⌃9 become Alt+1…9, ⌃Tab stays Ctrl+Tab.

| Action | Keys | Menu |
| --- | --- | --- |
| User guide | F1 | Help |
| Go to project (the project selector) | ⌘J | Project |
| Project / Edit | ⇧⌘H | Project |
| Open project | ⌥⇧⌘O | Project |
| Document 1…9 of the column | ⌃1…⌃9 | Window |
| Previous document | ⌃Tab | Window |
| Compact column of open documents | ⇧⌘D | Window |
| New window | ⌥⌘N | Window |
| Close document (on a project's page, the project) | ⌘W | File |
| Close window | ⇧⌘W | File |
| New document, new from template | ⌘N, ⇧⌘N | File |
| Open, save, save as | ⌘O, ⌘S, ⇧⌘S | File |
| Export PDF, PDF preview | ⌘E, ⌘P | File |
| Settings | ⌘, | mdQuillPress (File on Windows and Linux) |
| Find, replace | ⌘F, ⌥⌘F (Ctrl+H) | Edit |
| Source, Split, Preview | ⌥⌘1, ⌥⌘2, ⌥⌘3 | View |
| Outline | ⇧⌘O | View |
| Word wrap | ⌥Z | View |
| Bold, italic, strikethrough | ⌘B, ⌘I, ⇧⌘X | Format |
| Inline code, link, image | ⌘\`, ⌘K, ⇧⌘I | Format |
| Paragraph, heading 1…6 | ⌘0, ⌘1…⌘6 | Format |
| Bulleted, numbered, task list | ⇧⌘8, ⇧⌘7, ⇧⌘9 | Format |
| Quote, code block | ⇧⌘., ⌥⌘C | Format |
| Table, format table | ⌥⌘T, ⌥⇧⌘T | Format |
| Page break | ⌘Enter | Format |
| Front matter / metadata | ⌥⌘P | Format |
