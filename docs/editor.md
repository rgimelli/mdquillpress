# ✍️ Editor

[← Overview](../README.md) · [Documentation](README.md) · Next: [Document templates →](document-templates.md)

A fast Markdown editor that shows, while you type, exactly how the document will print.

<img src="images/editor.png" width="900" alt="The window: project button and document in the top bar, editor and live preview, open documents on the right">

## One window

- **Top bar.** From the left: the **project button** (⌘J) to search, switch, open, create or
  close a project; **Project / Edit** (⇧⌘H) to switch between the project's page and its
  documents. In **Edit** it goes on with the document: its name (click to rename), a dot when
  there are unsaved changes (click to save), **read-only** when the file cannot be changed, the
  folder of the file (click to copy the path, ↗ to show it in Finder or Explorer), **Autosave**
  and ⋮ (Rename, Move…). On a project's page it shows the folder, its path and the search.
- **Open documents.** The column on the right lists the open documents of the project shown: a
  click shows one, ⌃1…⌃9 (Alt+1…9 on Windows and Linux) the first nine, ⌃Tab the one before, ⌘W
  closes it; drag to reorder, right click to open it in a new window, move it into a project or
  make its folder a project. ⇧⌘D makes the column compact.
- **No project.** Files outside any project are grouped under **No project**, listed in the
  selector like a project; a file of a project opened from Finder or Explorer goes to its project.
- **Windows and session.** **Window › New Window** (⌥⌘N) opens another window with its own
  projects, **Document in a New Window** moves a document there. The windows, projects and
  documents open come back at the next start; documents of projects not shown for a while are
  unloaded to save memory and reloaded when shown.

## Three ways to look at a document

- **Source**, **Split** (editor and live preview, with synchronized scrolling) and **Preview**.
- The preview uses the **same template and the same engine as the PDF**: cover page, numbering
  and styles are the ones you will print.
- A separate template for the preview and for the PDF, when you need it: the toolbar shows both
  and a click switches them ([Print and PDF](print-and-pdf.md#choosing-a-template)).

## Writing aids

- Highlighting for Markdown, YAML front matter and code in dozens of languages.
- Formatting toolbar and shortcuts: bold, italic, headings, lists, tasks, quotes, links, images,
  code, tables; table alignment; list continuation; multiple cursors.
- Search and replace, outline panel to jump between headings.
- **Images**: drag a file in, or **paste** a screenshot or an image copied from a page: it is saved
  in `assets/` next to the document and linked with a relative path.
- **Metadata** button: a form with every field of the document (title, author, version, template,
  your project fields…), inherited values shown with their source.

## Markdown, and more

CommonMark and GitHub tables, task lists, footnotes, definition lists, callouts (`::: warning`
and GitHub's `> [!NOTE]`), math (KaTeX), diagrams (Mermaid), page breaks (`\newpage`).

## Files

- New, Open, Recent, Save, Save As, **autosave**, reload when the file changes on disk, a warning
  before losing changes; **Rename** and **Move…** from ⋮ in the top bar.
- Double click a `.md` file to open it; command line export:
  `mdquillpress --export file.md [--out file.pdf] [--template id]`.
- English and Italian interface, light and dark theme.
- **Help › User Guide** (F1): the user guide, in a window of its own with search; **Help › Markdown
  & Template Guide**: a sample document with an example of every Markdown feature.
- Every shortcut: [Reference › Keyboard shortcuts](reference.md#keyboard-shortcuts).
