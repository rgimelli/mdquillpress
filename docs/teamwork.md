# 👥 Teamwork

[← Overview](../README.md) · [Documentation](README.md) · Next: [Reference →](reference.md)

Several people on the same project, each on their own computer, with the same documents,
templates and history.

<img src="images/history.png" width="900" alt="History and sharing: identity, sharing status and the changes to the documents">

## Share a project

- **Turn On History and Sharing** records every change of the project.
- Share it through a **folder on the network** (**Create a Shared Repository in a Folder…**) or
  a **git server**: GitHub, GitLab, Gitea, Bitbucket, your own (**Link to an Existing
  Repository…**).
- Colleagues use **Clone Shared Project** and are ready to work.

## Stay in sync

- **Synchronize** sends your changes and brings the others'; the app checks for news every few
  minutes and synchronizes when you close the project.
- **Conflicts** are resolved in a dialog, point by point (mine, theirs, both) or whole; records
  of documents merge by themselves. **Cancel Synchronization** goes back to how things were.

## Identities and servers

- An **identity** (name and email) signs changes and versions; you can have more than one.
- Server access with a **personal token**, stored encrypted by the system (Keychain, DPAPI,
  Secret Service), never in the project. SSH keys work too.

## Shared template libraries

A git repository of print and document templates that the whole team uses
(**Templates › Manage Templates… › Libraries…**): change a template once, everyone gets it.
