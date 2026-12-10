# Getting started

mdQuillPress writes documents in **Markdown** and prints them to **PDF** with a professional look:
cover page, header and footer, contents, numbering, revision history page. Documents stay plain
`.md` files that any editor can read; the look lives in the **template**.

When documents grow in number, a folder can become a **project**: shared data (author, approver,
template…), document codes, approval statuses, versions and, when needed, a history shared with
the team.

## Your first document

1. **File › New** (⌘N) opens an empty document; **File › Open…** (⌘O) opens an `.md` file.
2. Write on the left: on the right the preview shows the document as it will print.
3. **File › Save** (⌘S) asks for a name and a folder the first time.
4. **File › Export PDF…** (⌘E) writes the PDF.

To try projects without touching your files, **Project › Example Project…** copies a ready-made
one into a folder of your choice.

## Where to find what

| You want to… | Go to |
| --- | --- |
| find your way around the window | [The window](#the-window) |
| format text, add images and tables | [Writing a document](#writing-a-document) |
| change how the PDF looks | [Templates and PDF](#templates-and-pdf) |
| start from ready-made minutes or a procedure | [Documents from templates](#documents-from-templates) |
| organize many documents | [Projects](#projects) |
| approve and number versions | [Statuses and versions](#statuses-and-versions) |
| work with other people | [History and sharing](#history-and-sharing) |

The Markdown syntax, with an example of everything, is in **Help › Markdown & Template Guide**.

# The window

Everything happens in one window: the **top bar** with the project and the document at the top,
the column of **open documents** on the right, the document or the project page in the middle.

![The window in Edit: top bar, editor and preview, open documents on the right](images/en/window.png)

## The top bar

From the left:

- the **project button** shows the current project and opens the selector (⌘J);
- **Project / Edit** (⇧⌘H) switches between the project's page and its documents;
- in **Edit**, the document shown follows:
  - the **file name**: click to rename it;
  - a **dot** when there are unsaved changes: click to save;
  - **read-only** when the file cannot be changed;
  - the **file's folder**: click to copy the path, ↗ to show it in Finder or Explorer;
  - **Autosave**: click to turn it on or off;
  - ⋮ with **Rename** and **Move…**;
- in **Project**, the folder you are looking at follows, with its path, the folder's commands and
  the search.

## The project selector

The project button (⌘J) opens the selector. Type to search, choose with the arrows and Enter:

- **Projects in this window** and **In other windows**: those already open, with how many
  documents they have open and how many unsaved;
- **No project**: the documents that belong to no project;
- **Recent**: the projects used lately;
- at the bottom **Home** (the projects home), **Open Project…**, **New Project…**, **Clone Shared
  Project…** and the example project.

![The project selector](images/en/selector.png)

## Open documents

The column on the right lists the open documents of the project shown:

- click to show one; ⌃1…⌃9 (Alt+1…9 on Windows and Linux) show the first nine, ⌃Tab the one
  before;
- ⌘W closes the document shown (with unsaved changes, it asks first);
- drag to reorder;
- right click: open the document in a new window, move it into a project, make a project of its
  folder;
- ⇧⌘D, or the button at the top of the column, makes it compact: each document keeps two letters
  of its code or name.

Documents that belong to no project are under **No project**. A file of a project, opened from
Finder or Explorer, goes straight to its project.

## More windows

One window is usually enough. To see two projects side by side, **Window › New Window** (⌥⌘N)
opens another, and **Window › Document in a New Window** moves the document shown there. The
**Window** menu lists the projects of each window.

When you quit, the app remembers the windows, projects and documents open and reopens them at the
next start. Documents of projects you have not looked at for a while are unloaded from memory and
reloaded when shown: in the column they stay in place.

# Writing a document

## The three views

From the toolbar or the **View** menu:

- **Source** (⌥⌘1): text only;
- **Split** (⌥⌘2): text and preview, scrolling together;
- **Preview** (⌥⌘3): preview only.

The preview uses the same template and the same engine as the PDF: what you see is what you print.

**Zoom**: ⌘+ and ⌘− (or a pinch on the trackpad, or ⌘ or Ctrl + wheel over the pane) act on the pane you are using: in the text they
change the font size, in the preview its zoom. The status bar shows both values; a click on one goes
back to the default. The text size is also in **Settings**.

## Formatting

The toolbar and the **Format** menu format the selected text: bold (⌘B), italic (⌘I),
strikethrough, code, link (⌘K), image, headings (⌘1…⌘6), lists, tasks, quotes, code blocks,
tables. Lists continue by themselves when you press Enter.

Tables are written with vertical bars; **Format › Format Table** (⌥⇧⌘T) lines up their text.
**Format › Page Break** (⌘Enter) starts a new page in the PDF.

::: tip
No need to remember the syntax: **Help › Markdown & Template Guide** opens a document with an
example of everything (text, notes, callouts, tables, code, diagrams, math).
:::

## Images

Drag an image into the text, or **paste** it (⌘V): a screenshot or an image copied from a web
page. It is saved in the `assets/` folder next to the document and linked with a relative path,
so the document can move with its images. The document must have been saved once.

## Finding your way

- **Edit › Find…** (⌘F) and **Replace…** (⌥⌘F) search the document.
- **View › Outline** (⇧⌘O) lists the headings: click one to jump there.

## Saving, renaming, moving

- **Autosave**, in the top bar, saves documents that already have a name while you write. Change
  the delay in the [settings](#settings).
- Click the document's name to rename it; **⋮ › Move…** takes it to another folder. In a project
  its data follow it.
- If the file changes on disk (another program, a synchronization), the app reloads it; if you
  had unsaved changes, it asks what to do.

## Metadata and front matter

The document's data (title, author, version, template…) live in the **front matter**, the YAML
block at the top of the file, or, in a project, in the project's metadata. The toolbar's
**Metadata** button, or **Format › Front Matter…** (⌥⌘P), shows them in a form: no YAML to write.
In a project, inherited values are shown in grey, with where they come from.

# Templates and PDF

The **template** decides how the PDF looks: page size and margins, fonts and colors, cover page,
header and footer with page numbers, contents, section numbering, revision history page,
watermark, PDF file name. Three are built in: **Modern**, **Classic** and **Corporate**.

## Choosing the template

The toolbar shows two templates: the **preview**'s and the **PDF**'s (usually the same). Click to
open the list, with a preview of **your** document in each template. The choice can:

- hold only while the document is open;
- be saved in the document (**Use for the document**);
- become the default.

A project can set the template of all its documents (see [Projects](#projects)).

## Exporting

- **File › Export PDF…** (⌘E) writes the PDF; its name comes from the template or the document.
- **File › PDF Preview** (⌘P) shows it without saving.
- What happens after the export (show the PDF, open it in the default app, nothing) is set in the
  [settings](#settings).

The PDF is made offline: fonts, diagrams and math are built into the app.

## Cover, contents and revision history page

In the front matter, or the metadata, a few values turn parts of the PDF on and off:

| Key | Effect |
| --- | --- |
| `toc: true` | table of contents with page numbers |
| `cover: false` | no cover page |
| `revisions: true` | revision history page |
| `number-sections: true` | numbered headings: 1, 1.1… |
| `watermark: Confidential` | watermark |
| `watermark: ""` | no watermark, even if the template has one |

## Creating and changing templates

**Templates › Manage Templates…** lists print and document templates. Built-in ones cannot be
changed: **Duplicate** one and change the copy. For each you set the page, fonts, colors, cover,
header and footer, sections and their order; HTML and CSS are there for whoever wants them.
**Export…** and **Import…** hand a template to a colleague as a single file.

# Documents from templates

A **document template** is a document already set up: minutes, procedure, report, dated note. It
asks for the title and fields and fills in names, dates and codes.

## Creating a document from a template

1. **File › New from Template…** (⇧⌘N), or **+ New › From Template…** in a project folder.
2. Choose the template (double click to create it at once).
3. Type the title and the fields it asks for: below you see the file name and code it will use.
4. **Create**.

## Making your own

**File › Save as Template…** turns the open document into a template: the title and the dates
found in the text can become fields, linked images are copied.

A template can live:

| Where | Who sees it |
| --- | --- |
| in the **project** | everyone who works on the project |
| in a **shared library** | the team that uses the library |
| on the **computer** | only you |
| among the **built-in** ones | everyone, read-only |

# Projects

A **project** is a folder of documents with data in common. Author, approver, template, PDF name
and the fields you define are written once for the project or for a folder, and every document
inherits them.

## Creating and opening

- **Project › New Project…** turns a folder, empty or not, into a project.
- **Project › Open Project…** (⌥⇧⌘O) opens one; the selector (⌘J) does the same.
- **Project › Close Project** takes it out of the window; it stays among the recent ones.
- **Project › Projects Home** shows recent projects and documents.

The project's data live in the hidden folder `.mdquill/` next to the documents. The Markdown files
are not changed.

## The project page

In **Project** the window shows the project page. The bar on the left leads to:

- **Home**: overview by status and recently modified documents;
- **Folders**: folders, documents and images;
- **Table**: every document, with code, title, status, version, owner, approver and your fields;
  filter and sort it;
- **History and sharing**: see [History and sharing](#history-and-sharing);
- **Search** (⌘F): in the names and text of every document;
- **Project Settings**, **Templates**, **Settings** and **Identities**.

Click a document to open it in **Edit**.

![A project's home page](images/en/project-home.png)

![The table of documents](images/en/project-table.png)

## Folders and new documents

The bar names the folder shown: a click opens the list of the folders above it, up to
**Folders**, to go back up; ⌘↑ goes up one level, and clicking **Folders** again in the bar on the
left goes back to the top. The same works in the **Table**.

Inside a folder, **+ New** creates a document (with the proposed code), a document from a
template or a subfolder. Right click a document or a folder to rename or move it: its data follow
it, and an open document keeps working.

![A folder with the + New menu](images/en/project-folder.png)

## Shared and inherited data

A value is read from the project, then from each folder down to the document's, then from the
document's metadata; **the front matter of the file always wins**.

- **Project Settings** sets the values of every document and defines your own fields (text, list
  or date), usable in templates as `{{key}}`.
- **Metadata** (in the bar, inside a folder) sets the values of that folder and its subfolders.
- The editor's **Metadata** button shows the document's values: grey ones are inherited. **Move to
  the project** moves the front matter of the file into the project.
- An empty field inherits the value from the level above. For the **watermark**, the **None** box
  removes it, even when the template or a level above sets one.

## Document codes

Each document can have a code, for example `PRC-004`, proposed from the start of its file name. A
code belongs to one document only; when the code and the file name differ, renaming is offered.
**+ New › Document** proposes the next free code of the folder.

# Statuses and versions

In a project every document has a **status** and a **version**, which appear in the PDF.

## Statuses

**Draft → In review → Approved → Obsolete**. The toolbar shows the status: click it to open the
list; next to it, a button offers the next step (**Send for review**, **Approve**…).

![A document's status](images/en/status.png)

Editing a document that is approved or in review brings it back to draft when saved: what shows
as approved is always the approved text.

## Versions

- **Save version** records the current text with a note of what changed and raises the minor
  number (0.1, 0.2…).
- **Approve** proposes the next major number (1.0, 2.0…) and can archive the version's PDF.
- The PDF's **revision history page** lists the versions with date, author, owner and approver.

## A document's history

Click the version number in the toolbar to open the **version history**: you can **view** a
version (read-only), **print** it, **compare** it with the current text and **restore** it. To keep
the text of every version the project needs its history (git): see the next chapter.

# History and sharing

The project's history records every change and lets you share the project with the team. It runs
on **git**, included in some downloads of the app or installed on the computer.

## Turning history on

On the project page, **History and sharing › Turn On History and Sharing**. From then on changes
and versions are recorded; the **Changes to the documents** list shows them by day, with search
and filters by document and author.

![History and sharing](images/en/history.png)

## Sharing the project

- **Create a Shared Repository in a Folder…**: a network folder everyone can reach.
- **Link to an Existing Repository…**: a git server (GitHub, GitLab, Gitea, Bitbucket or your
  own).
- Colleagues use **Project › Clone Shared Project…** and are ready.

## Synchronizing

**Synchronize** sends your changes and brings the others'; the app checks for news every few
minutes and synchronizes when you close the project. When two people changed the same place,
**Resolve conflicts** shows the differences: for each, keep yours, theirs or both. **Cancel
Synchronization** puts everything back as it was.

## Identities and access

An **identity** (name and email) signs changes and versions; you can have more than one (bar on
the left, **Identities**). Servers are reached with a **personal token**, stored encrypted by the
system (Keychain, DPAPI, Secret Service) and never in the project; SSH addresses use the
computer's key.

# Settings

**mdQuillPress › Settings…** (⌘,; on Windows and Linux **File › Settings…**, Ctrl+,):

- **Language** (or the system's) and **Theme**: light, dark or the system's;
- **Autosave** and its delay in seconds;
- **Editor font size**, **Line numbers**, **Word wrap**, **Synchronized scrolling**;
- default **Template of the preview** and **Template of the PDF**;
- **After export**: show the PDF in mdQuillPress, open it in the default app, or do nothing.

# Keyboard shortcuts

On Windows and Linux ⌘ is Ctrl, ⌥ is Alt and ⇧ is Shift; ⌃1…⌃9 become Alt+1…9, ⌃Tab stays
Ctrl+Tab.

| Action | Keys |
| :--- | :--- |
| User guide | F1 |
| Go to project | ⌘J |
| Project / Edit | ⇧⌘H |
| Document 1…9 of the column | ⌃1…⌃9 |
| Previous document | ⌃Tab |
| Compact column of open documents | ⇧⌘D |
| Folder above (Folders, Table) | ⌘↑ |
| Close document / window | ⌘W / ⇧⌘W |
| New window | ⌥⌘N |
| New, new from template | ⌘N, ⇧⌘N |
| Open, save, save as | ⌘O, ⌘S, ⇧⌘S |
| Open project | ⌥⇧⌘O |
| Export PDF, PDF preview | ⌘E, ⌘P |
| Source, Split, Preview | ⌥⌘1, ⌥⌘2, ⌥⌘3 |
| Outline | ⇧⌘O |
| Zoom in, zoom out (text or preview) | ⌘+, ⌘− |
| Find, replace | ⌘F, ⌥⌘F (Ctrl+H) |
| Bold, italic, strikethrough | ⌘B, ⌘I, ⇧⌘X |
| Inline code, link, image | ⌘\`, ⌘K, ⇧⌘I |
| Paragraph, headings 1…6 | ⌘0, ⌘1…⌘6 |
| Bulleted, numbered, task list | ⇧⌘8, ⇧⌘7, ⇧⌘9 |
| Quote, code block | ⇧⌘., ⌥⌘C |
| Table, format table | ⌥⌘T, ⌥⇧⌘T |
| Page break | ⌘Enter |
| Front matter / metadata | ⌥⌘P |
| Settings | ⌘, |

# Questions

## Does the app change my Markdown files?

No, apart from what you write. Project data live in `.mdquill/`, next to the documents; the `.md`
files stay readable in any editor.

## Where does the PDF go?

Where you choose: **File › Export PDF…** asks where to save it, proposing the document's folder and
the name set by the template or the document (`pdf-name`).

## History says git is missing

History and sharing need git. On macOS install the Command Line Tools (`xcode-select --install` in
Terminal) or git from git-scm.com; on Windows Git for Windows; on Linux your distribution's
package. Or download mdQuillPress with git included.

## I moved a file outside the app and the project cannot find it

If its content has not changed, the project finds it again by itself. Otherwise the project's home
page lists its data as orphaned: rename or move files from the app, with a right click on the
project page.
