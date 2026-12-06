# 🗂️ Projects

[← Overview](../README.md) · [Documentation](README.md) · Next: [Workflow and versions →](workflow-and-versions.md)

A project is a folder of documents that share data, rules and templates: a quality system, a
product's manuals, a set of contracts or policies.

<img src="images/project-home.png" width="900" alt="Project home: overview by status and recently modified documents">

## Set things once

- **Project and folder data** (author, owner, approver, template, PDF name, your fields) are
  inherited by every document below; a document can still override them.
- **Your own fields**: text, list or date (department, customer, plant…), usable anywhere as
  placeholders: `{{department}}`.
- **Document codes** (`PRC-004`) proposed from a pattern and kept unique.
- **Project templates**, print and document, that travel with the project.

## Find and manage everything

- **Folders** with documents and images (with thumbnails), and a **+ New** menu to create a
  document, a document from a template or a folder in place.
- **Table** of every document: code, title, status, version, owner, approver, your fields, with
  filters and sorting.
- **Full‑text search** across the project.
- Rename and move documents and folders: their data follows them.

<img src="images/project-table.png" width="900" alt="Table of every document with status, version and owner">

<img src="images/project-folder.png" width="900" alt="A folder with the + New menu: document, from template, folder">

## Plain files

Your Markdown files are never rewritten by the project. The project data is readable YAML in a
hidden `.mdquill/` folder, ready for git: see the [reference](reference.md#project-files).
**Project › Example Project…** opens a ready‑made example to try.
