# Progetto d’esempio

Questa cartella è un **progetto** di mdQuillPress: la sottocartella nascosta `.mdquill/` contiene le impostazioni del progetto, i valori di ogni cartella e i metadati di ogni documento.

## Da provare

- **Progetto › Apri progetto…** (o il pulsante col nome del progetto nella barra del file) apre la finestra progetto: home, cartelle, tabella e ricerca.
- **Impostazioni progetto**: autore, approvatore, template e nome del PDF valgono per tutti i documenti.
- In **Procedure › Acquisti** la cartella imposta il proprio responsabile: aprite *PRC-001* e guardate **Formato › Front matter…**, che in un progetto apre i *Metadati del documento*: i valori in grigio sono ereditati, accanto c’è da dove vengono.
- *PRC-003* ha ancora il front matter nel file: nel dialog dei metadati, **Sposta nel progetto** lo trasferisce in `.mdquill/` senza cambiare il PDF.
- *MOD-001* non ha ancora metadati: la home lo conta tra quelli **senza metadati**.
- **Nuovo documento** in una cartella propone il codice successivo.

Il front matter nel file vince sempre sui valori del progetto e delle cartelle.
