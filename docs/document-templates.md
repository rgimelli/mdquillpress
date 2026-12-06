# 🧩 Document templates

[← Overview](../README.md) · [Documentation](README.md) · Next: [Print and PDF →](print-and-pdf.md)

Every recurring document (minutes, procedures, reports, forms) starts from a template: the
structure is ready, names, dates and codes are filled in.

<img src="images/new-from-template.png" width="900" alt="New from Template: built-in templates, code and title, preview of the file to be created">

## Create a document

**File › New from Template…** (⇧⌘N), or **+ New › From Template…** in a project folder:

1. pick a template: empty document, dated note, meeting minutes, procedure, report, or your own;
2. type the title and the fields the template asks for;
3. the dialog shows the title and file name it will create, with the code proposed by the project
   (`PRC-004`), and creates the document where you are.

## Make your own

- **Save as Template…** turns the open document into a template: the title and the dates found in
  the text can become placeholders, linked images are copied with it.
- A template is a small folder: `template.yml` (name, description, title and file name patterns,
  fields, metadata) and `template.md` (the text), one per language if you like.
- Placeholders: `{{input}}`, `{{input.<field>}}`, `{{title}}`, `{{isodate}}`, `{{today}}`,
  `{{author}}`, `{{code}}`, `{{project}}`, `{{folder}}`… see the [reference](reference.md#document-templates).

## Where templates live

| Origin | Who sees it |
| --- | --- |
| **Project** | everyone who works on the project: it travels with it |
| **Shared library** | a team: a git repository of templates, synchronized ([Teamwork](teamwork.md#shared-template-libraries)) |
| **Global** | you, on this computer |
| **Built‑in** | everyone, read only |

**Templates › Manage Templates…** lists them by origin, with **Export** and **Import** as a
single `.mdqtemplate` file.
