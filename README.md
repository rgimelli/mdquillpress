<div align="center">

<img src="build/icon.png" width="112" alt="mdQuillPress">

# mdQuillPress

### Write in Markdown. Publish like a pro. Keep every document under control.

An advanced Markdown editor with **templates**, **print‑ready PDF layouts**, **document projects**,
an **approval workflow** with **versioning**, and **teamwork**: all in one desktop app, free and
open source.

[![Download for macOS](https://img.shields.io/badge/Download-macOS-111111?style=for-the-badge&logo=apple&logoColor=white)](https://github.com/rgimelli/mdquillpress/releases/latest)
[![Download for Windows](https://img.shields.io/badge/Download-Windows-0078D4?style=for-the-badge&logo=windows&logoColor=white)](https://github.com/rgimelli/mdquillpress/releases/latest)
[![Download for Linux](https://img.shields.io/badge/Download-Linux-E95420?style=for-the-badge&logo=linux&logoColor=white)](https://github.com/rgimelli/mdquillpress/releases/latest)

[![Latest release](https://img.shields.io/github/v/release/rgimelli/mdquillpress?label=release&color=2563eb)](https://github.com/rgimelli/mdquillpress/releases/latest)
[![License: GPL v3](https://img.shields.io/badge/license-GPL--3.0-16a34a)](LICENSE)
![English · Italiano](https://img.shields.io/badge/languages-English%20%C2%B7%20Italiano-8b5cf6)

[Features](#what-you-can-do) · [Download](#download) · [Coming next](#coming-next) · [Documentation](docs/README.md) · *[Leggi in italiano](README.it.md)*

<img src="docs/images/editor.png" width="900" alt="The mdQuillPress editor: Markdown on the left, the live preview with the Corporate template on the right">

</div>

## What you can do

<table>
<tr>
<td width="50%" valign="top">

### ✍️ [Write with an advanced editor](docs/editor.md)
Markdown with live preview side by side, tables, footnotes, math, Mermaid diagrams, callouts.
Paste or drop images, outline, search and replace, autosave.

</td>
<td width="50%" valign="top">

### 🧩 [Start from templates](docs/document-templates.md)
New documents from customizable templates (minutes, procedures, reports…) that ask for
title and fields and fill in names, dates and codes. Turn any document into a template.

</td>
</tr>
<tr>
<td valign="top">

### 🖨️ [Print‑ready PDF, your layout](docs/print-and-pdf.md)
Cover page, header and footer with your data and page numbers, table of contents, section
numbering, revision history page, watermark, logo. Design your own export templates.

</td>
<td valign="top">

### 🗂️ [Organize document projects](docs/projects.md)
A folder becomes a project: shared data and templates, your own fields, document codes,
inheritance from project and folders, a table of every document, full‑text search.

</td>
</tr>
<tr>
<td valign="top">

### ✅ [Run an approval workflow with versions](docs/workflow-and-versions.md)
Draft → In review → Approved → Obsolete. Numbered versions, revision history in the PDF,
archived PDFs, compare and restore any version.

</td>
<td valign="top">

### 👥 [Work as a team](docs/teamwork.md)
Share a project through a network folder or GitHub, GitLab, Gitea, Bitbucket. One click to
synchronize, guided conflict resolution, shared template libraries.

</td>
</tr>
</table>

<div align="center">
<img src="docs/images/pdf-pages.png" width="900" alt="A PDF exported with the Corporate template: cover, revision history, table of contents and a page of text">
<br><sub>One Markdown file, one click: cover, revision history, contents, numbered sections, header and footer.</sub>
</div>

## Why mdQuillPress

- **Plain files, no lock‑in.** Documents are Markdown, project data is readable YAML, history is
  standard git. Everything stays on your disk or your own server.
- **The look is in the template, not in the text.** Writers write; one template gives every
  document of the team the same professional layout.
- **From a single note to a managed document system.** Start with one file; grow into projects,
  codes, approvals and versions when you need them.
- **Works offline.** Fonts, diagrams and math are built in: no cloud service required.
- **Free and open source** (GPL‑3.0), for macOS, Windows and Linux, in English and Italian.

## Download

| Platform | Package |
| --- | --- |
| **macOS** | `.dmg` for Apple Silicon and for Intel |
| **Windows** | installer (x64, ARM64) and portable `.exe` |
| **Linux** | `AppImage` and `.deb` |

**[⬇ Get the latest release](https://github.com/rgimelli/mdquillpress/releases/latest)**

> [!NOTE]
> **With or without git?** Every package comes in two flavours.
> - **Standard** (smaller): uses the git already on your computer (2.31 or later) for
>   [history and sharing](docs/teamwork.md). Without git, everything else works.
> - **`with-git`**: includes its own git, nothing else to install. Choose it on Windows, or on a
>   Mac without the Command Line Tools, if you want versions and teamwork.

Builds are not signed with an Apple or Microsoft certificate yet, so the first opening needs a
confirmation:

- **macOS**: move the app to Applications and open it; macOS says it cannot verify it. Go to
  **System Settings › Privacy & Security**, click **Open Anyway** next to mdQuillPress and confirm.
  (On macOS 14 and earlier: right click the app › **Open**.)
- **Windows**: in the SmartScreen prompt choose **More info › Run anyway**.

To build it yourself see
[Build from source](docs/build.md).

## Coming next

- 📄 **Export to Word (.docx)**: the same document, with headings, tables, images and its data,
  for whoever needs to keep working in Word.
- 📐 **draw.io diagrams**: draw and edit diagrams with draw.io beside your text, kept with the
  document and printed in the PDF.

See the [roadmap](docs/roadmap.md) for details.

## Documentation

| Area | Pages |
| --- | --- |
| Getting started | [Editor](docs/editor.md) · [Document templates](docs/document-templates.md) |
| Output | [Print and PDF](docs/print-and-pdf.md) · [Template and front matter reference](docs/reference.md) |
| Document management | [Projects](docs/projects.md) · [Workflow and versions](docs/workflow-and-versions.md) · [Teamwork](docs/teamwork.md) |
| More | [Roadmap](docs/roadmap.md) · [Build from source](docs/build.md) · [Changelog](CHANGELOG.md) |

The complete guide is also inside the app: **Help › Markdown & Template Guide**.

## License

Copyright © 2026 Riccardo Gimelli and contributors.

mdQuillPress is free software under the [GNU General Public License v3.0 or later](LICENSE). It is
distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; see the license for
details. It is built on free and open source software: see
[acknowledgements](docs/build.md#acknowledgements) and
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

<sub>draw.io is a trademark of draw.io Ltd. Word is a trademark of Microsoft Corporation. mdQuillPress
is not made or endorsed by either.</sub>
