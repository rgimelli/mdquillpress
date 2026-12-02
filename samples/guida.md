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

## Placeholder

Intestazione, piè di pagina, copertina e filigrana sono piccoli modelli con placeholder:

| Placeholder | Valore |
| --- | --- |
| `{{title}}`, `{{author}}`, `{{qualsiasi}}` | front matter o variabile del template |
| `{{page}}`, `{{pages}}` | numero di pagina e totale (intestazione e piè di pagina) |
| `{{today}}`, `{{isodate}}`, `{{filename}}`, `{{filestem}}` | data di oggi, nome del file |
| `{{logo}}` | il logo del template |
| `{{version \| date}}` | il primo valore non vuoto |
| `{{version ? "Versione" : "Data"}}` | una condizione |
| `{{#if author}}…{{else}}…{{/if}}` | un blocco condizionale |

## Interruzioni di pagina

Un paragrafo con solo `\newpage` (o `\pagebreak`) inizia una nuova pagina nel PDF.
