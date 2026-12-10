# Changelog

## 2.1.2 — 2026-12-10

- **Export PDF no longer under the column of open documents.** The toolbar's buttons drop their
  labels by the room the toolbar has, not by the window's width.

## 2.1.1 — 2026-12-10

- **Zoom.** ⌘+ and ⌘− (Ctrl on Windows and Linux), a pinch on the trackpad or ⌘/Ctrl + wheel act
  on the pane in use: in the text they change the font size, in the preview its zoom (50–300%).
  The status bar shows both values; a click goes back to the default. Zoomed in, the preview
  keeps the page width and scrolls sideways.
- **No watermark.** Beside **Watermark**, in the metadata of project, folder and document and in
  the front matter, the **None** box writes `watermark: ""`: no watermark, even when the template
  (for instance Confidential) or a level above sets one. An empty field still inherits.
- **Top bar across the whole window**: the column of open documents starts below it, Autosave
  and ⋮ sit at the right edge. The compact column keeps its toggle at the top.
- **Folders above.** In Folders and Table the name of the folder shown opens a menu of the folders
  above it; ⌘↑ (Ctrl+↑ on Windows and Linux) goes up, Folders clicked again goes to the top.
- Dialogs are centred left of the column of open documents; no Show in Folder in the project
  column.

## 2.1.0 — 2026-12-09

