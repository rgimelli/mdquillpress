<div align="center">

<img src="build/icon.png" width="112" alt="mdQuillPress">

# mdQuillPress

### Scrivi in Markdown. Pubblica da professionista. Tieni ogni documento sotto controllo.

Un editor Markdown evoluto con **template**, **impaginazione PDF pronta per la stampa**,
**progetti documentali**, **workflow di approvazione** con **versioni** e **lavoro in team**: tutto
in un'unica app desktop, libera e open source.

[![Scarica per macOS](https://img.shields.io/badge/Scarica-macOS-111111?style=for-the-badge&logo=apple&logoColor=white)](https://github.com/rgimelli/mdquillpress/releases/latest)
[![Scarica per Windows](https://img.shields.io/badge/Scarica-Windows-0078D4?style=for-the-badge&logo=windows&logoColor=white)](https://github.com/rgimelli/mdquillpress/releases/latest)
[![Scarica per Linux](https://img.shields.io/badge/Scarica-Linux-E95420?style=for-the-badge&logo=linux&logoColor=white)](https://github.com/rgimelli/mdquillpress/releases/latest)

[![Ultima versione](https://img.shields.io/github/v/release/rgimelli/mdquillpress?label=versione&color=2563eb)](https://github.com/rgimelli/mdquillpress/releases/latest)
[![Licenza: GPL v3](https://img.shields.io/badge/licenza-GPL--3.0-16a34a)](LICENSE)
![Italiano · English](https://img.shields.io/badge/lingue-Italiano%20%C2%B7%20English-8b5cf6)

[Funzioni](#cosa-puoi-fare) · [Scarica](#scarica) · [In arrivo](#in-arrivo) · [Documentazione](docs/README.md) · *[Read in English](README.md)*

<img src="docs/images/editor.png" width="900" alt="L'editor di mdQuillPress: Markdown a sinistra, anteprima con il template Corporate a destra">

</div>

## Cosa puoi fare

<table>
<tr>
<td width="50%" valign="top">

### ✍️ [Scrivi con un editor evoluto](docs/editor.md)
Markdown con anteprima affiancata, tabelle, note, formule, diagrammi Mermaid, riquadri.
Incolla o trascina immagini, struttura, trova e sostituisci, salvataggio automatico.

</td>
<td width="50%" valign="top">

### 🧩 [Parti dai template](docs/document-templates.md)
Nuovi documenti da template personalizzabili (verbali, procedure, relazioni…) che chiedono
titolo e campi e compilano nomi, date e codici. Ogni documento può diventare un template.

</td>
</tr>
<tr>
<td valign="top">

### 🖨️ [PDF pronti per la stampa, con il tuo layout](docs/print-and-pdf.md)
Copertina, intestazione e piè di pagina con i tuoi dati e i numeri di pagina, indice,
numerazione dei capitoli, pagina delle revisioni, filigrana, logo. Template di export su misura.

</td>
<td valign="top">

### 🗂️ [Organizza progetti documentali](docs/projects.md)
Una cartella diventa un progetto: dati e template condivisi, campi tuoi, codici dei documenti,
ereditarietà da progetto e cartelle, tabella di tutti i documenti, ricerca nel testo.

</td>
</tr>
<tr>
<td valign="top">

### ✅ [Workflow di approvazione e versioni](docs/workflow-and-versions.md)
Bozza → In revisione → Approvato → Obsoleto. Versioni numerate, storico revisioni nel PDF,
PDF archiviati, confronto e ripristino di ogni versione.

</td>
<td valign="top">

### 👥 [Lavora in team](docs/teamwork.md)
Condividi un progetto da una cartella di rete o da GitHub, GitLab, Gitea, Bitbucket. Un clic
per sincronizzare, conflitti risolti passo passo, librerie di template condivise.

</td>
</tr>
</table>

<div align="center">
<img src="docs/images/pdf-pages.png" width="900" alt="Un PDF esportato con il template Corporate: copertina, storico revisioni, indice e una pagina di testo">
<br><sub>Un file Markdown, un clic: copertina, storico revisioni, indice, capitoli numerati, intestazione e piè di pagina.</sub>
</div>

## Perché mdQuillPress

- **File semplici, nessun vincolo.** I documenti sono Markdown, i dati del progetto YAML
  leggibile, lo storico è git standard. Tutto resta sul tuo disco o sul tuo server.
- **L'aspetto sta nel template, non nel testo.** Chi scrive scrive; un template dà a tutti i
  documenti del team la stessa impaginazione professionale.
- **Da una nota a un sistema documentale.** Parti da un file; aggiungi progetti, codici,
  approvazioni e versioni quando servono.
- **Funziona senza rete.** Font, diagrammi e formule sono inclusi: nessun servizio cloud.
- **Libero e open source** (GPL‑3.0), per macOS, Windows e Linux, in italiano e in inglese.

## Scarica

| Piattaforma | Pacchetto |
| --- | --- |
| **macOS** | `.dmg` per Apple Silicon e per Intel |
| **Windows** | installer (x64, ARM64) ed `.exe` portable |
| **Linux** | `AppImage` e `.deb` |

**[⬇ Scarica l'ultima versione](https://github.com/rgimelli/mdquillpress/releases/latest)**

> [!NOTE]
> **Con o senza git?** Ogni pacchetto esiste in due versioni.
> - **Standard** (più leggera): usa il git già presente sul computer (2.31 o successivo) per
>   [cronologia e condivisione](docs/teamwork.md). Senza git tutto il resto funziona.
> - **`with-git`**: include il suo git, niente da installare. Sceglila su Windows, o su un Mac
>   senza Command Line Tools, se ti servono versioni e lavoro in team.

Le build non sono ancora firmate con un certificato Apple o Microsoft, quindi la prima apertura
chiede una conferma:

- **macOS**: sposta l'app in Applicazioni e aprila; macOS dice che non può verificarla. Vai in
  **Impostazioni di Sistema › Privacy e sicurezza**, fai clic su **Apri comunque** accanto a
  mdQuillPress e conferma. (Su macOS 14 e precedenti: clic destro sull'app › **Apri**.)
- **Windows**: nell'avviso di SmartScreen scegli **Ulteriori informazioni › Esegui comunque**.

Per compilarla da te: [Build from source](docs/build.md).

## In arrivo

- 📄 **Esportazione in Word (.docx)**: lo stesso documento, con titoli, tabelle, immagini e dati,
  per chi deve continuare a lavorarci in Word.
- 📐 **Diagrammi draw.io**: disegna e modifica diagrammi con draw.io accanto al testo, conservati
  con il documento e stampati nel PDF.

Dettagli nella [roadmap](docs/roadmap.md).

## Documentazione

Le pagine di dettaglio sono in inglese; la guida completa in italiano è nell'app: **Aiuto › Guida
Markdown e template**.

| Area | Pagine |
| --- | --- |
| Per iniziare | [Editor](docs/editor.md) · [Template di documento](docs/document-templates.md) |
| Output | [Stampa e PDF](docs/print-and-pdf.md) · [Riferimento template e front matter](docs/reference.md) |
| Gestione documentale | [Progetti](docs/projects.md) · [Workflow e versioni](docs/workflow-and-versions.md) · [Lavoro in team](docs/teamwork.md) |
| Altro | [Roadmap](docs/roadmap.md) · [Build from source](docs/build.md) · [Changelog](CHANGELOG.md) |

## Licenza

Copyright © 2026 Riccardo Gimelli e collaboratori.

mdQuillPress è software libero, distribuito con la [GNU General Public License v3.0 o
successiva](LICENSE), SENZA ALCUNA GARANZIA; vedi la licenza per i dettagli. È costruito su
software libero e open source: vedi i [ringraziamenti](docs/build.md#acknowledgements) e
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

<sub>draw.io è un marchio di draw.io Ltd. Word è un marchio di Microsoft Corporation. mdQuillPress
non è realizzato né approvato da nessuna delle due.</sub>
