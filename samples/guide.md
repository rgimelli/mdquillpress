---
title: mdQuillPress Guide
subtitle: Markdown, projects, templates and PDF export
author: mdQuillPress
version: "2.0"
footer: User guide
toc: true
---

# At a glance

mdQuillPress edits plain Markdown files: what you save is a normal `.md` file that any other
editor can open. The preview uses the selected **template**, the same one that lays out the PDF,
and **projects** gather documents that share author, template and other data.

The guide follows the order in which things are usually needed:

1. **The window**: where projects, documents and commands are.
2. **Writing**: the Markdown mdQuillPress understands.
3. **Templates and PDF**: how the document is laid out.
4. **Projects**: folders of documents with data in common.
5. **Shortcuts**: all of them in one table.

# The window

Everything happens in one window: the top bar with the project and the document, the column of
open documents on the right, the document or the project page in the middle.

## The top bar

From the left:

- the **project button** (⌘J / Ctrl+J) shows the current project and opens the selector: search
  a project, switch to an open or recent one, open or create one;
- **Project / Edit** (⇧⌘H / Ctrl+Shift+H) switches between the project's page and its documents;
- in **Edit**, the **document name** (click to rename), a dot when there are unsaved changes
  (click to save) and **read-only** when the file cannot be changed; then the **file's folder**
  (click to copy the path, ↗ to show it in Finder or Explorer), **Autosave** and ⋮ with
  **Rename** and **Move…**;
- in **Project**, the folder you are looking at, its path on disk, the search and the folder's
  commands.

## Open documents

The column on the right lists the open documents of the project shown. Click to show one;
⌃1…⌃9 (Alt+1…9 on Windows and Linux) show the first nine, ⌃Tab the one before, ⌘W / Ctrl+W closes
it. Drag to reorder; right click to open a document in a new window or move it into a project.
⇧⌘D / Ctrl+Shift+D makes the column compact.

Documents that belong to no project are under **No project**, which the selector lists like any
other project. This guide, for instance, is there.

## Views and tools

- **View › Source**, **Split** and **Preview** (⌥⌘1, ⌥⌘2, ⌥⌘3): text only, text and preview with
  synchronized scrolling, or preview only.
- **View › Outline** (⇧⌘O) lists the document's headings: click one to jump there.
- **Edit › Find…** and **Replace…** search the document.
- An image dragged or pasted in is saved in `assets/`, next to the document, and linked with a
  relative path.

## Windows and session

**Window › New Window** (⌥⌘N) opens another window, with its own projects; **Document in a New
Window** moves the document shown there. When you quit, the app remembers the windows, projects
and documents open and reopens them at the next start.

# Writing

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

Colons in the row under the header align the columns; **Format › Format Table** (⌥⇧⌘T) lines up
the table's text.

| View | Text | Preview |
| :--- | :---: | :---: |
| Source | yes | no |
| Split | yes | yes |
| Preview | no | yes |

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

## Page breaks

A paragraph with only `\newpage` (or `\pagebreak`, or ⌘Enter) starts a new page in the PDF.

\newpage

# Templates and PDF

A template decides page size, margins, fonts, colors, header, footer, cover page, contents and
watermark. Choose it from the toolbar, or in the front matter with `template: corporate`.
Manage templates with **Templates › Manage Templates…**: built-in ones are read-only, duplicate
one to change it.

**File › Export PDF** (⌘E) writes the PDF, **File › PDF Preview** (⌘P) shows it first.

## Front matter

The YAML block at the top of the file holds the document data used by the template. **Format ›
Front Matter…** (⌥⌘P) edits it in a form.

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

\newpage

# Projects

A **project** is a folder of documents that share their data: author, approver, template, PDF
name and your own fields are written once for the project or for a folder, and every document
inherits them. **Project › Example Project…** copies an example to try.

## Creating and opening

**Project › New Project…** turns a folder into a project, **Project › Open Project…** opens one;
the project selector (⌘J / Ctrl+J) does the same. An open project stays in the window with its
documents until you choose **Project › Close Project**.

The project's data live in the hidden folder `.mdquill/` next to the documents, in plain YAML
files that git can track: `project.yml`, one `folder.yml` per folder and one file per document
under `meta/`. The Markdown files are not touched.

## The project page

In **Project** the window shows the project page: on the left the home page, the folders and the
table of every document; at the top the folder shown, its path on disk and the search (⌘F /
Ctrl+F) in the names and text of the documents. Inside a folder **Metadata** and **+ New** appear
too. Click a document to open it in **Edit**.

## Values, from the project to the document

Values are read from the project, then from each folder down to the document's, then from the
document's own metadata; the **front matter of the file always wins**. The editor's **Metadata**
button (or **Format › Front Matter…**) shows the document's metadata: grey values are inherited
and say where from; front matter keys are shown locked. **Move to the project** moves the front
matter of the file into the project, and the PDF stays the same.

**Project Settings** and **Folder Metadata** (project page) set the values below them;
**Project Settings** also defines your own fields (text, list or date), usable as `{{key}}` in
templates.

## Document codes

Each document can have a code (`doc.code`, e.g. `PRC-004`), proposed from the start of its file
name. A code is used by one document only; when the code and the file name differ, renaming is
offered. **New Document** proposes the next free code of the folder.

## Files and folders

In the project page, **+ New** creates a document or a folder in the folder shown; right click a
document or a folder to rename or move it. Their data follow them, and an open document keeps
working. A file moved outside the app is found again when its content has not changed meanwhile;
otherwise the home page lists its data as orphaned.

# Shortcuts

On Windows and Linux ⌘ is Ctrl, ⌥ is Alt and ⇧ is Shift; ⌃1…⌃9 become Alt+1…9, ⌃Tab stays Ctrl+Tab.

| Action | Keys |
| :--- | :--- |
| Go to project | ⌘J |
| Project / Edit | ⇧⌘H |
| Document 1…9 | ⌃1…⌃9 |
| Previous document | ⌃Tab |
| Compact column of open documents | ⇧⌘D |
| Close document / window | ⌘W / ⇧⌘W |
| New window | ⌥⌘N |
| New, open, save | ⌘N, ⌘O, ⌘S |
| New from template | ⇧⌘N |
| Export PDF / PDF preview | ⌘E / ⌘P |
| Source, Split, Preview | ⌥⌘1, ⌥⌘2, ⌥⌘3 |
| Outline | ⇧⌘O |
| Find / Replace | ⌘F / ⌥⌘F (Ctrl+H) |
| Bold, italic, strikethrough | ⌘B, ⌘I, ⇧⌘X |
| Inline code, link, image | ⌘\`, ⌘K, ⇧⌘I |
| Paragraph, headings 1…6 | ⌘0, ⌘1…⌘6 |
| Bulleted, numbered, task list | ⇧⌘8, ⇧⌘7, ⇧⌘9 |
| Quote, code block | ⇧⌘., ⌥⌘C |
| Table, format table | ⌥⌘T, ⌥⇧⌘T |
| Page break | ⌘Enter |
| Front matter | ⌥⌘P |
| Settings | ⌘, |
