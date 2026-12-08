---
title: mdQuillPress Guide
subtitle: Markdown, templates and PDF export
author: mdQuillPress
version: "1.0"
footer: User guide
toc: true
---

# Writing

mdQuillPress edits plain Markdown files: what you save is a normal `.md` file that any other
editor can open. The preview on the right uses the selected **template**, the same one that lays out
the PDF.

## Text

You can write **bold**, *italic*, ~~strikethrough~~, `inline code`, [links](https://commonmark.org)
and footnotes[^1]. Typographic quotes and dashes -- like these -- are applied automatically.

- Bulleted lists
  - nested
- [x] Task lists
- [ ] still to do

1. Numbered lists
2. keep their numbers

Term
: Definition lists are supported too.

[^1]: Footnotes go at the end of the document.

## Notes and warnings

> [!NOTE]
> GitHub-style alerts become highlighted boxes.

::: warning Watch out
The `::: kind Title` syntax works as well: note, tip, info, important, warning, caution, danger.
:::

> An ordinary quote stays a quote.

## Tables

| Shortcut | macOS | Windows |
| :--- | :---: | :---: |
| Bold | ⌘B | Ctrl+B |
| Export PDF | ⌘E | Ctrl+E |
| PDF preview | ⌘P | Ctrl+P |
| Format table | ⌥⇧⌘T | Ctrl+Shift+Alt+T |

## Code, diagrams and formulas

```js
// Code blocks are highlighted
function greet(name) {
  return `Hello, ${name}!`;
}
```

```mermaid
flowchart LR
    MD["document.md"] --> R["renderer"]
    R --> P["preview"]
    R --> T["template"] --> PDF["PDF"]
```

Inline math $E = mc^2$ and display math:

$$
\int_0^1 x^2\,dx = \frac{1}{3}
$$

\newpage

# Templates

A template decides page size, margins, fonts, colors, header, footer, cover page, contents and
watermark. Choose it from the toolbar, or in the front matter with `template: corporate`.
Manage templates with **Templates › Manage Templates…**: built-in ones are read-only, duplicate
one to change it.

## Front matter

The YAML block at the top of the file holds the document data used by the template:

```yaml
---
title: Integration plan        # otherwise a single "#" heading is the title
subtitle: Phase 2
author: Jane Doe
date: 2026-11-30
version: "Draft 2"             # quote values that look like numbers
footer: Integration plan       # any key can be used in header and footer
watermark: Confidential
template: corporate
toc: true                      # table of contents (toc-depth, toc-title)
cover: false                   # cover page on/off, when the template has one
revisions: true                # revision history page on/off
number-sections: true
number-depth: 2                # "#" → 1, "##" → 1.1
number-suffix: "."             # 1.1.
pdf-name: "{{isodate}} {{title}}"  # PDF file name (else the template's)
lang: en                       # language of template labels
header:                        # override the template header for this document
  left: "{{title}}"
  right: "Rev. {{version}}"
footer: false                  # or remove it
---
```

## Sections and revision history

A template arranges the parts of the PDF: cover page (always first), revision history page,
contents and text. Change the order in **Templates › Manage Templates…**, under **Sections**.

The revision history page lists the document data and its versions, newest first. It appears
when the template switches it on and the document has some data for it: a version (also a plain
`version:`), a code, a status, an owner or approver, or a history:

```yaml
code: GUIDE-001
status: Approved
owner: Documentation           # a name or a role
approver: Product
cartiglio:
  version: "1.1"
  date: 2026-12-03
  history:
    - { version: "1.1", date: 2026-12-03, status: Approved, note: Sections }
    - { version: "1.0", date: 2026-12-02, status: Approved, note: First edition }
```

## Placeholders

Header, footer, cover page and watermark are small templates with placeholders:

| Placeholder | Value |
| --- | --- |
| `{{title}}`, `{{author}}`, `{{anykey}}` | front matter or template variable |
| `{{page}}`, `{{pages}}` | page number and total (header and footer) |
| `{{today}}`, `{{isodate}}`, `{{filename}}`, `{{filestem}}` | today's date, file name |
| `{{logo}}` | the template's logo image |
| `{{cartiglio.version}}`, `{{doc.code}}` | a field of a mapping |
| `{{version \| date}}` | the first non-empty value |
| `{{version ? "Version" : "Date"}}` | a condition |
| `{{#if author}}…{{else}}…{{/if}}` | a conditional block |

## Page breaks

A paragraph with only `\newpage` (or `\pagebreak`) starts a new page in the PDF.

# Projects

A **project** is a folder of documents that share their data: author, approver, template, PDF
name and your own fields are written once for the project or for a folder, and every document
inherits them. **Project › Example Project…** copies an example to try.

## Creating and opening

**Project › New Project…** turns a folder into a project, **Project › Open Project…** opens one. A
project opens in the window: the project button in the top bar (⌘J / Ctrl+J) switches project, and
**Project** shows its page, with a home page, the folders, a table of every document and a search
field (⌘F / Ctrl+F); **Edit** goes back to its documents, listed in the column on the right.
Documents outside any project are under **No project**.

The project's data live in the hidden folder `.mdquill/` next to the documents, in plain YAML
files that git can track: `project.yml`, one `folder.yml` per folder and one file per document
under `meta/`. The Markdown files are not touched.

## Values, from the project to the document

Values are read from the project, then from each folder down to the document's, then from the
document's own metadata; the **front matter of the file always wins**. In **Format › Front
Matter…** a document of a project shows its metadata: grey values are inherited and say where
from; front matter keys are shown locked. **Move to the project** moves the front matter of the
file into the project, and the PDF stays the same.

**Project Settings** and **Folder Metadata** (project page) set the values below them;
**Project Settings** also defines your own fields (text, list or date), usable as `{{key}}` in
templates.

## Document codes

Each document can have a code (`doc.code`, e.g. `PRC-004`), proposed from the start of its file
name. A code is used by one document only; when the code and the file name differ, renaming is
offered. **New Document** proposes the next free code of the folder.

## Files and folders

In the project page, **New Document** and **New Folder** work in the folder shown; right click
a document or a folder to rename or move it. Their data follow them, and a document open in a
window keeps working. A file moved outside the app is found again when its content has not
changed meanwhile; otherwise the home page lists its data as orphaned.
