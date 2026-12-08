---
title: Guida a mdQuillPress
subtitle: Markdown, template ed esportazione PDF
author: mdQuillPress
version: "1.0"
footer: Guida
toc: true
---

# Scrivere

mdQuillPress modifica file Markdown semplici: quello che salvi è un normale file `.md` che qualsiasi
altro editor può aprire. L'anteprima a destra usa il **template** scelto, lo stesso che impagina il PDF.

## Testo

Puoi scrivere in **grassetto**, *corsivo*, ~~barrato~~, `codice in linea`, [link](https://commonmark.org)
e note a piè di pagina[^1]. Virgolette e trattini tipografici -- come questi -- sono automatici.

- Elenchi puntati
  - annidati
- [x] Elenchi di attività
- [ ] ancora da fare

1. Elenchi numerati
2. mantengono i numeri

Termine
: Sono supportati anche gli elenchi di definizioni.

[^1]: Le note vanno in fondo al documento.

## Note e avvisi

> [!NOTE]
> Gli avvisi in stile GitHub diventano riquadri evidenziati.

::: warning Attenzione
Funziona anche la sintassi `::: tipo Titolo`: note, tip, info, important, warning, caution, danger.
:::

> Una citazione normale resta una citazione.

## Tabelle

| Scorciatoia | macOS | Windows |
| :--- | :---: | :---: |
| Grassetto | ⌘B | Ctrl+B |
| Esporta PDF | ⌘E | Ctrl+E |
| Anteprima PDF | ⌘P | Ctrl+P |
| Allinea tabella | ⌥⇧⌘T | Ctrl+Maiusc+Alt+T |

## Codice, diagrammi e formule

```js
// I blocchi di codice sono colorati
function saluta(nome) {
  return `Ciao, ${nome}!`;
}
```

```mermaid
flowchart LR
    MD["documento.md"] --> R["renderer"]
    R --> P["anteprima"]
    R --> T["template"] --> PDF["PDF"]
```

Formula in linea $E = mc^2$ e formula a blocco:

$$
\int_0^1 x^2\,dx = \frac{1}{3}
$$

\newpage

# Template

Il template decide formato e margini della pagina, caratteri, colori, intestazione, piè di pagina,
copertina, indice e filigrana. Si sceglie dalla barra degli strumenti, oppure nel front matter con
`template: corporate`. I template si gestiscono da **Template › Gestisci template…**: quelli inclusi
non si modificano, si duplicano e si cambia la copia.

## Front matter

Il blocco YAML in testa al file contiene i dati del documento usati dal template:

```yaml
---
title: Piano di integrazione   # altrimenti il titolo è l'unico "#"
subtitle: Fase 2
author: Mario Rossi
date: 2026-11-30
version: "Bozza 2"             # i valori che sembrano numeri vanno tra virgolette
footer: Piano di integrazione  # qualsiasi chiave si può usare in intestazione e piè di pagina
watermark: Riservato
template: corporate
toc: true                      # indice (toc-depth, toc-title)
cover: false                   # copertina sì/no, se il template ne ha una
revisions: true                # pagina cartiglio sì/no
number-sections: true
number-depth: 2                # "#" → 1, "##" → 1.1
number-suffix: "."             # 1.1.
pdf-name: "{{isodate}} {{title}}"  # nome del file PDF (altrimenti quello del template)
lang: it                       # lingua delle etichette del template
header:                        # cambia l'intestazione del template per questo documento
  left: "{{title}}"
  right: "Rev. {{version}}"
footer: false                  # oppure toglila
---
```

## Sezioni e cartiglio

Il template dispone le parti del PDF: copertina (sempre la prima), pagina cartiglio, indice e
testo. L'ordine si cambia in **Template › Gestisci template…**, nel riquadro **Sezioni**.

La pagina cartiglio riporta i dati del documento e le sue versioni, dalla più recente. Compare
quando il template la attiva e il documento ha qualche dato da riportare: una versione (anche un
semplice `version:`), un codice, uno stato, un responsabile o approvatore, o una storia:

```yaml
code: GUIDA-001
status: Approvato
owner: Documentazione          # un nome o un ruolo
approver: Prodotto
cartiglio:
  version: "1.1"
  date: 2026-12-03
  history:
    - { version: "1.1", date: 2026-12-03, status: Approvato, note: Sezioni }
    - { version: "1.0", date: 2026-12-02, status: Approvato, note: Prima edizione }
```

## Placeholder

Intestazione, piè di pagina, copertina e filigrana sono piccoli modelli con placeholder:

| Placeholder | Valore |
| --- | --- |
| `{{title}}`, `{{author}}`, `{{qualsiasi}}` | front matter o variabile del template |
| `{{page}}`, `{{pages}}` | numero di pagina e totale (intestazione e piè di pagina) |
| `{{today}}`, `{{isodate}}`, `{{filename}}`, `{{filestem}}` | data di oggi, nome del file |
| `{{logo}}` | il logo del template |
| `{{cartiglio.version}}`, `{{doc.code}}` | un campo di una mappa |
| `{{version \| date}}` | il primo valore non vuoto |
| `{{version ? "Versione" : "Data"}}` | una condizione |
| `{{#if author}}…{{else}}…{{/if}}` | un blocco condizionale |

## Interruzioni di pagina

Un paragrafo con solo `\newpage` (o `\pagebreak`) inizia una nuova pagina nel PDF.

# Progetti

Un **progetto** è una cartella di documenti che condividono i propri dati: autore, approvatore,
template, nome del PDF e i campi che definite voi si scrivono una volta per il progetto o per una
cartella, e ogni documento li eredita. **Progetto › Progetto d’esempio…** ne copia uno da
provare.

## Creare e aprire

**Progetto › Nuovo progetto…** trasforma una cartella in progetto, **Progetto › Apri progetto…** ne apre
uno. Il progetto si apre nella finestra: il pulsante del progetto nella barra in alto (⌘J / Ctrl+J)
cambia progetto, e **Progetto** mostra la sua pagina, con una home, le cartelle, una tabella di
tutti i documenti e un campo di ricerca (⌘F / Ctrl+F); **Modifica** torna ai suoi documenti,
elencati nella colonna a destra. I documenti fuori da ogni progetto stanno in **Senza progetto**.

I dati del progetto stanno nella cartella nascosta `.mdquill/` accanto ai documenti, in file YAML
semplici che git può tracciare: `project.yml`, un `folder.yml` per cartella e un file per
documento in `meta/`. I file Markdown non vengono toccati.

## I valori, dal progetto al documento

I valori si leggono dal progetto, poi da ogni cartella fino a quella del documento, poi dai
metadati del documento; **il front matter del file vince sempre**. In **Formato › Front matter…**
un documento di un progetto mostra i suoi metadati: i valori in grigio sono ereditati e dicono da
dove; le chiavi del front matter compaiono bloccate. **Sposta nel progetto** trasferisce il front
matter del file nel progetto, e il PDF resta uguale.

**Impostazioni progetto** e **Metadati della cartella** (pagina del progetto) impostano i valori che
valgono sotto di loro; **Impostazioni progetto** definisce anche i vostri campi (testo, elenco o
data), usabili come `{{chiave}}` nei template.

## Codici dei documenti

Ogni documento può avere un codice (`doc.code`, per esempio `PRC-004`), proposto dall’inizio del
nome del file. Un codice appartiene a un solo documento; quando codice e nome del file non
corrispondono viene proposta la rinomina. **Nuovo documento** propone il primo codice libero della
cartella.

## File e cartelle

Nella pagina del progetto, **Nuovo documento** e **Nuova cartella** agiscono nella cartella
visualizzata; con il tasto destro su un documento o una cartella si rinomina o si sposta. I loro
dati li seguono, e un documento aperto continua a funzionare. Un file spostato
fuori dall’app viene ritrovato se nel frattempo il contenuto non è cambiato; altrimenti la home
segnala i suoi dati come orfani.
