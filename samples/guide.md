---
title: mdQuillPress Guide
subtitle: Markdown, templates and PDF export
author: mdQuillPress
version: "1.0"
footer: User guide
toc: true
---

# Writing

mdQuillPress edits plain Markdown files: what you save is a normal `.md` file that any other
editor can open. The preview on the right uses the selected **template**, the same one that lays out
the PDF.

## Text

You can write **bold**, *italic*, ~~strikethrough~~, `inline code`, [links](https://commonmark.org)
and footnotes[^1]. Typographic quotes and dashes -- like these -- are applied automatically.

- Bulleted lists
  - nested
- [x] Task lists
- [ ] still to do

1. Numbered lists
2. keep their numbers

Term
: Definition lists are supported too.

[^1]: Footnotes go at the end of the document.

## Notes and warnings

> [!NOTE]
> GitHub-style alerts become highlighted boxes.

::: warning Watch out
The `::: kind Title` syntax works as well: note, tip, info, important, warning, caution, danger.
:::

> An ordinary quote stays a quote.

## Tables

| Shortcut | macOS | Windows |
| :--- | :---: | :---: |
| Bold | ⌘B | Ctrl+B |
| Export PDF | ⌘E | Ctrl+E |
| PDF preview | ⌘P | Ctrl+P |
| Format table | ⌥⇧⌘T | Ctrl+Shift+Alt+T |

## Code, diagrams and formulas

```js
// Code blocks are highlighted
function greet(name) {
  return `Hello, ${name}!`;
}
```

```mermaid
flowchart LR
    MD["document.md"] --> R["renderer"]
    R --> P["preview"]
    R --> T["template"] --> PDF["PDF"]
```

Inline math $E = mc^2$ and display math:

$$
\int_0^1 x^2\,dx = \frac{1}{3}
$$

\newpage

# Templates

A template decides page size, margins, fonts, colors, header, footer, cover page, contents and
watermark. Choose it from the toolbar, or in the front matter with `template: corporate`.
Manage templates with **Templates › Manage Templates…**: built-in ones are read-only, duplicate
one to change it.

## Front matter

The YAML block at the top of the file holds the document data used by the template:

```yaml
---
title: Integration plan        # otherwise a single "#" heading is the title
subtitle: Phase 2
author: Jane Doe
date: 2026-11-30
version: "Draft 2"             # quote values that look like numbers
footer: Integration plan       # any key can be used in header and footer
watermark: Confidential
template: corporate
toc: true                      # table of contents (toc-depth, toc-title)
cover: false                   # cover page on/off, when the template has one
number-sections: true
number-depth: 2                # "#" → 1, "##" → 1.1
number-suffix: "."             # 1.1.
pdf-name: "{{isodate}} {{title}}"  # PDF file name (else the template's)
lang: en                       # language of template labels
header:                        # override the template header for this document
  left: "{{title}}"
  right: "Rev. {{version}}"
footer: false                  # or remove it
---
```

## Placeholders

Header, footer, cover page and watermark are small templates with placeholders:

| Placeholder | Value |
| --- | --- |
| `{{title}}`, `{{author}}`, `{{anykey}}` | front matter or template variable |
| `{{page}}`, `{{pages}}` | page number and total (header and footer) |
| `{{today}}`, `{{isodate}}`, `{{filename}}`, `{{filestem}}` | today's date, file name |
| `{{logo}}` | the template's logo image |
| `{{version \| date}}` | the first non-empty value |
| `{{version ? "Version" : "Date"}}` | a condition |
| `{{#if author}}…{{else}}…{{/if}}` | a conditional block |

## Page breaks

A paragraph with only `\newpage` (or `\pagebreak`) starts a new page in the PDF.
