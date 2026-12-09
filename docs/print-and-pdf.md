# 🖨️ Print and PDF

[← Overview](../README.md) · [Documentation](README.md) · Next: [Projects →](projects.md)

Professional PDFs from plain Markdown: the layout lives in a template, so every document looks
right and the whole team prints the same way.

<img src="images/pdf-pages.png" width="900" alt="Cover page, revision history, contents and a text page of the same PDF">

## What a template controls

- **Page**: size, orientation, margins.
- **Cover page**: logo, title, subtitle, version, company data: any field, in your own HTML.
- **Header and footer**: left, center and right areas, or your own HTML, with any document data
  (`{{title}}`, `{{doc.code}}`, `{{version}}`…) and **page numbers** (`{{page}} / {{pages}}`).
- **Table of contents** with page numbers, clickable, and PDF bookmarks.
- **Section numbering**: levels, separator and suffix (`1.2.`).
- **Revision history page**: code, status, owner, approver, date and the table of versions.
- **Order of the parts**: cover, revision page, contents, text, dragged into place.
- **Watermark** (`Confidential`, `Draft`…), fonts, colors and CSS.
- **PDF file name**: e.g. `{{doc.code}} - {{title}}` or `{{isodate}} {{title}}`.
- **Languages**: labels such as *Title/Titolo* follow the document's language.

Three templates are built in (**Modern**, **Classic**, **Corporate**). Duplicate one or start
from **+ New** in the template manager and change everything without writing code; the HTML and
CSS are there when you want them.

<img src="images/template-manager.png" width="900" alt="The template manager: general data, page, sections">

## Choosing a template

The toolbar shows the template of the preview and the one of the PDF. A click opens the picker,
with a preview of **your** document in each template; the choice holds while the document is open, is
saved in the document (**Use for the document**), or becomes the default. A project can set one for
all its documents.

<img src="images/template-picker.png" width="900" alt="The template picker with Preview and PDF switch">

## Exporting

**Export PDF** (⌘E) uses Chromium, the same engine as the preview, **offline**: fonts, Mermaid
and KaTeX are included. The PDF gets document metadata and opens in the built‑in viewer;
**PDF Preview** shows it without saving. Every key and placeholder is in the
[reference](reference.md).
