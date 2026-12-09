---
title: Guida a mdQuillPress
subtitle: Markdown, progetti, template ed esportazione PDF
author: mdQuillPress
version: "2.0"
footer: Guida
toc: true
---

# In breve

mdQuillPress modifica file Markdown semplici: quello che salvi è un normale file `.md` che qualsiasi
altro editor può aprire. L'anteprima usa il **template** scelto, lo stesso che impagina il PDF, e
i **progetti** raccolgono documenti che condividono autore, template e gli altri dati.

La guida segue l'ordine in cui di solito servono le cose:

1. **La finestra**: dove stanno progetti, documenti e comandi.
2. **Scrivere**: il Markdown che mdQuillPress capisce.
3. **Template e PDF**: come si impagina il documento.
4. **Progetti**: cartelle di documenti con dati in comune.
5. **Scorciatoie**: tutte in una tabella.

# La finestra

Tutto avviene in una finestra: in alto la barra con il progetto e il documento, a destra la
colonna dei documenti aperti, al centro il documento o la pagina del progetto.

## La barra in alto

Da sinistra:

- il **pulsante del progetto** (⌘J / Ctrl+J) mostra il progetto attuale e apre il selettore:
  cerca un progetto, passa a uno aperto o recente, aprine o creane uno;
- **Progetto / Modifica** (⇧⌘H / Ctrl+Maiusc+H) passa dalla pagina del progetto ai suoi
  documenti e ritorno;
- in **Modifica**, il **nome del documento** (un clic lo rinomina), un punto quando ci sono
  modifiche non salvate (un clic salva) e **sola lettura** quando il file non si può modificare;
  poi la **cartella del file** (un clic copia il percorso, ↗ la mostra nel Finder o in Esplora
  risorse), **Salvataggio automatico** e ⋮ con **Rinomina** e **Sposta…**;
- in **Progetto**, la cartella che stai guardando, il percorso su disco, la ricerca e i comandi
  della cartella.

## I documenti aperti

La colonna a destra elenca i documenti aperti del progetto mostrato. Un clic ne mostra uno;
⌃1…⌃9 (Alt+1…9 su Windows e Linux) i primi nove, ⌃Tab quello di prima, ⌘W / Ctrl+W lo chiude.
Si riordinano trascinandoli; con il tasto destro si apre un documento in una nuova finestra o lo
si sposta in un progetto. ⇧⌘D / Ctrl+Maiusc+D rende la colonna compatta.

I documenti che non appartengono a nessun progetto stanno in **Senza progetto**, che nel
selettore compare come un progetto qualsiasi. Questa guida, per esempio, è lì.

## Viste e strumenti

- **Vista › Sorgente**, **Affiancata** e **Anteprima** (⌥⌘1, ⌥⌘2, ⌥⌘3): solo il testo, testo e
  anteprima con lo scorrimento sincronizzato, oppure solo l'anteprima.
- **Vista › Struttura** (⇧⌘O) mostra i titoli del documento: un clic porta al titolo.
- **Modifica › Trova…** e **Sostituisci…** cercano nel documento.
- Un'immagine trascinata o incollata viene salvata in `assets/`, accanto al documento, e
  collegata con un percorso relativo.

## Finestre e sessione

**Finestra › Nuova finestra** (⌥⌘N) apre un'altra finestra, con i suoi progetti;
**Documento in una nuova finestra** ci porta il documento mostrato. Alla chiusura l'app ricorda
finestre, progetti e documenti aperti e li riapre all'avvio successivo.

# Scrivere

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

I due punti nella riga sotto l'intestazione allineano le colonne; **Formato › Allinea tabella**
(⌥⇧⌘T) rimette in colonna il testo della tabella.

| Vista | Testo | Anteprima |
| :--- | :---: | :---: |
| Sorgente | sì | no |
| Affiancata | sì | sì |
| Anteprima | no | sì |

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

## Interruzioni di pagina

Un paragrafo con solo `\newpage` (o `\pagebreak`, oppure ⌘Invio) inizia una nuova pagina nel PDF.

\newpage

# Template e PDF

Il template decide formato e margini della pagina, caratteri, colori, intestazione, piè di pagina,
copertina, indice e filigrana. Si sceglie dalla barra degli strumenti, oppure nel front matter con
`template: corporate`. I template si gestiscono da **Template › Gestisci template…**: quelli inclusi
non si modificano, si duplicano e si cambia la copia.

**File › Esporta PDF** (⌘E) scrive il PDF, **File › Anteprima PDF** (⌘P) lo mostra prima.

## Front matter

Il blocco YAML in testa al file contiene i dati del documento usati dal template. **Formato ›
Front matter…** (⌥⌘P) lo modifica in un modulo.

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

