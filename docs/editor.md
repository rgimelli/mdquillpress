# ✍️ Editor

[← Overview](../README.md) · [Documentation](README.md) · Next: [Document templates →](document-templates.md)

A fast Markdown editor that shows, while you type, exactly how the document will print.

<img src="images/editor.png" width="900" alt="Editor and live preview side by side">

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
  before losing changes.
- **One window.** The open documents of the project shown are in the column on the right: a click
  shows one, ⌃1…⌃9 (Alt+1…9 on Windows and Linux) the first nine, ⌃Tab the one before, ⌘W closes it;
  drag to reorder, right click to open it in a new window or move it into a project. ⇧⌘D makes the
  column compact. The **project button** in the top bar (⌘J) switches project, and **Project / Edit**
  (⇧⌘H) switches between the project's page and its documents. Files outside any project are under
  **No project**. The windows, projects and documents open come back at the next start.
- The **path bar** beside the name: click to copy the path, ↗ to show it in Finder or Explorer.
- Double click a `.md` file to open it; command line export:
  `mdquillpress --export file.md [--out file.pdf] [--template id]`.
- English and Italian interface, light and dark theme.
