# 🛠️ Build from source

[← Overview](../README.md) · [Documentation](README.md)

Requirements: Node.js 22+ and npm (the CI builds with Node.js 24).

```bash
npm install
npm start                 # run in development
npm test                  # tests (node:test); npm run test:update-golden after an intended output change
npm run dist:mac          # macOS .dmg/.zip (arm64 + x64) in release/
npm run dist:win          # Windows installers (x64, arm64) + portable in release/
npm run dist:linux        # Linux AppImage and .deb in release/
node scripts/build.mjs && npx electron . --export samples/guide.md --out /tmp/guide.pdf
```

**Signing.** The released macOS packages are signed with a Developer ID certificate, with the
hardened runtime (`build/entitlements.mac.plist`), and notarized: in CI, electron-builder does it
when the secrets `CSC_LINK` (the `.p12` in base64), `CSC_KEY_PASSWORD`, `APPLE_ID`,
`APPLE_APP_SPECIFIC_PASSWORD` and `APPLE_TEAM_ID` are set. A local build without `CSC_LINK` is
signed ad hoc after packing (`scripts/adhoc-sign.cjs`): a downloaded copy then opens only through
System Settings › Privacy & Security › Open Anyway. Windows packages are not signed yet:
SmartScreen asks for confirmation.

## Project layout

| Path | Content |
| --- | --- |
| `src/main` | Electron main process: windows, files, menu, settings, templates, PDF export, git |
| `src/preload` | Context-isolated bridges |
| `src/renderer` | Editor UI, preview frame, export layout window, template manager, user guide window |
| `help` | The user guide (`en.md`, `it.md`) and its pictures, shown by Help › User Guide |
| `src/shared` | Markdown rendering, front matter and metadata, placeholders, layout, i18n |
| `templates` | Built-in templates |
| `scripts` | Build (esbuild) and third-party notices generator |
| `test` | Tests; `test/golden` holds the expected output of the document composition |

## Known limitations

- Header and footer also appear on the first text page; with a cover page, page numbers start
  after the cover.
- Windows builds are produced by electron-builder and have not yet been tested on a real machine.

## Acknowledgements

It is built entirely on free and open source software. Thanks to the authors of:

| Component | Used for | License |
| --- | --- | --- |
| [Electron](https://www.electronjs.org) (Chromium, Node.js) | Desktop runtime, PDF printing | MIT (Chromium: BSD-3-Clause and others) |
| [CodeMirror 6](https://codemirror.net) | Editor | MIT |
| [markdown-it](https://github.com/markdown-it/markdown-it) and plugins (footnote, deflist, container, task-lists, anchor, texmath) | Markdown rendering | MIT, ISC, Unlicense |
| [highlight.js](https://highlightjs.org) | Code highlighting | BSD-3-Clause |
| [Mermaid](https://mermaid.js.org) | Diagrams | MIT (bundles elkjs, EPL-2.0) |
| [KaTeX](https://katex.org) | Math | MIT |
| [DOMPurify](https://github.com/cure53/DOMPurify) | HTML sanitizing | Apache-2.0 / MPL-2.0 |
| [js-yaml](https://github.com/nodeca/js-yaml) | Front matter | MIT |
| [pdf-lib](https://pdf-lib.js.org) | Cover page merge, PDF metadata | MIT |
| [Fontsource](https://fontsource.org): Inter, Source Serif 4, JetBrains Mono, Karla, Rubik, Roboto | Fonts | SIL OFL 1.1 |
| [esbuild](https://esbuild.github.io), [electron-builder](https://www.electron.build) | Build and packaging (not shipped) | MIT |

The complete list, with versions and the full license texts of every shipped package and its
dependencies, is in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md) (regenerate it with
`npm run notices`), also available from **Help › Third-Party Licenses**.

The Corporate template layout is inspired by the author's earlier `md2pdf` script (pandoc +
headless Chrome).
