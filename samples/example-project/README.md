# Example project

This folder is an mdQuillPress **project**: the hidden `.mdquill/` folder holds the project settings, the values of each folder and the metadata of each document.

## Things to try

- **Project › Open Project…** (or the project name button in the file bar) opens the project window: home, folders, table and search.
- **Project Settings**: author, approver, template and PDF name apply to every document.
- **Procedures › Purchasing** sets its own owner: open *PRC-001* and look at **Format › Front Matter…**, which in a project opens *Document Metadata*: grey values are inherited, with where they come from.
- *PRC-003* still has its front matter in the file: in the metadata dialog, **Move to the project** moves it into `.mdquill/` and the PDF does not change.
- *FRM-001* has no metadata yet: the home page counts it as **without metadata**.
- **New Document** in a folder proposes the next code.

The front matter of a file always wins over project and folder values.
