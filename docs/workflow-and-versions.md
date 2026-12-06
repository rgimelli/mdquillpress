# ✅ Workflow and versions

[← Overview](../README.md) · [Documentation](README.md) · Next: [Teamwork →](teamwork.md)

Controlled documents, without a document management server: every document knows its status,
its version and its history, and its PDF shows them.

<img src="images/workflow.png" width="900" alt="The status menu: Draft, In review, Approved, Obsolete">

## Statuses

**Draft → In review → Approved → Obsolete**, with *Back to draft* and *Reactivate*. The
toolbar shows the status and the usual next step (**Send for review**, **Approve**…). Editing a
document that is approved or in review brings it back to draft, so what is approved is
always what was approved.

## Versions

- Saving a version raises the minor number (0.1, 0.2, 1.1…); approving proposes the next major
  (1.0, 2.0…). Each version has a date, an author and a note of what changed.
- The **revision history page** of the PDF lists them, with owner and approver.
- An approved version can archive its **PDF**, so the printed copy of each version is kept.

## History

- The history of a document and of the whole project, by day, with search and filters by
  document and author.
- **View** any version read only (marked as not current), **Print** it, **Compare with
  Current**, **Restore** it.
- History is plain git inside the project folder: it can be read by any git tool.

See also [Teamwork](teamwork.md) to share this history with colleagues.
