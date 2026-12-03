# Changelog

## 1.2.1 — 2026-12-03

- Linux: the .deb package now builds (package maintainer set); first public release with
  downloadable builds for macOS, Windows and Linux.

## 1.2.0 — 2026-12-02

- File bar above the toolbar: rename, move, autosave toggle.
- Front matter editor dialog (toolbar and Format menu).
- Section numbering: `number-depth`, `number-separator`, `number-suffix` (front matter and
  template manager).
- Page numbers in the PDF table of contents (`toc-pages: false` to turn them off).
- English is the default language; built-in template names stay in English; on macOS the system
  menu items follow the chosen language.
- File › Samples › Guide; Help › About with version details.
- License: GNU GPL v3 or later (GPL-3.0-or-later), replacing MIT before the first public release.

## 1.1.0 — 2026-12-02

- Separate templates for the live preview and for the PDF: two toolbar selectors, and
  **Default for Preview** / **Default for PDF** in the template manager and in Settings.
- PDF file name pattern per template (`fileName`, with placeholders) and front matter `pdf-name`;
  new placeholders `{{isodate}}`, `{{year}}`, `{{filestem}}`.
- Fully bilingual (English/Italian): all menus, **View › Language** with immediate reload,
  translated built-in templates (`i18n` in template.json), labels follow the document `lang`.
- Responsive toolbar.

## 1.0.1 — 2026-12-02

- The live preview shows the template's cover page, as in the PDF.
- After **Export PDF** the file opens in the built-in PDF viewer (setting: in mdQuillPress, default app, or nothing).
- The **PDF Preview** toolbar button now has a label.

## 1.0.0 — 2026-12-02

First release: editor with source/split/preview views, live preview, PDF export through
templates (Modern, Classic, Corporate), template manager, autosave, file association,
command-line export, English and Italian UI.
