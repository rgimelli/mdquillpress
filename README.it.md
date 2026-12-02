# mdQuillPress

*[Read in English](README.md)*

Editor Markdown libero e open source per **macOS e Windows** (anche Linux) con anteprima dal vivo
ed **esportazione PDF tramite template**: formato e margini, caratteri, colori, copertina, indice,
filigrana e **intestazione e piè di pagina** completamente personalizzabili con placeholder e
numeri di pagina.

**Scarica:** [GitHub Releases](https://github.com/rgimelli/mdquillpress/releases) — `.dmg` per macOS (Apple Silicon / Intel), installer e `.exe` portable per Windows.

## Funzionalità

- **Tre viste**: sorgente, affiancata (editor + anteprima, scorrimento sincronizzato), anteprima.
- **Editor** (CodeMirror 6): evidenziazione di Markdown, front matter YAML e codice; trova e
  sostituisci; cursori multipli; continuazione degli elenchi; scorciatoie di formato (grassetto,
  corsivo, titoli, elenchi, attività, citazioni, link, immagini, codice, tabelle); allineamento
  tabelle; trascinamento di immagini (link relativi); pannello struttura.
- **Markdown**: CommonMark + tabelle GFM, attività, note a piè di pagina, definizioni, riquadri
  (`::: warning` e `> [!NOTE]` di GitHub), formule (KaTeX), diagrammi (Mermaid), interruzioni di
  pagina (`\newpage`).
- **Esportazione PDF** con lo stesso motore dell'anteprima (Chromium), senza rete: font, Mermaid e
  KaTeX sono inclusi. Indice cliccabile, segnalibri PDF, metadati.
- **Template**: tre inclusi (Modern, Classic, Corporate) e i tuoi, creati e modificati nella
  gestione template (pagina, struttura, intestazione/piè di pagina a tre zone o HTML libero,
  variabili, logo, CSS, copertina), importabili come cartelle.
- **File**: nuovo, apri, recenti, salva, salva con nome, **salvataggio automatico**, ricarica se il
  file cambia su disco, avviso sulle modifiche non salvate, una finestra per documento.
- **Associazione ai file**: doppio clic su un `.md` lo apre in mdQuillPress.
- **Riga di comando**: `mdquillpress --export file.md [--out file.pdf] [--template id]`.
- **Due template alla volta**: uno per l'anteprima e uno per il PDF, scelti nella barra; i
  predefiniti si impostano in gestione template (**Predefinito anteprima**, **Predefinito PDF**) o
  nelle impostazioni. `template:` nel front matter li imposta entrambi.
- **Nome del file PDF per template**, con placeholder: es. `{{filestem}} - v{{version}}` oppure
  `{{isodate}} {{title}}`; la chiave `pdf-name` del front matter lo sostituisce.
- Dopo l'esportazione il PDF si apre nel visualizzatore interno (o nell'app predefinita);
  **Anteprima PDF** lo mostra senza salvarlo. L'anteprima mostra anche la copertina.
- **Bilingue, italiano e inglese**: interfaccia e menu, template inclusi (nomi, etichette come
  Titolo/Versione o Title/Version), titolo dell'indice, guida. La lingua segue il sistema o si
  sceglie da **Vista › Lingua**; i template seguono la lingua del documento (`lang: it` o
  `lang: en` nel front matter), altrimenti quella dell'interfaccia.
- **Barra del file** sopra la barra strumenti: clic sul nome per rinominare il file, **Sposta…** in
  un'altra cartella, **Salvataggio automatico** on/off (la stessa impostazione delle Impostazioni).
- **Editor del front matter** (pulsante nella barra, **Formato › Front matter…**): tutte le chiavi
  supportate con il valore attuale, le variabili del template e le altre chiavi del documento.
- **Indice con numeri di pagina** nel PDF; numerazione delle sezioni configurabile (livelli,
  separatore, suffisso: `number-depth`, `number-separator`, `number-suffix`).
- **File › Esempi › Guida**; **Aiuto › Informazioni** mostra la versione.
- Interfaccia in inglese (predefinita) o italiano; i nomi dei template inclusi restano in inglese.
- Tema chiaro e scuro.

Template, placeholder e front matter sono descritti in [README.md](README.md#templates) e nella
guida dentro l'app (**Aiuto › Guida Markdown e template**, file `samples/guida.md`).

## Compilare

```bash
npm install
npm start                 # avvio in sviluppo
npm run dist:mac          # .dmg/.zip macOS (arm64 + x64) in release/
npm run dist:win          # installer + versione portable Windows in release/
```

Le build non sono firmate: su macOS al primo avvio clic destro › Apri; su Windows SmartScreen
chiede conferma.

## Licenza e riconoscimenti

Copyright © 2026 Riccardo Gimelli e collaboratori.

mdQuillPress è software libero distribuito con licenza [GNU GPL versione 3](LICENSE) o, a tua
scelta, qualsiasi versione successiva (GPL-3.0-or-later), senza alcuna garanzia. Chi distribuisce
versioni modificate deve farlo con la stessa licenza, rendendo disponibili i sorgenti. È costruito solo con software libero e open
source (Electron, CodeMirror, markdown-it, highlight.js, Mermaid, KaTeX, DOMPurify, js-yaml,
pdf-lib, font Fontsource con licenza SIL OFL): tabella dei componenti in
[README.md](README.md#license-and-acknowledgements), elenco completo con i testi delle licenze in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) (anche da **Aiuto › Licenze di terze parti**).
