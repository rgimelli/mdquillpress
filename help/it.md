# Per iniziare

mdQuillPress scrive documenti in **Markdown** e li stampa in **PDF** con un aspetto professionale:
copertina, intestazione e piè di pagina, indice, numerazione, pagina delle revisioni. I documenti
restano normali file `.md`, leggibili con qualsiasi editor; l'aspetto sta nel **template**.

Quando i documenti diventano tanti, una cartella può diventare un **progetto**: dati in comune
(autore, approvatore, template…), codici dei documenti, stati di approvazione, versioni e, se
serve, una storia condivisa con il gruppo.

## Il primo documento

1. **File › Nuovo** (⌘N) apre un documento vuoto; **File › Apri…** (⌘O) apre un file `.md`.
2. Scrivi a sinistra: a destra l'anteprima mostra il documento come sarà stampato.
3. **File › Salva** (⌘S) chiede nome e cartella la prima volta.
4. **File › Esporta PDF…** (⌘E) scrive il PDF.

Per provare i progetti senza toccare i tuoi file, **Progetto › Progetto d’esempio…** ne copia uno
pronto in una cartella a tua scelta.

## Dove trovare cosa

| Vuoi… | Vai a |
| --- | --- |
| orientarti nella finestra | [La finestra](#la-finestra) |
| formattare il testo, inserire immagini e tabelle | [Scrivere un documento](#scrivere-un-documento) |
| cambiare l'aspetto del PDF | [Template e PDF](#template-e-pdf) |
| partire da un verbale o una procedura già impostati | [Documenti da modello](#documenti-da-modello) |
| organizzare molti documenti | [Progetti](#progetti) |
| approvare e numerare le versioni | [Stati e versioni](#stati-e-versioni) |
| lavorare in più persone | [Storia e condivisione](#storia-e-condivisione) |

La sintassi Markdown, con un esempio di tutto, è in **Aiuto › Guida Markdown e template**.

# La finestra

Tutto avviene in una finestra: in alto la **barra** con il progetto e il documento, a destra la
colonna dei **documenti aperti**, al centro il documento o la pagina del progetto.

![La finestra in modifica: barra in alto, editor e anteprima, documenti aperti a destra](images/it/finestra.png)

## La barra in alto

Da sinistra:

- il **pulsante del progetto** mostra il progetto attuale e apre il selettore (⌘J);
- **Progetto / Modifica** (⇧⌘H) passa dalla pagina del progetto ai suoi documenti e ritorno;
- in **Modifica** segue il documento mostrato:
  - il **nome del file**: un clic lo rinomina;
  - un **punto** quando ci sono modifiche non salvate: un clic salva;
  - **sola lettura** quando il file non si può modificare;
  - la **cartella del file**: un clic copia il percorso, ↗ la mostra nel Finder o in Esplora risorse;
  - **Salvataggio automatico**: un clic lo attiva o lo spegne;
  - ⋮ con **Rinomina** e **Sposta…**;
- in **Progetto** segue la cartella che stai guardando, il suo percorso, i comandi della cartella e
  la ricerca.

## Il selettore dei progetti

Il pulsante del progetto (⌘J) apre il selettore. Si cerca scrivendo, si sceglie con le frecce e
Invio:

- **Progetti in questa finestra** e **In altre finestre**: quelli già aperti, con quanti documenti
  hanno aperti e quanti non salvati;
- **Senza progetto**: i documenti che non appartengono a nessun progetto;
- **Recenti**: i progetti usati di recente;
- in fondo **Home** (la home dei progetti), **Apri progetto…**, **Nuovo progetto…**, **Clona
  progetto condiviso…** e il progetto d'esempio.

![Il selettore dei progetti](images/it/selettore.png)

## I documenti aperti

La colonna a destra elenca i documenti aperti del progetto mostrato:

- un clic ne mostra uno; ⌃1…⌃9 (Alt+1…9 su Windows e Linux) mostrano i primi nove, ⌃Tab quello
  di prima;
- ⌘W chiude il documento mostrato (se ha modifiche non salvate, chiede prima);
- si riordinano trascinandoli;
- con il tasto destro: aprire il documento in una nuova finestra, spostarlo in un progetto, fare un
  progetto della sua cartella;
- ⇧⌘D, o il pulsante in alto nella colonna, la rende compatta: per ogni documento restano due lettere del codice o del nome.

I documenti che non appartengono a nessun progetto stanno in **Senza progetto**. Un file di un
progetto, aperto dal Finder o da Esplora risorse, va direttamente nel suo progetto.

## Più finestre

Di solito basta una finestra. Per vedere due progetti affiancati, **Finestra › Nuova finestra**
(⌥⌘N) ne apre un'altra, e **Finestra › Documento in una nuova finestra** ci porta il documento
mostrato. Il menu **Finestra** elenca i progetti di ogni finestra.

Alla chiusura l'app ricorda finestre, progetti e documenti aperti e li riapre all'avvio
successivo. I documenti dei progetti che non guardi da un po' vengono scaricati dalla memoria e
ricaricati quando li mostri: nella colonna restano al loro posto.

# Scrivere un documento

## Le tre viste

Dalla barra degli strumenti o dal menu **Vista**:

- **Sorgente** (⌥⌘1): solo il testo;
- **Affiancata** (⌥⌘2): testo e anteprima, che scorrono insieme;
- **Anteprima** (⌥⌘3): solo l'anteprima.

L'anteprima usa lo stesso template e lo stesso motore del PDF: quello che vedi è quello che stampi.

**Ingrandire**: ⌘+ e ⌘− (o due dita sul trackpad, o ⌘ o Ctrl + rotella sopra il pannello) agiscono sul pannello che stai usando: nel testo
cambiano la dimensione del carattere, nell'anteprima lo zoom. La barra di stato mostra i due valori;
un clic su uno torna al valore predefinito. La dimensione del testo si sceglie anche in
**Impostazioni**.

## Formattare

La barra degli strumenti e il menu **Formato** applicano la formattazione al testo selezionato:
grassetto (⌘B), corsivo (⌘I), barrato, codice, link (⌘K), immagine, titoli (⌘1…⌘6), elenchi,
attività, citazioni, blocchi di codice, tabelle. Gli elenchi continuano da soli andando a capo.

Le tabelle si scrivono con le barre verticali; **Formato › Allinea tabella** (⌥⇧⌘T) rimette in
colonna il testo. **Formato › Interruzione di pagina** (⌘Invio) inizia una nuova pagina nel PDF.

::: tip
Non serve ricordare la sintassi: **Aiuto › Guida Markdown e template** apre un documento con un
esempio di tutto (testo, note, avvisi, tabelle, codice, diagrammi, formule).
:::

## Immagini

Trascina un'immagine nel testo, oppure **incollala** (⌘V): uno screenshot o un'immagine copiata da
una pagina web. Viene salvata nella cartella `assets/` accanto al documento e collegata con un
percorso relativo, così il documento si può spostare con le sue immagini. Il documento deve essere
stato salvato almeno una volta.

## Trovare e muoversi

- **Modifica › Trova…** (⌘F) e **Sostituisci…** (⌥⌘F) cercano nel documento.
- **Vista › Struttura** (⇧⌘O) elenca i titoli: un clic porta al titolo.

## Salvare, rinominare, spostare

- **Salvataggio automatico**, nella barra in alto, salva mentre scrivi i documenti che hanno già un
  nome. Il ritardo si cambia nelle [impostazioni](#impostazioni).
- Un clic sul nome del documento lo rinomina; **⋮ › Sposta…** lo porta in un'altra cartella. In un
  progetto i suoi dati lo seguono.
- Se il file cambia sul disco (un altro programma, una sincronizzazione), l'app lo ricarica; se
  avevi modifiche non salvate, chiede cosa fare.

## Metadati e front matter

I dati del documento (titolo, autore, versione, template…) stanno nel **front matter**, il blocco
YAML in testa al file, oppure, in un progetto, nei metadati del progetto. Il pulsante **Metadati**
della barra degli strumenti, o **Formato › Front matter…** (⌥⌘P), li mostra in un modulo: non serve
scrivere YAML. In un progetto i valori ereditati compaiono in grigio, con la loro provenienza.

# Template e PDF

Il **template** decide l'aspetto del PDF: formato e margini della pagina, caratteri e colori,
copertina, intestazione e piè di pagina con i numeri di pagina, indice, numerazione delle sezioni,
pagina delle revisioni, filigrana, nome del file PDF. Ne sono inclusi tre: **Modern**, **Classic**
e **Corporate**.

## Scegliere il template

La barra degli strumenti mostra due template: quello dell'**anteprima** e quello del **PDF** (di
solito coincidono). Un clic apre l'elenco con l'anteprima del **tuo** documento in ogni template.
La scelta può:

- valere solo finché il documento resta aperto;
- essere salvata nel documento (**Usa per il documento**);
- diventare quella predefinita.

Un progetto può fissare il template di tutti i suoi documenti (vedi [Progetti](#progetti)).

## Esportare

- **File › Esporta PDF…** (⌘E) scrive il PDF; il nome viene dal template o dal documento.
- **File › Anteprima PDF** (⌘P) lo mostra senza salvarlo.
- Cosa succede dopo l'esportazione (mostrare il PDF, aprirlo con l'app predefinita, niente) si
  sceglie nelle [impostazioni](#impostazioni).

Il PDF si fa senza connessione: caratteri, diagrammi e formule sono inclusi nell'app.

## Copertina, indice e pagina delle revisioni

Nel front matter, o nei metadati, alcuni valori accendono o spengono le parti del PDF:

| Chiave | Effetto |
| --- | --- |
| `toc: true` | indice con i numeri di pagina |
| `cover: false` | niente copertina |
| `revisions: true` | pagina delle revisioni (cartiglio) |
| `number-sections: true` | titoli numerati: 1, 1.1… |
| `watermark: Riservato` | filigrana |
| `watermark: ""` | nessuna filigrana, anche se il template ne ha una |

## Creare e modificare i template

**Template › Gestisci template…** elenca i template di stampa e di documento. Quelli inclusi non
si modificano: **Duplica** e cambia la copia. Per ognuno si impostano pagina, caratteri, colori,
copertina, intestazione e piè di pagina, sezioni e loro ordine; HTML e CSS sono disponibili per chi
li vuole usare. **Esporta…** e **Importa…** passano un template a un collega come singolo file.

# Documenti da modello

Un **template di documento** è un documento già impostato: verbale, procedura, rapporto, nota
datata. Chiede titolo e campi e riempie nomi, date e codici.

## Creare un documento da un template

1. **File › Nuovo da template…** (⇧⌘N), oppure **+ Nuovo › Da template…** in una cartella di un
   progetto.
2. Scegli il template (doppio clic per crearlo subito).
3. Scrivi il titolo e i campi richiesti: in basso vedi nome del file e codice che verranno usati.
4. **Crea**.

## Farne uno tuo

**File › Salva come template…** trasforma il documento aperto in un template: titolo e date trovati
nel testo possono diventare campi, le immagini collegate vengono copiate.

Un template può stare:

| Dove | Chi lo vede |
| --- | --- |
| nel **progetto** | chiunque lavori al progetto |
| in una **libreria condivisa** | il gruppo che usa la libreria |
| sul **computer** | solo tu |
| tra quelli **inclusi** | tutti, in sola lettura |

# Progetti

Un **progetto** è una cartella di documenti con dati in comune. Autore, approvatore, template,
nome del PDF e i campi che definisci tu si scrivono una volta per il progetto o per una cartella,
e ogni documento li eredita.

## Creare e aprire

- **Progetto › Nuovo progetto…** trasforma una cartella, vuota o no, in un progetto.
- **Progetto › Apri progetto…** (⌥⇧⌘O) ne apre uno; lo stesso dal selettore (⌘J).
- **Progetto › Chiudi progetto** lo toglie dalla finestra; resta tra i recenti.
- **Progetto › Home dei progetti** mostra progetti e documenti recenti.

I dati del progetto stanno nella cartella nascosta `.mdquill/` accanto ai documenti. I file
Markdown non vengono modificati.

## La pagina del progetto

In **Progetto** la finestra mostra la pagina del progetto. La barra a sinistra porta a:

- **Home**: riepilogo per stato e documenti modificati di recente;
- **Cartelle**: cartelle, documenti e immagini;
- **Tabella**: tutti i documenti, con codice, titolo, stato, versione, responsabile, approvatore e
  i tuoi campi; si filtra e si ordina;
- **Storia e condivisione**: vedi [Storia e condivisione](#storia-e-condivisione);
- **Ricerca** (⌘F): nei nomi e nel testo di tutti i documenti;
- **Impostazioni progetto**, **Template**, **Impostazioni** e **Identità**.

Un clic su un documento lo apre in **Modifica**.

![La home di un progetto](images/it/progetto-home.png)

![La tabella dei documenti](images/it/progetto-tabella.png)

## Cartelle e nuovi documenti

Nella barra c'è il nome della cartella mostrata: un clic apre l'elenco delle cartelle superiori,
fino a **Cartelle**, per risalire; ⌘↑ sale di un livello e un nuovo clic su **Cartelle** nella
barra a sinistra torna all'inizio. Lo stesso vale nella **Tabella**.

Dentro una cartella, **+ Nuovo** crea un documento (con il codice proposto), un documento da
template o una sottocartella. Con il tasto destro su un documento o una cartella si rinomina o si
sposta: i suoi dati lo seguono, e un documento aperto continua a funzionare.

![Una cartella con il menu + Nuovo](images/it/progetto-cartella.png)

## Dati in comune ed ereditati

Un valore si legge dal progetto, poi da ogni cartella fino a quella del documento, poi dai
metadati del documento; **il front matter del file vince sempre**.

- **Impostazioni progetto** imposta i valori di tutti i documenti e definisce i tuoi campi (testo,
  elenco o data), usabili nei template come `{{chiave}}`.
- **Metadati** (nella barra, dentro una cartella) imposta i valori di quella cartella e delle sue
  sottocartelle.
- Il pulsante **Metadati** dell'editor mostra i valori del documento: quelli in grigio sono
  ereditati. **Sposta nel progetto** trasferisce il front matter del file nel progetto.
- Un campo vuoto eredita il valore dal livello superiore. Per la **filigrana** la casella
  **Nessuna** la toglie, anche se il template o un livello superiore ne mette una.

## Codici dei documenti

Ogni documento può avere un codice, per esempio `PRC-004`, proposto dall'inizio del nome del
file. Un codice appartiene a un solo documento; quando codice e nome del file non corrispondono
viene proposta la rinomina. **+ Nuovo › Documento** propone il primo codice libero della cartella.

# Stati e versioni

In un progetto ogni documento ha uno **stato** e una **versione**, che compaiono nel PDF.

## Gli stati

**Bozza → In revisione → Approvato → Obsoleto**. La barra degli strumenti mostra lo stato: un clic
apre l'elenco; accanto, un pulsante propone il passo successivo (**Invia in revisione**,
**Approva**…).

![Lo stato di un documento](images/it/stato.png)

Modificare un documento approvato o in revisione lo riporta in bozza al salvataggio: ciò che
risulta approvato è sempre il testo approvato.

## Le versioni

- **Salva versione** registra il testo attuale con una nota di cosa è cambiato e alza il numero
  minore (0.1, 0.2…).
- **Approva** propone il numero maggiore successivo (1.0, 2.0…) e può archiviare il PDF della
  versione.
- La **pagina delle revisioni** del PDF elenca le versioni con data, autore, responsabile e
  approvatore.

## La storia di un documento

Un clic sul numero di versione nella barra degli strumenti apre la **storia delle versioni**: si
può **vedere** una versione (in sola lettura), **stampare**, **confrontare** con il testo attuale e
**ripristinare**. Per conservare il testo di ogni versione serve la storia del progetto (git):
vedi il capitolo successivo.

# Storia e condivisione

La storia del progetto registra ogni modifica, e permette di condividere il progetto con il gruppo.
Si basa su **git**, incluso in alcune versioni dell'app o installato sul computer.

## Attivare la storia

Nella pagina del progetto, **Storia e condivisione › Attiva storia e condivisione**. Da quel
momento le modifiche e le versioni sono registrate; l'elenco **Modifiche ai documenti** le mostra
per giorno, con ricerca e filtri per documento e autore.

![Storia e condivisione](images/it/storia.png)

## Condividere il progetto

- **Crea repository condiviso in una cartella…**: una cartella di rete raggiungibile da tutti.
- **Collega a un repository esistente…**: un server git (GitHub, GitLab, Gitea, Bitbucket o il
  vostro).
- I colleghi usano **Progetto › Clona progetto condiviso…** e sono pronti.

## Sincronizzare

**Sincronizza** invia le tue modifiche e riceve quelle degli altri; l'app controlla le novità ogni
pochi minuti e sincronizza quando chiudi il progetto. Se due persone hanno cambiato lo stesso
punto, **Risolvi i conflitti** mostra le differenze: per ognuna si tiene la propria, la loro o
entrambe. **Annulla sincronizzazione** riporta tutto com'era.

## Identità e accessi

Un'**identità** (nome ed email) firma modifiche e versioni; se ne possono avere più di una (barra a
sinistra, **Identità**). Ai server si accede con un **token personale**, conservato cifrato dal
sistema (Portachiavi, DPAPI, Secret Service) e mai nel progetto; gli indirizzi SSH usano la chiave
del computer.

# Impostazioni

**mdQuillPress › Impostazioni…** (⌘,; su Windows e Linux **File › Impostazioni…**, Ctrl+,):

- **Lingua** (o quella di sistema) e **Tema** chiaro, scuro o di sistema;
- **Salvataggio automatico** e il suo ritardo in secondi;
- **Dimensione carattere editor**, **Numeri di riga**, **A capo automatico**, **Scorrimento
  sincronizzato**;
- **Template dell'anteprima** e **Template del PDF** predefiniti;
- **Dopo l'esportazione**: mostrare il PDF in mdQuillPress, aprirlo con l'app predefinita o non
  fare nulla.

# Scorciatoie da tastiera

Su Windows e Linux ⌘ è Ctrl, ⌥ è Alt e ⇧ è Maiusc; ⌃1…⌃9 diventano Alt+1…9, ⌃Tab resta Ctrl+Tab.

| Azione | Tasti |
| :--- | :--- |
| Guida utente | F1 |
| Vai al progetto | ⌘J |
| Progetto / Modifica | ⇧⌘H |
| Documento 1…9 della colonna | ⌃1…⌃9 |
| Documento precedente | ⌃Tab |
| Colonna dei documenti compatta | ⇧⌘D |
| Cartella superiore (Cartelle, Tabella) | ⌘↑ |
| Chiudi documento / finestra | ⌘W / ⇧⌘W |
| Nuova finestra | ⌥⌘N |
| Nuovo, nuovo da template | ⌘N, ⇧⌘N |
| Apri, salva, salva con nome | ⌘O, ⌘S, ⇧⌘S |
| Apri progetto | ⌥⇧⌘O |
| Esporta PDF, anteprima PDF | ⌘E, ⌘P |
| Sorgente, Affiancata, Anteprima | ⌥⌘1, ⌥⌘2, ⌥⌘3 |
| Struttura | ⇧⌘O |
| Ingrandisci, riduci (testo o anteprima) | ⌘+, ⌘− |
| Trova, sostituisci | ⌘F, ⌥⌘F (Ctrl+H) |
| Grassetto, corsivo, barrato | ⌘B, ⌘I, ⇧⌘X |
| Codice in linea, link, immagine | ⌘\`, ⌘K, ⇧⌘I |
| Paragrafo, titoli 1…6 | ⌘0, ⌘1…⌘6 |
| Elenco puntato, numerato, attività | ⇧⌘8, ⇧⌘7, ⇧⌘9 |
| Citazione, blocco di codice | ⇧⌘., ⌥⌘C |
| Tabella, allinea tabella | ⌥⌘T, ⌥⇧⌘T |
| Interruzione di pagina | ⌘Invio |
| Front matter / metadati | ⌥⌘P |
| Impostazioni | ⌘, |

# Domande frequenti

## L'app modifica i miei file Markdown?

No, salvo quello che scrivi tu. I dati dei progetti stanno in `.mdquill/`, accanto ai documenti; i
file `.md` restano leggibili con qualsiasi editor.

## Dove finisce il PDF?

Dove scegli tu: **File › Esporta PDF…** chiede dove salvarlo, proponendo la cartella del
documento e il nome deciso dal template o dal documento (`pdf-name`).

## La storia dice che git non c'è

Storia e condivisione richiedono git. Su macOS installa i Command Line Tools
(`xcode-select --install` nel Terminale) o git da git-scm.com; su Windows Git for Windows; su Linux
il pacchetto della distribuzione. In alternativa scarica mdQuillPress con git incluso.

## Ho spostato un file fuori dall'app e il progetto non lo trova

Se il contenuto non è cambiato, il progetto lo ritrova da solo. Altrimenti la home del progetto
segnala i suoi dati come orfani: rinominalo o spostalo dall'app, con il tasto destro nella pagina
del progetto.