\newpage

# Progetti

Un **progetto** è una cartella di documenti che condividono i propri dati: autore, approvatore,
template, nome del PDF e i campi che definite voi si scrivono una volta per il progetto o per una
cartella, e ogni documento li eredita. **Progetto › Progetto d’esempio…** ne copia uno da
provare.

## Creare e aprire

**Progetto › Nuovo progetto…** trasforma una cartella in progetto, **Progetto › Apri progetto…** ne
apre uno; lo stesso si fa dal selettore del progetto (⌘J / Ctrl+J). Un progetto aperto resta nella
finestra con i suoi documenti finché non scegli **Progetto › Chiudi progetto**.

I dati del progetto stanno nella cartella nascosta `.mdquill/` accanto ai documenti, in file YAML
semplici che git può tracciare: `project.yml`, un `folder.yml` per cartella e un file per
documento in `meta/`. I file Markdown non vengono toccati.

## La pagina del progetto

In **Progetto** la finestra mostra la pagina del progetto: a sinistra la home, le cartelle e la
tabella di tutti i documenti; in alto la cartella mostrata, il suo percorso su disco e la ricerca
(⌘F / Ctrl+F) nei nomi e nel testo dei documenti. Dentro una cartella compaiono anche
**Metadati** e **+ Nuovo**. Un clic su un documento lo apre in **Modifica**.

## I valori, dal progetto al documento

I valori si leggono dal progetto, poi da ogni cartella fino a quella del documento, poi dai
metadati del documento; **il front matter del file vince sempre**. Il pulsante **Metadati**
dell'editor (o **Formato › Front matter…**) mostra i metadati del documento: i valori in grigio
sono ereditati e dicono da dove; le chiavi del front matter compaiono bloccate. **Sposta nel
progetto** trasferisce il front matter del file nel progetto, e il PDF resta uguale.

**Impostazioni progetto** e **Metadati della cartella** (pagina del progetto) impostano i valori che
valgono sotto di loro; **Impostazioni progetto** definisce anche i vostri campi (testo, elenco o
data), usabili come `{{chiave}}` nei template.

## Codici dei documenti

Ogni documento può avere un codice (`doc.code`, per esempio `PRC-004`), proposto dall’inizio del
nome del file. Un codice appartiene a un solo documento; quando codice e nome del file non
corrispondono viene proposta la rinomina. **Nuovo documento** propone il primo codice libero della
cartella.

## File e cartelle

Nella pagina del progetto, **+ Nuovo** crea un documento o una cartella nella cartella
visualizzata; con il tasto destro su un documento o una cartella si rinomina o si sposta. I loro
dati li seguono, e un documento aperto continua a funzionare. Un file spostato fuori dall’app
viene ritrovato se nel frattempo il contenuto non è cambiato; altrimenti la home segnala i suoi
dati come orfani.

# Scorciatoie

Su Windows e Linux ⌘ è Ctrl, ⌥ è Alt e ⇧ è Maiusc; ⌃1…⌃9 diventano Alt+1…9, ⌃Tab resta Ctrl+Tab.

| Azione | Tasti |
| :--- | :--- |
| Vai al progetto | ⌘J |
| Progetto / Modifica | ⇧⌘H |
| Documento 1…9 | ⌃1…⌃9 |
| Documento precedente | ⌃Tab |
| Colonna dei documenti compatta | ⇧⌘D |
| Chiudi documento / finestra | ⌘W / ⇧⌘W |
| Nuova finestra | ⌥⌘N |
| Nuovo, apri, salva | ⌘N, ⌘O, ⌘S |
| Nuovo da template | ⇧⌘N |
| Esporta PDF / Anteprima PDF | ⌘E / ⌘P |
| Sorgente, Affiancata, Anteprima | ⌥⌘1, ⌥⌘2, ⌥⌘3 |
| Struttura | ⇧⌘O |
| Trova / Sostituisci | ⌘F / ⌥⌘F (Ctrl+H) |
| Grassetto, corsivo, barrato | ⌘B, ⌘I, ⇧⌘X |
| Codice in linea, link, immagine | ⌘\`, ⌘K, ⇧⌘I |
| Paragrafo, titoli 1…6 | ⌘0, ⌘1…⌘6 |
| Elenco puntato, numerato, attività | ⇧⌘8, ⇧⌘7, ⇧⌘9 |
| Citazione, blocco di codice | ⇧⌘., ⌥⌘C |
| Tabella, allinea tabella | ⌥⌘T, ⌥⇧⌘T |
| Interruzione di pagina | ⌘Invio |
| Front matter | ⌥⌘P |
| Impostazioni | ⌘, |