- **One window.** Projects and documents no longer open in windows of their own: one window holds
  the projects open, each with its page (home, folders, table, history) and its documents.
  - The **column on the right** lists the open documents of the project shown: a click shows one,
    ⌃1…⌃9 (Alt+1…9 on Windows and Linux) the first nine, ⌃Tab the one before; drag to reorder;
    a dot marks unsaved changes. ⇧⌘D makes it compact.
  - The **project button** in the top bar (⌘J) lists the projects of the window, those of other
    windows and the recent ones, to switch, open, create or close a project. **Project / Edit**
    (⇧⌘H) switches between a project's page and its documents.
  - Files outside any project are under **No project**; a file of a project opened from the Finder
    or Explorer goes to its project. Right click a document to open it in a new window, move it
    into a project or make its folder a project.
  - ⌘W closes the document (on a project's page, the project); ⇧⌘W the window.
  - Windows, projects and documents come back at the next start; projects not used for a day stay
    in the recent ones. Documents of projects not shown for ten minutes are unloaded to save memory.
  - **One top bar.** After the project button and Project / Edit, the bar shows the document's
    name, folder, read-only label and Autosave, or on a project's page the folder, path and search:
    the editor's toolbar lines up with the column of open documents.
- **User guide in the app.** **Help › User Guide** (F1) opens it in a window of its own: chapters on
  the left, search, pictures of the app, previous and next; in English and Italian. It covers the
  window, writing, templates and PDF, document templates, projects, statuses and versions, history
  and sharing, settings, shortcuts and common questions. The **Guide** button of the projects home
  opens it.
- **Markdown & Template Guide** (the sample document) rewritten around the window: top bar, open
  documents, views, windows and session, the project page, and a table of every shortcut.

## 2.0.3 — 2026-12-07

- **macOS: no Keychain prompt at start.** The project window asked whether tokens could be
  encrypted, and on macOS that question alone reads the app's key from the Keychain. Now the
  Keychain is used only when an access token to a server is saved or used.
- **macOS: no error at start** ("Cannot create BrowserWindow before app is ready") when the app is
  activated, for instance from the Dock, before it has finished starting.

## 2.0.2 — 2026-12-07

- **macOS: signed and notarized.** The app is signed with an Apple Developer ID and notarized by
  Apple, git of the `with-git` packages included: it opens straight away, without Open Anyway.
- Windows packages are not signed yet: at the first start choose **More info › Run anyway**.

## 2.0.1 — 2026-12-06

- **macOS: a downloaded app is no longer reported as damaged.** The packages are signed ad hoc
  (there is no Apple certificate yet): at the first opening macOS says it cannot verify the app;
  go to **System Settings › Privacy & Security** and click **Open Anyway** (on macOS 14 and
  earlier: right click the app › Open). 2.0.0 only offered Move to Trash; to open that one, run
  `xattr -dr com.apple.quarantine /Applications/mdQuillPress.app`.
- Tests run on Windows too (repository paths compared as the app does).

**Download: with or without git.** Every package comes in two flavours: the standard one uses the
git already installed (2.31 or later) for history and sharing; the one named `with-git` includes
its own git. Without any git everything works except history and sharing.

## 2.0.0 — 2026-12-06

**Download: with or without git.** Every package comes in two flavours: the standard one uses the
git already installed (2.31 or later) for history and sharing; the one named `with-git` includes
its own git. Without any git everything works except history and sharing.

- **Changing the language** takes effect at once in every open window again: the editor and project windows
  kept the old labels and tooltips until the app was restarted.
- **Project window, folder view: two buttons instead of four.** «+ New ▾», green, opens a menu with
  Document, From Template… and Folder, each with a line saying where it goes; «Metadata», violet with a
  folder icon, replaces «Folder Metadata». Both in the style of the editor's Metadata button.
- **The path beside the name**, the same in the editor (the document's folder, after its name) and
  in the project window's header (the project, or the folder shown): shortened when long, the
  whole path on hover, a click copies it, the ↗ button shows it in the folder. It replaces the
  folder link of the editor's bar, the path in its status bar and the path line of the project's
  home page.
- **Two print templates again, one for the preview and one for the PDF**, each with its default
  (Settings; template manager › Use as Default for the preview, the PDF or both). `template:` in
  the metadata names the template of both. The toolbar shows the preview's template after the eye
  (a chip, hidden in source-only view) and the PDF's beside Export PDF, without “Print:”; a check
  marks the document's own, italics a choice made in the window only. The picker has a Preview /
  PDF switch, badges for the defaults and the document's template, and “Make it the default”.
- **Images in the folder view** of the project window, with a thumbnail, size and date (PNG, JPEG,
  GIF, WebP, SVG); a click opens the image with the system's viewer, the context menu shows it in
  the folder. Folder cards count the images too.
- **Paste an image** in the editor: a screenshot or an image copied from a page is saved as
  `assets/image-<date>-<time>.png` next to the document and linked; an image file copied in the
  file manager is linked where it is. Text copied together with an image pastes as text. The
  document must have been saved once.
- **Shared template libraries**: a git repository with `print/` and `documents/` (and an optional
  `library.yml` with its name), added in Templates › Libraries… with an address and one of your
  identities (its access to the server). Its templates are searched after the project's and before
  the global ones, in every picker and in the manager. The server always wins: the library is
  updated at start, every 30 minutes, when the manager opens and with **Sync now**; what you save in
  it (Save as Template, the manager, Copy to Library) is committed and pushed at once. A refused
  push (no right to write, or someone changed it meanwhile) puts the library back to the server's
  state and shows the reason; without the right to write it becomes read only.
- **Template manager** with two tabs, **Print** and **Documents**, each listed by origin. The
  Documents tab edits a document template: name, description, title and file name patterns with an
  example, label of the title box, fields asked on creation, metadata (YAML), text; duplicate,
  copy to the project, show the folder, delete. **Export…** and **Import…** move a template of either
  kind as one `.mdqtemplate` file (checked on import: no paths out of the folder, size limits).
- **Save as Template…** (File and Templates menus, toolbar, ⋮ menu, document menu in the project
  window): name, short description, project or global, **Copy** or **Move** (not for a document
  with saved versions), title and file name patterns with placeholder buttons and an example,
  project metadata to carry (code, status, versions and history never), and the text, editable,
  where the document's title and dates are offered as `{{title}}` and `{{isodate}}`. Braces of the
  document stay literal (`\{{`); linked images are copied into the template's `assets/`.
- **Document templates**: **File › New from Template…** (⇧⌘N, toolbar, **From Template…** in the
  project window) opens the picker with the document templates by origin (project
  `.mdquill/templates/documents/`, global, built-in). The template asks for the title and its own
  fields; title and file name are composed with placeholders (`{{input}}`, `{{input.<field>}}`,
  `{{isodate}}`, `{{today}}`, `{{year}}`, `{{month}}`, `{{day}}`, `{{time}}`, `{{author}}`, `{{code}}`,
  `{{project}}`, `{{folder}}`, `{{title}}`; `\{{` for a literal one) and shown while typing. In a
  project the document gets the next code, its record and the template's metadata; outside, a new
  window with front matter. Built-in: **Dated note** (`2026-12-06 Title`), **Meeting minutes**,
  **Report**, **Procedure**, in English and Italian.
- **Template picker**: the two toolbar selectors are gone. **Print: …** in the toolbar and
  **Export PDF…** (⌘E) open a dialog with the templates by origin, search, and a preview of the
  document with the selected template; **Use this template for the document** writes `template:`
  (project record, or front matter). One template per document for preview and PDF: the separate
  default for the export is gone. A template that is not in the project offers **Copy to Project**.
  Templates menu: **Choose Print Template…** instead of the list.
- **Project templates**: print templates can live in the project (`.mdquill/templates/print/`)
  and go with it to whoever shares it; lookup order project → global → built-in, so a project
  template replaces one with the same id. The template manager, opened from a project, lists
  them by origin (project, global, built-in) and has **New in Project** and **Copy to Project**.
  Global templates moved to `<userData>/templates/print/` (moved by themselves at the first
  start); built-in ones to `templates/print/`.
- **History and sharing** (phase 1): a panel on the project home turns on the history of a project
  (a git repository in its folder, trusted, first commit listing the files) and shows the branch
  and the changes not recorded yet. Asks for name and email when git has none. Files are stored
  byte for byte on every system (`.gitattributes` `* -text`, no line ending conversion).
- Git: the system's one when it is 2.31 or later (on macOS the `/usr/bin` stub only with the
  Command Line Tools), else the one included in the new **with git** packages
  (`npm run dist:mac:git`, `dist:win:git`, `dist:linux:git`; `npm run fetch-git` for development).
- **History and sharing** (phase 2): **Create a Shared Repository in a Folder…** (a network share,
  say) or **Link to an Existing Repository…**, then **Synchronize** (commit listing the files,
  fetch, merge, push; tried again when the shared repository moved on). The panel tells what is
  to send and to receive and when the project was last synchronized; it looks for changes every
  5 minutes (can be turned off). **Clone Shared Project** (home page, and in the Project menu)
  copies a shared project to this computer and opens it.
- Conflicts: records of documents merge by themselves (versions of both sides kept); other files
  are resolved in a dialog, point by point (mine, theirs, both) or whole; **Cancel
  Synchronization** goes back to how things were.
- Closing a shared project's window synchronizes it (15 seconds at most); a conflict found then is
  given up and shown at the next opening.
- A shared repository in a folder cannot run its own programs (hooks) on the computers of the team.
- **History and sharing page** in the project window (new item in the side bar): the changes to
  every document, newest first, by day, with search and filters by document and author; versions
  by default, work saves too on request. Each version has **View**, **Print** and, in its menu,
  **Compare with Current** and **Restore…**. The sharing panel moved here from the project home.
- **View** opens a version in an editor window, read only, in all three modes (source, split,
  preview): its cartiglio is the one of that version (a watermark marks one that is not current),
  arrows go to the other versions; **Print** gives its archived PDF when there is one.
- **Restore** is now final: the document gets the text of that version back, the later versions
  are deleted and numbering goes on from it (restoring 1.1 from 2.0 shows 1.1; the next review
  is 1.2, the next approval 2.0). Asks to type the version number first. Deleted versions keep
  their git tag and their archived PDF (moved under `annullate/`), and a synchronization does not
  bring them back from a colleague's copy. The editor's history now has **View** in place of
  **Restore**.
- **Identities** (the avatar at the bottom of the side bar): name and email that sign changes and
  versions, and accesses to servers (server, user, personal token). One is the default; the first
  comes from git's global settings. Tokens are encrypted by the system (Keychain, DPAPI, Secret
  Service) and never stored in a project; where there is no system keyring they last until the app
  quits. The sharing panel chooses the identity the project **works as** (kept for this computer
  in the repository's own configuration); **Clone Shared Project** chooses one too.
- **Servers with a token** (HTTPS: GitHub, GitLab, Gitea, Bitbucket…): when a server asks for an
  access, **Sign in to <server>** asks for user and token (with where to create one and which
  permissions it needs), tries them on the repository, keeps them in the identity and goes on with
  the operation. The token reaches git as a header for that server only, through the environment:
  no helper program, nothing on the command line.
- SSH addresses use the computer's key and agent in batch mode (no prompt). Readable messages for
  the common failures: credentials refused, read-only access, repository not there or not visible,
  server not found, network, unknown SSH server, SSH key not loaded. Linking to a repository that
  cannot be read leaves the project as it was.
- **Clone Shared Project** copies only an mdQuillPress project: an empty repository, or one without
  a project at its top, is refused and nothing is left on disk (the copy is checked in a hidden
  folder first). **Link** wants an empty repository, or one with this same project (linked again
  after a move); a repository with anything else is refused.

## 1.4.0 — 2026-12-03

- **Projects**: a **Project** menu with **New Project…**, **Open Project…**, **Recent Projects**,
  **Projects Home** and **Example Project…**. A project keeps
  its data in `.mdquill/` (plain YAML: `project.yml`, one `folder.yml` per folder, one file per
  document under `meta/`); the Markdown files are not touched.
- Values inherited from the project, then each folder, then the document's metadata; the front
  matter of the file wins. Preview, PDF export, PDF file name and the command line use them.
- Project window: home (counts by status, warnings, recent documents), folders as cards, a table
  with sorting and filters, full-text search (case and accents ignored) that opens a document at
  the line found.
- Metadata forms for documents, folders and the project, with inherited values and their source;
  your own fields (text, list, date), usable as placeholders.
- Document codes: proposed from the file name, unique in the project, renaming offered when the
  file name no longer starts with the code; **New Document** proposes the next code of the folder.
- **Move to the project**: the front matter of a file moves into the project, same PDF.
- New document, new folder, rename and move from the project window; data follow, open windows
  too. A file moved outside the app is linked again by its content.
- In a project, `code`, `owner`, `approver` and `status` written plainly in the front matter win
  over inherited ones.
- **Example Project…** (Italian or English); guide chapter **Projects**.
- Launch: a splash picture, then the last project or the projects home (recent projects and
  documents, new or open project or document).
- Project window with a collapsed rail of coloured icons and tooltips; project title and search
  in the header; templates, general settings and a profile button (inactive for now) in the rail.
- Editor: the project button in the file bar is always there (**No project** opens the projects
  home); the front matter / metadata button has its own place and colour.
- True/false values in the front matter and metadata forms are checkboxes (reset to the default
  with ↺); on/off settings are switches.

## 1.3.0 — 2026-12-03

- PDF sections in any order: `sections` in `template.json` and a **Sections** list in the
  template manager (drag or arrows); the cover stays first.
- Revision history page ("cartiglio"): document data and history table from the front matter
  (`cartiglio:` with `version`, `date`, `history`; `code`, `status`, `owner`, `approver`), built-in
  layout or the template's `revisions.html` with `{{revisions.table}}`; on in Corporate; front
  matter `revisions: true/false`.
- Samples `cartiglio.md` and `cartiglio-lungo.md` (a history over several pages).
- Internal: document metadata resolved in one place (ready for project and folder defaults), git
  service for the main process limited to trusted repositories, automated tests (`npm test`).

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
