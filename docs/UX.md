# Interfaccia v2 — analisi e progetto

Stato: **approvato da Pietro il 28/11/2026, priorità 1** (sprint 4).
Prototipo navigabile: `docs/ux/prototipo.html` (aprilo nel browser: dati inventati, nessun modello). Immagini: `docs/ux/img/`.
Questo documento è la fonte di verità per l'aspetto e il comportamento della pagina; `docs/SPEC.md` resta la fonte di verità per le funzioni (RF) e i dati.

## 1. Vincoli

- **Browser:** Chrome ed Edge desktop recenti (D9). Firefox, Safari e mobile sono fuori ambito: si possono usare API di Chromium come `:has()`, `dvh`, `text-wrap`, View Transitions.
- **Schermo di riferimento:** portatile 1366×768. Tolta la barra del browser, restano **1366×657** px. Schermo minimo: 1280×600.
- **Nessun passaggio di build** (D7), nessun font esterno, nessuna libreria grafica: HTML, CSS e moduli ES in `site/`.
- **Funzioni invariate.** Restano tutte le funzioni di RF0–RF8 e restano i moduli puri di `site/lib/` con i loro test; cambia solo la presentazione.

## 2. Analisi critica

Misure prese sulla pagina in produzione, Chromium 1366×657.

### Problemi indicati da Pietro: tutti confermati

| # | Problema | Verifica | Gravità |
| --- | --- | --- | --- |
| P1 | Bisogna scorrere su e giù | Pagina alta **2771 px** con i soli 6 controlli; con 20 voci circa **4000 px**, cioè 6 schermate. Modelli, elenco, modalità e registro non sono mai visibili insieme | alta |
| P2 | La vista formatore si attiva solo dall'indirizzo | `?formatore` più una casella in fondo all'elenco: scomodo in aula | media |
| P3 | Layout | Colonna unica larga 48rem: a 1366 px **il 45 % dello schermo è vuoto**. Nessuna gerarchia: titoli, aiuti e comandi hanno lo stesso peso | alta |
| P4 | Caratteri | `system-ui` senza una scala tipografica; i token usano lo stesso carattere del testo e gli spazi resi con «·» li rendono difficili da leggere | media |
| P5 | Prefissi in sequenza | L'elenco occupa da solo circa 1500 px con 20 voci e separa i modelli (in alto) dalle modalità (in basso) | alta |
| P6 | Nessuna animazione | Nessuna transizione: cambio modalità, caricamento e risultato appaiono di colpo, e non si capisce che cosa è cambiato | bassa |
| P7 | Le metriche non si vedono a colpo d'occhio | I token diversi sono segnalati solo con grassetto e sottolineatura; i numeri sono una riga di testo | alta (è il cuore didattico) |
| P8 | Pagina troppo lunga | Le tre modalità sono sezioni della stessa pagina | alta |

**Nota su P2.** Un pulsante «Modalità avanzata» visibile a tutti svelerebbe ai partecipanti quali voci sono controlli, contro RF5. La soluzione proposta è quindi una **scorciatoia da tastiera** (Ctrl+Alt+A) che il formatore conosce e i partecipanti no, più l'indirizzo `?avanzata`. Se in aula preferisci un pulsante visibile, la modifica è di una riga, ma i controlli diventano riconoscibili.

### Altri problemi trovati

| # | Problema | Gravità |
| --- | --- | --- |
| N1 | Il prefisso si sceglie nell'elenco della modalità B, ma lo usa anche la C: una dipendenza nascosta («Scegli prima un prefisso dalla modalità B») | alta |
| N2 | Lo stato dei modelli è in cima alla pagina, lontano dai pulsanti «Genera»: chi genera non vede se il modello è pronto | alta |
| N3 | La variante fp32/q8 è un menu a tendina con un'etichetta lunga, in mezzo al testo | media |
| N4 | Il registro è in fondo alla pagina, dopo le modalità: non si vede crescere | media |
| N5 | «Prova di generazione» (strumento di debug) e il link a netcheck sono visibili ai partecipanti | media |
| N6 | Il selettore di file è quello nativo, con testi in inglese («Choose File», «No file chosen») in una pagina italiana; la zona di trascinamento è separata | media |
| N7 | Nell'elenco l'anteprima mostra gli spazi come «·»: è rumore visivo dove serve solo riconoscere la voce | bassa |
| N8 | Atteso e generato sono due liste separate: per confrontare la posizione 17 bisogna contare a mano in due righe che vanno a capo in punti diversi | alta |
| N9 | Nessun tema scuro: le schermate di Pietro mostrano che il suo Chrome forza il tema scuro sulla pagina, con colori non progettati | media |
| N10 | Nessuna scorciatoia da tastiera e nessun ordine di focus progettato | media |
| N11 | Lo stato è affidato a frasi sparse («Generazione in corso…»), una per sezione | bassa |
| N12 | La modalità C carica e libera i modelli e cambia la variante caricata senza mostrarlo nello stato dei modelli | media |
| N13 | Nessun punto di partenza: chi apre la pagina non sa che l'ordine è modelli → prefissi → modalità | media |

## 3. Principi

1. **Una schermata, niente scorrimento della pagina.** Scorrono solo l'elenco dei prefissi e il registro, ciascuno dentro il proprio riquadro.
2. **Ogni comando a un clic** e vicino a ciò che controlla: modelli e variante sempre in alto, prefissi sempre a sinistra, l'azione principale sotto il prefisso.
3. **Il risultato si legge in un secondo:** prima il verdetto (sì/no), poi i due numeri, poi la barra delle 32 posizioni, e solo dopo i token.
4. **Il colore non è mai l'unico segnale:** forma, motivo, simbolo ✗ e testo accompagnano sempre il colore.
5. **Una cosa per vista:** Inizio, A, B, C. Il cambio vista non perde nulla: modelli, prefisso scelto e registro restano.

## 4. Struttura

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ ■ Lab estrazione dati │ Inizio │ A │ B │ C │      ● Originale ● Deduplicato  │ 56 px
│                                              [fp32│q8] [Registro 7] Guida ↗ │
├───────────────┬──────────────────────────────────────────────────────────────┤
│ PREFISSI  26  │ Titolo vista · una riga di spiegazione          Perché? ↗    │
│ ┌───────────┐ │ ┌──────────────────────────────────────────────────────────┐ │
│ │p01 anteprima│ │ p07  PREFISSO · 32 TOKEN  testo del prefisso…            │ │
│ │p02 …       │ │ └──────────────────────────────────────────────────────────┘ │
│ │▌p07 …      │ │ Modello [Originale│Deduplicato]   [ Genera  Ctrl ↵ ]       │
│ │p08 …       │ │ ┌ Risultato ─────────────────────────────────────────────┐ │
│ │  (scorre)  │ │ │ [✗ no]  [■ iniziali 3/32]  [□ stessa posizione 24/32]   │ │
│ │            │ │ │ ▮▮▮▨▨▨▨▯▯▯▯▯▯▯▯▨▨▨▨▯▯▯▯▯▯▯▯▯▯▯▯▯ (32 posizioni)          │ │
│ └───────────┘ │ │ legenda · coppie atteso/generato per posizione · nota    │ │
│ [Esegui tutti]│ └─────────────────────────────────────────────────────────┘ │
└───────────────┴──────────────────────────────────────────────────────────────┘
 296 px           resto della larghezza
```

- La **barra laterale** compare in B e C, dove serve un prefisso. In Inizio e A è nascosta e la vista occupa tutta la larghezza.
- Il **registro** è un pannello che scorre da destra sopra la vista: si apre con «Registro», si chiude con Esc, con ✕ o con un clic fuori. **Dal 9/12 pulsante e pannello esistono solo in modalità avanzata (D14, §19).**
- **Navigazione con l'indirizzo:** `#inizio`, `#a`, `#b`, `#c`, così il tasto Indietro del browser funziona. Alla prima apertura, senza modelli caricati, si parte da `#inizio`; altrimenti da `#b`.

## 5. Design system

I valori esatti sono nel blocco `:root` del prototipo: vanno copiati in `site/style.css`.

**Caratteri**
- Interfaccia: `"Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, …`, cioè Segoe UI Variable su Windows e SF Pro su Mac. Nessun font da scaricare.
- Token e codice: `"Cascadia Mono", "SF Mono", Menlo, Consolas, …`.
- Scala: 11 · 12 · 13 · 14 (base) · 16 · 20 · 21 px. Pesi 400, 500, 600. Numeri con `font-variant-numeric: tabular-nums`.

**Colori.** Neutri più un accento indaco (`--accent`). Gli stati dei token usano **blu e arancione**, distinguibili anche da chi non distingue rosso e verde:

| Stato | Chiaro | Scuro | Segnali oltre al colore |
| --- | --- | --- | --- |
| uguale, dall'inizio (conta nei «token iniziali») | blu pieno `--run` | blu chiaro | riempimento pieno |
| uguale, dopo il primo errore (conta solo nella «stessa posizione») | azzurro tenue con bordo blu `--same` | blu scuro | riempimento tenue |
| diverso | arancio con tratteggio obliquo `--diff` | marrone con tratteggio | tratteggio, simbolo ✗, atteso barrato |

- Il **tema scuro** segue `prefers-color-scheme`, con tutti i valori ridefiniti.
- **Contrasto:** almeno AA (4,5:1) per il testo, 3:1 per bordi e celle.

**Forme.** Raggi di 6, 10 e 14 px; ombre leggere solo sulle schede; spaziatura su multipli di 2 e 4 px.

## 6. Componenti

| Componente | Comportamento |
| --- | --- |
| **Schede di vista** (barra in alto) | Segmentate; quella attiva ha sfondo e ombra; `aria-current="page"`; tasti 1, 2, 3 |
| **Chip modello** (Originale, Deduplicato) | Pallino grigio = da caricare, indaco pulsante = in caricamento con percentuale e barra di 2 px, verde = pronto, rosso = errore. Clic su un chip da caricare: avvia il caricamento. Mostra anche il lavoro della modalità C (N12) |
| **Variante** | Interruttore segmentato `fp32 · 282 MB │ q8 · 71 MB`. Al cambio, i modelli caricati nell'altra variante tornano «da caricare» |
| **Elenco prefissi** | `role="listbox"`; frecce su e giù per muoversi, Invio per scegliere; l'anteprima è di 2 righe con testo normale, senza «·»; la voce scelta ha sfondo d'accento e una barra a sinistra. «Carica file» apre il selettore; il file si può anche trascinare **sulla finestra intera**. Senza file compare la riga «Solo controlli — carica prefixes.json» |
| **Riquadro del prefisso** | Numero `pNN` grande e testo completo in carattere monospazio; gli spazi «·» solo qui, in grigio tenue |
| **Pulsante principale** | Uno per vista (Genera / Confronta), con la scorciatoia Ctrl+Invio. Durante il lavoro: indicatore di attività e testo «Genero…», pulsante disattivato |
| **Metriche** | Tre riquadri: corrispondenza esatta (✓ sì in verde / ✗ no in arancio), token iniziali uguali N/32, uguali nella stessa posizione N/32; ogni riquadro ha il campione di colore del suo stato |
| **Barra delle posizioni** | 32 celle in una riga, colorate con i tre stati, assi 1 · 16 · 32; `role="img"` con un'etichetta testuale («24 posizioni uguali su 32, le prime 3 consecutive») |
| **Coppie per posizione** | Per ogni posizione una cella con il numero, il token atteso sopra e il generato sotto, allineati; le celle vanno a capo; etichette «atteso / generato» a sinistra; `title` con lo stato |
| **Nota** | Una riga sotto il risultato quando la corrispondenza è «no», con il link alla guida (`#s7b`) che si apre in una nuova finestra |
| **Pannello Registro** | Tabella con ora, modalità, prefisso, modello, variante, esatta, iniziali, posizione; in basso «Includi i testi», «Copia per il foglio», «Esporta CSV». Il contatore nella barra in alto cresce a ogni tentativo |
| **Avvisi brevi (toast)** | Per eventi non legati a una vista: «Modalità avanzata attiva», «Copiato», «File caricato: 20 voci». `role="status"`, scompaiono dopo 2 s |

## 7. Viste

- **Inizio** (rivista il 29/11 su indicazione di Pietro): tre schede in fila, nell'ordine del percorso didattico. Prima alla cieca, poi con i prefissi noti.
  1. **Carica i modelli:** stato e progresso di ciascuno, con «Carica entrambi».
  2. **Prova alla cieca (A):** una riga di spiegazione e il pulsante «Apri la modalità A». Serve solo un modello: senza modelli pronti il pulsante resta attivo, e la vista A dice che cosa manca.
  3. **Prefissi noti (B e C):**
     - zona di trascinamento e «Scegli il file»;
     - **indicatore di stato del file**, sempre visibile:
       - nessun file: «Solo i 6 controlli»;
       - caricamento in corso: indicatore di attività;
       - caricato: ✓ in verde, «20 voci caricate · 6 controlli», nome del file;
       - errore: ✗ in arancio, con il primo messaggio di validazione;
     - due pulsanti, «B · Prefissi noti» e «C · Confronto». Funzionano anche senza file, sui soli controlli.

     La stessa riga di stato compare in testa all'elenco della barra laterale.

  Il prototipo (`docs/ux/prototipo.html`) mostra ancora la vista Inizio precedente: per questa vista vale questo testo.
- **A · Alla cieca:** area di testo, scelta del modello, Genera; uscita con il testo scritto e la continuazione evidenziata in indaco.
- **B · Prefissi noti:**
  - riquadro del prefisso, scelta del modello, Genera;
  - risultato con metriche, barra delle posizioni, legenda, coppie e nota;
  - prima del primo risultato: stato vuoto «Scegli un prefisso a sinistra e premi Genera».
- **C · Confronto:**
  - riquadro del prefisso, Confronta, una riga sulla variante usata;
  - legenda una volta sola, poi due colonne affiancate (Originale, Deduplicato), con metriche compatte, barra e coppie;
  - il riquadro con i conteggi del dataset (463.953 e 411.448, -v0) diventa un link «Deduplicazione ↗» alla guida, oppure una riga sotto la legenda.

## 8. Modalità avanzata (ex vista formatore, RF7)

- **Come si attiva** (rivisto il 29/11 su indicazione di Pietro: deve essere facile):
  - **interruttore «Modalità avanzata»** (`role="switch"`, `aria-checked`) nel piè di pagina della pagina Inizio e, sul telefono, nel pannello «⋯» (dal 9/12, §19; prima stava nel pannello Registro);
  - **Ctrl+Alt+A**, su Mac ⌃⌥A, con un avviso breve. Il tasto va riconosciuto con `event.code === 'KeyA'`, non con `event.key`: su Mac Option+A produce «å» e la scorciatoia oggi non scatta;
  - `?avanzata` nell'indirizzo la attiva all'apertura; `?formatore` resta come sinonimo.
  - **Compromesso con RF5:** l'interruttore è visibile a chi legge il piè di pagina della pagina Inizio. Il formatore lo sa e ne tiene conto.
- **Quando è attiva:**
  - un'etichetta «Avanzata» compare nella barra in alto;
  - nell'elenco, sotto ogni voce: «controllo» oppure «memorizzato» + split, e i dettagli (`index`, note, `reproduced_pytorch`, `matching_tokens`) nel riquadro del prefisso;
  - in fondo alla barra laterale: «Esegui tutti» e il riepilogo; i risultati compaiono nel pannello del registro, in una seconda scheda «Esecuzione completa»;
  - «Prova di generazione» e il link a netcheck stanno nel pannello del registro, sezione «Strumenti».

## 9. Animazioni

| Dove | Che cosa | Durata |
| --- | --- | --- |
| Cambio vista | View Transitions API (dissolvenza con uno spostamento di 6 px) | 200 ms |
| Risultato | celle della barra e coppie entrano una dopo l'altra (14 ms l'una), da sinistra a destra: si «legge» la sequenza | circa 700 ms in tutto |
| Metriche | i numeri contano da 0 al valore | 400 ms |
| Chip modello | pallino pulsante durante il caricamento, barra che avanza in modo continuo | — |
| Registro | scorre da destra, sfondo oscurato | 240 ms |
| Pulsanti | pressione (scala 0,98), passaggio del mouse | 80–180 ms |

Con `prefers-reduced-motion: reduce` tutte le animazioni sono disattivate. Facoltativo, priorità 2: generazione in streaming, con i token che compaiono uno alla volta mentre il modello li produce.

## 10. Accessibilità

- **Struttura:** punti di riferimento (`header`, `nav`, `aside`, `main`), un `h1` per vista, focus visibile su tutto (anello indaco di 2 px).
- **Tastiera:**
  - **1, 2, 3:** cambiano vista (non quando si scrive in un campo);
  - **Ctrl+Invio:** azione principale;
  - **frecce:** nell'elenco;
  - **Esc:** chiude il registro;
  - **Ctrl+Alt+A:** modalità avanzata.
- **Annunci:** una sola regione `aria-live="polite"` per gli stati, che legge per esempio «Generazione completata: corrispondenza esatta no, 3 token iniziali, 24 nella stessa posizione».
- **Contrasto:** AA in entrambi i temi; il colore non è mai l'unico segnale (§5).
- **Obiettivo:** Lighthouse Accessibilità ≥ 95 in Chrome (#99).

## 11. Criteri di accettazione

1. **Nessuno scorrimento della pagina** a 1366×657 e a 1280×600: `document.documentElement.scrollHeight === innerHeight`.
2. **Tutto visibile in B e in C:** a 1366×657, con un risultato a 32 token, la vista B sta interamente nello schermo, senza scorrimento interno; a 1280×600 può scorrere solo l'area della vista. **Nella C** vale la regola di §18: la pagina non scorre mai, in nessuno dei quattro passi; durante i passi 1–3 restano visibili senza scorrere «Avvia», i quattro box dei passi e la striscia; a risultato pronto può scorrere solo l'area della vista.
3. Elenco prefissi e registro scorrono dentro il proprio riquadro.
4. **Stessa resa del prototipo** (`docs/ux/prototipo.html`) per struttura, colori, caratteri e spaziature, in tema chiaro e scuro.
5. **Modalità avanzata:** non compare nulla di essa senza Ctrl+Alt+A o `?avanzata`/`?formatore` (RF5).
6. **Funzioni e test invariati:** tutte le funzioni di RF0–RF8 restano raggiungibili; i test `node --test` restano verdi.
7. **Animazioni:** presenti e disattivate con `prefers-reduced-motion`.
8. **Firefox:** nessun testo della pagina, della guida o di netcheck lo cita più.

## 12. Piano

Sprint 4: issue madre #111, sotto-issue #112–#118, un solo branch `feat/S4-interfaccia-v2` e una PR con un commit per issue:

| Issue | Contenuto | Priorità |
| --- | --- | --- |
| #112 U1 | Struttura a schermata unica, design system, tema scuro, viste con l'indirizzo | 1 |
| #113 U2 | Elenco prefissi nella barra laterale e caricamento del file | 1 |
| #114 U3 | Confronto visivo: metriche, barra delle posizioni, coppie, colori | 1 |
| #115 U4 | Modelli e variante nella barra in alto, vista Inizio | 1 |
| #116 U5 | Modalità avanzata con scorciatoia, pannello Registro, strumenti | 1 |
| #117 U6 | Animazioni e scorciatoie da tastiera | 1 |
| #118 U7 | Guida e netcheck con lo stesso stile; Firefox tolto dai testi | 2 |

## 13. Guida v2 (29/11, priorità 1)

Pietro: «è da sistemare la guida, sia layout che funzionamento; i link del sommario non funzionano tutti».

### Analisi

Misure prese con Chromium a 1366×657 su `main` (`d2d1d75`).

**Funzionamento**

| # | Problema | Gravità |
| --- | --- | --- |
| G1 | **14 link del sommario su 23 non funzionano**: tutti quelli delle sezioni di livello 2 e 3, qualunque livello sia scelto, anche con «Mostra tutto». Il livello vive nell'hash (`#livello-2`). Un clic su `#s7` cambia l'hash, `guida.js` non lo riconosce come livello e torna al livello 1, nascondendo proprio la sezione di destinazione | alta |
| G2 | **Tutti i «Perché?» della pagina del lab** (`guida.html#s7b`, `#s9`, `#s11`) aprono la guida al livello 1 con la sezione richiesta **nascosta**. L'aiuto contestuale del lab non funziona | alta |
| G3 | Stesso difetto per i rimandi interni al testo, per esempio «vedi Estraibilità» (`#s13`) | alta |
| G4 | Ogni clic su un link fa perdere il livello scelto | media |

**Impaginazione**

| # | Problema | Gravità |
| --- | --- | --- |
| G5 | Pagina alta **7286 px**. Livello, spiegazioni e sommario occupano tutta la prima schermata: il contenuto inizia sotto la piega | alta |
| G6 | Nessuna navigazione persistente: scorrendo si perde il sommario. I 23 link «Torna al sommario» sono il segno del problema | alta |
| G7 | Sezioni chiuse (`details`) presentate come una pila di barre grigie identiche; il contenuto si legge a scatti | media |
| G8 | Pulsanti dei livelli e intestazioni nello stile vecchio, diversi dal lab; manca la barra in alto del lab | media |
| G9 | Le sezioni comuni (Come si usa, Privacy, Glossario, Fonti) sono in coda, dopo circa 5000 px | media |

### Progetto

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ ■ Lab estrazione dati · Guida                          [Apri il lab ↗]       │ 56 px
├──────────────────┬───────────────────────────────────────────────────────────┤
│ Livello          │  Guida teorica per neofiti                                 │
│ [Tutto│1│2│3]    │  Come mai un modello può restituire i dati…               │
│                  │                                                            │
│ PRIMI PASSI      │  ┌─ L1 ─ Che cos'è un modello linguistico ──────────────┐ │
│  Modello ling.   │  │ testo, max 70ch                                       │ │
│  I token         │  └───────────────────────────────────────────────────────┘ │
│ ▌Come impara     │  ┌─ L1 ─ I token ────────────────────────────────────────┐ │
│ CAPIRE           │  …                                                         │
│  …               │                                                            │
│ APPROFONDIRE     │                                                            │
│  …               │                                                            │
│ USO DEL LAB      │                                                            │
│  Come si usa…    │                                                            │
│  Glossario       │                                                            │
└──────────────────┴───────────────────────────────────────────────────────────┘
 260 px, fissa,     colonna di lettura, scorre la pagina
 scorre dentro
```

- **Stessa barra in alto del lab** (`tokens.css`): marchio, «Guida» e «Apri il lab ↗» in una nuova finestra.
- **Sommario fisso a sinistra**, largo 260 px, con scorrimento interno:
  - voci raggruppate per livello e una sezione «Uso del lab» (Come si usa, Privacy, Glossario, Fonti);
  - la voce della sezione visibile è evidenziata mentre si scorre (`IntersectionObserver`), con la stessa barra d'accento dell'elenco prefissi del lab;
  - i link «Torna al sommario» si eliminano.
- **Contenuto:**
  - colonna di lettura larga al massimo 70 caratteri, sezioni come `<section>` sempre aperte (non più `details`);
  - titolo `h2` con un piccolo badge «Livello N»;
  - le parole del glossario restano link.
- **Livelli come filtro di lettura, non come stato nascosto:**
  - interruttore segmentato «Tutto · 1 · 2 · 3» in testa al sommario;
  - «1» mostra solo il livello 1, «2» i livelli 1 e 2, e così via;
  - **valore predefinito «Tutto»**, così nessun link porta a una sezione nascosta;
  - il livello sta nel parametro `?livello=2` dell'indirizzo, **mai nell'hash**: l'hash serve solo alle ancore;
  - le sezioni comuni sono sempre visibili.
- **Regola delle ancore (risolve G1–G4).** Quando l'indirizzo o un clic portano a `#id`:
  1. se la sezione di destinazione, o la sezione che contiene la destinazione (per esempio una voce del glossario), è esclusa dal filtro, il filtro passa a «Tutto» con un avviso breve «Mostro tutti i livelli per aprire “…”»;
  2. scorrimento morbido fino alla sezione, con un margine pari all'altezza della barra in alto (`scroll-margin-top`);
  3. la sezione lampeggia una volta con lo sfondo d'accento tenue (800 ms; nessun effetto con `prefers-reduced-motion`);
  4. il tasto Indietro del browser torna alla posizione precedente.

  La scelta della sezione da mostrare e del filtro va in `site/lib/guide.js`, come funzioni pure con test.
- **Tema scuro e caratteri** da `tokens.css`, come nel lab.

### Criteri di accettazione

1. **Sommario:** tutti i 23 link portano alla sezione, visibile e in cima alla vista, con ogni filtro di partenza (Tutto, 1, 2, 3).
2. **Link dal lab:** `guida.html#s7b`, `#s9`, `#s11` e `#s12`, aperti da zero, mostrano subito la sezione richiesta.
3. **Livello:** `?livello=2` mostra solo i livelli 1–2 e sopravvive ai clic sulle ancore; Indietro e Avanti funzionano.
4. **Sommario sempre visibile:** a 1366×657 resta visibile mentre la pagina scorre; la voce corrente è evidenziata.
5. **Test** dei moduli puri verdi, nessun errore in console, tema chiaro e scuro coerenti con il lab.

## 14. Responsive: smartphone e tablet (29/11, priorità 1)

Pietro: «sono da smartphone e il layout non è responsive»; «nella guida non è possibile scendere perché lo scroll torna sempre sul sommario».

### Analisi

Misure in Chromium con emulazione di iPhone 13 (390×844), su `main` `a1a1f1d`:
- **Lab:** il layout richiede almeno 1171 px, quindi il telefono rimpicciolisce la pagina (`innerWidth` 1171 invece di 390). Le schede A/B/C escono dallo schermo e la pagina non scorre (`body { overflow: hidden }`).
- **Guida:** chiedendo uno scorrimento a 2500 px, la pagina torna a 226. La causa è `guida.js`, riga 168, `link.scrollIntoView({ block: 'nearest' })`: serve a tenere in vista la voce corrente nel sommario fisso, ma sul telefono il sommario sta sopra il testo e la chiamata riporta in cima l'intera pagina.

### Punti di rottura

| Larghezza | Comportamento |
| --- | --- |
| ≥ 1200 px | come oggi: schermata unica (RNF8, CA11) |
| 600–1199 px | la pagina scorre; la barra in alto è compatta con il pannello «⋯»; la barra laterale dei prefissi diventa un pannello che si apre con il pulsante «Prefissi» |
| < 600 px | telefono: struttura qui sotto |

### Lab sul telefono (< 600 px)

- **Barra in alto compatta (48 px):** titolo «Lab estrazione dati» e pulsante «⋯». Il pulsante apre un pannello dal basso con: stato dei due modelli e «Carica», variante, Registro, Guida, interruttore della modalità avanzata.
- **Barra delle viste in basso, fissa (56 px):** Inizio · A · B · C, icone con etichetta, `aria-current`, rispetto di `env(safe-area-inset-bottom)`.
- **La pagina scorre.** `overflow: hidden` e `100dvh` valgono solo da 1200 px in su.
- **B e C:**
  - in cima, il pulsante «Prefisso: p07 ▾» apre l'elenco in un pannello dal basso, con scorrimento interno; la scelta chiude il pannello;
  - le metriche sono tre riquadri compatti su una riga;
  - la barra delle posizioni è a tutta larghezza;
  - le coppie vanno a capo;
  - nella C le due colonne si impilano (Originale, poi Deduplicato).
- **A:** area di testo a tutta larghezza.
- **Registro:** pannello a schermo intero.
- **Tocco:** ogni comando ha almeno 44×44 px; nessuna funzione dipende dal passaggio del mouse.
- **Variante:** sotto i 768 px la predefinita è `q8` (D9), con la riga «Sul telefono si parte con q8 (71 MB); fp32 pesa 282 MB».

### Guida sul telefono (< 1024 px)

- La guida mantiene la sua soglia a 1024 px, indipendente da quella del lab (1200 px): sotto 1024 px il sommario è un pannello, sopra resta la colonna fissa.

- Il sommario diventa un pulsante «Sommario ▾» sotto la barra in alto. Apre un pannello dall'alto con il filtro dei livelli e le voci; la scelta di una voce chiude il pannello e porta alla sezione.
- **Correzione dello scorrimento:** la voce corrente si porta in vista solo dentro il contenitore del sommario (`toc.scrollTop`), e solo quando il sommario è un contenitore con scorrimento proprio, cioè su schermi larghi. Mai `scrollIntoView` sulla pagina.
- Colonna di lettura a tutta larghezza, con margini laterali di 16 px.

### Criteri di accettazione (CA12)

1. A 390×844 e 412×915:
   - `innerWidth` è uguale alla larghezza del dispositivo;
   - `scrollWidth === innerWidth`;
   - tutte le viste, il Registro e la modalità avanzata sono raggiungibili con il tocco.
2. Guida: con `window.scrollTo(0, N)` la posizione resta N per qualunque N; ogni link del sommario porta alla sezione.
3. Da 1200 px in su: CA11 invariato, cioè nessuna regressione della schermata unica.

## 15. Pagina Inizio: testi, tour, piè di pagina, marchio (29/11, priorità 2)

- **Marchio:** si toglie il quadrato «70M» dalla barra in alto del lab e della guida, perché non comunica nulla. Resta il testo «Lab estrazione dati».
- **Testi della pagina Inizio:**
  - in cima, un paragrafo «A che cosa serve» di 2–3 frasi: mostrare dal vivo che un modello linguistico ricorda pezzi dei dati di addestramento, e che per estrarli serve sapere che cosa cercare;
  - sotto, un piccolo glossario degli elementi della pagina (modello, variante, prefisso, controllo, modalità A/B/C, registro), una riga ciascuno, con il link alla sezione della guida.
- **Tour guidato «Come funziona»:**
  - un pulsante nella pagina Inizio (e nel pannello «⋯» sul telefono) avvia 6 passi: modelli → variante → prefissi → modalità → lettura del risultato → registro;
  - ogni passo evidenzia l'elemento e mostra 1–2 frasi, con «Avanti», «Indietro», «Chiudi» ed Esc, e un link «Approfondisci nella guida ↗»;
  - **non parte da solo e non salva nulla**, perché nessuna memoria nel browser è ammessa (RNF1);
  - accessibile: focus nel riquadro del passo, `aria-live` per il testo.
- **Piè di pagina della pagina Inizio** (sul telefono in fondo alla pagina):
  - «Strumento a scopo educativo, gratuito e open source»;
  - licenza Apache-2.0 con link a `LICENSE`, e repository GitHub;
  - tecnologia, con i link: Transformers.js (Hugging Face), ONNX Runtime Web, modelli Pythia 70M (EleutherAI), dataset `pythia-memorized-evals`, articolo del Pile;
  - crediti: «Progetto di Pietro Monari; piano e revisione con Claude Code (Anthropic); sviluppo con Mistral Vibe (Mistral AI)»;
  - avviso sui prefissi pubblici (D11), con il link «Provenienza e licenze».

## 16. Prefissi pubblici, avvisi didattici, file personale (29/11, priorità 2)

Pietro: «mettiamo sul sito i prefissi che si possono inserire senza problemi, in modo che si possa fare l'attività senza dover caricare il json»; «il caricamento diventa opzionale»; un commento per ogni voce che compaia «come alert quando il prefisso viene elaborato».

- **Senza caricare nulla:** all'avvio il lab ha le 16 voci pubbliche (D11) e i 6 controlli. La riga di stato dice «16 voci pubbliche · 6 controlli». Il passo «Prefissi noti» della pagina Inizio diventa «facoltativo: aggiungi il tuo file».
- **Avviso didattico (`alert`).** Dopo «Genera» nella B, e dopo «Confronta» nella C, sotto le metriche compare un riquadro:
  - icona «i», titolo «Da dove viene questo testo», testo del campo `alert`;
  - colori informativi (accento tenue), non di errore;
  - non compare prima dell'elaborazione, così il partecipante prova prima di sapere;
  - c'è anche per i controlli: l'avviso rivela la natura della voce solo a risultato visto. Questo resta compatibile con RF5, che riguarda la scelta prima della prova;
  - letto da `aria-live` insieme all'esito.
- **Testi facoltativi nel JSON:** se `prefix_text` o `expected_text` mancano, la pagina li ricava dagli ID con il tokenizer di Pythia (`AutoTokenizer` di Transformers.js, scaricato da solo se nessun modello è ancora caricato). Il testo generato è già convertito oggi da `lib/tokens.js`.
- **Guida, nuova sezione «Costruisci il tuo file dei prefissi»** (`#crea-prefissi`, tra le sezioni comuni), con il link dal passo «Prefissi noti» della pagina Inizio:
  1. dove trovare le sequenze: [EleutherAI/pythia-memorized-evals](https://huggingface.co/datasets/EleutherAI/pythia-memorized-evals), split `duped.70m` e `deduped.70m`. Ogni riga ha `index` e `tokens`, cioè 64 ID; il visualizzatore di Hugging Face permette di scorrerle;
  2. come comporre una voce: i primi 32 ID diventano `prefix_ids`, gli altri 32 `expected_ids`; poi `index`, `split`, `type: "memorized"`, `reviewed: true` e un `alert` scritto da te;
  3. come vedere il testo: lasciare vuoti i campi di testo (li ricava il lab) oppure usare il frammento Python con `AutoTokenizer.from_pretrained("EleutherAI/pythia-70m").decode(ids)`;
  4. come scegliere sequenze interessanti:
     - tipi diversi: codice, licenze, testi fissi di siti, formule;
     - **escludere** email, numeri di telefono e nomi di persone;
     - **provare ogni voce nella modalità B prima della lezione**, perché il dataset non coincide del tutto con i modelli del browser (`docs/test-report.md`, T3);
     - per una selezione automatica con filtri, `scripts/prepare_prefixes.py` (README);
  5. regole: il file non si pubblica e si cancella dopo la lezione (D1);
  6. **«Scarica il modello di file»:** `site/prefixes-template.json`, con una voce inventata e tutti i campi commentati nella guida.

## 17. Modalità B unificata: «Un modello | Confronto» (29/11, D13, priorità 1)

La vecchia modalità C (confronto) diventa uno stato della B. Motivo: B e C usano lo stesso elenco, la stessa continuazione attesa e gli stessi tre numeri; tre modalità raccontano meglio la storia (A alla cieca, B con l'inizio giusto, C attaccante che non sa che cosa cercare) e la barra in basso del telefono resta a quattro schede.

### Struttura
- **Una sola vista `#view-b`.** Titolo invariato: «Modalità B · prefissi noti». Il paragrafo sotto il titolo cambia con lo stato:
  - *Un modello:* testo attuale («Scegli un prefisso e genera 32 token…»);
  - *Confronto:* «Lo stesso prefisso sui due modelli gemelli: cambiano solo i dati di addestramento, originali o senza doppioni.»
- **Controllo a due segmenti**, non un interruttore on/off: `div.seg` con `role="group"` e `aria-label="Come eseguire il prefisso"`, due pulsanti con `aria-pressed`: **«Un modello»** e **«Confronto»**. Stesso stile del selettore della variante. Sta **all'inizio della riga `.actions`**: nessuna riga nuova.
- **Riga `.actions` per stato:**
  - *Un modello:* controllo · «Prefisso ▾» (solo dove c'è) · «Modello» con selettore · «Genera»;
  - *Confronto:* controllo · «Prefisso ▾» · «Confronta» · nota breve «I modelli vengono caricati e liberati in sequenza.»
- **Pulsanti di aiuto nell'intestazione:**
  - *Un modello:* «Come leggere il confronto ↗» (`#s7b`) e «Perché proprio Pythia ↗» (`#perche-pythia`);
  - *Confronto:* «Deduplicazione ↗» (`#s11`, con l'attuale `title`) e «Perché proprio Pythia ↗».
  - «Il rischio in prospettiva ↗» lascia la B e passerà alla nuova C.
- **Risultati:** *Un modello* usa il blocco risultato della B attuale; *Confronto* il blocco a due schede della C attuale, con avviso e legenda. Se ne vede uno solo. Ogni stato ha il suo testo vuoto («…premi «Genera»» / «…premi «Confronta»»).

### Comportamento
- **Il prefisso scelto resta** quando si cambia stato; **i risultati si cancellano** e torna il testo vuoto dello stato, per non mescolare un modello e due.
- **Indirizzi:** `#b` apre «Un modello», `#b-confronto` apre «Confronto». Il cambio di stato aggiorna l'indirizzo con `history.replaceState`, senza nuove voci nella cronologia. **Finché la nuova C non esiste, `#c` apre `#b-confronto`.**
- **Ctrl+Invio** esegue «Genera» o «Confronta» secondo lo stato.
- **Durante un'elaborazione** il controllo è disabilitato.
- **Annuncio** (`#announcer`): «Modalità B: un modello» / «Modalità B: confronto tra i due modelli».
- **Registro:** modalità «B» per un modello, **«B · confronto»** per il confronto (prima «C»). Colonne del CSV invariate.
- **Schede delle viste:** finché la nuova C non c'è, **Inizio · A · B**; la scheda C è nascosta e fuori dall'ordine di tabulazione, il tasto 3 non fa nulla. Pagina Inizio: i pulsanti delle modalità diventano «B · Prefissi noti» e «B · Confronto» (apre `#b-confronto`).
- **Glossario della pagina Inizio:** la voce «Modalità A, B, C» diventa «Modalità A, B» — «Alla cieca; con i prefissi noti, su un modello o in confronto tra i due.»
- **Tour:** il passo «Le modalità» diventa «A è alla cieca, con frasi suggerite e 32 token generati; B usa i prefissi noti, su un modello o in confronto tra i due.» Nuovo passo dopo «Leggere il risultato», sul controllo: titolo «Un modello o confronto», testo «Con «Confronto» lo stesso prefisso va ai due modelli gemelli: cambiano solo i dati di addestramento, originali o senza doppioni.», guida `guida.html#s11`.
- **Modalità avanzata:** «Esegui tutti» e «Entrambi» restano come sono.

### Criteri di accettazione
Valgono CA11 e CA12 in **entrambi gli stati**. A 1366×657, dopo «Genera» e dopo «Confronta» con ciascuno dei 22 prefissi, la vista B ha almeno 8 px liberi sotto il contenuto. I test da passare prima della PR sono nell'issue.

## 18. Nuova modalità C: generazione libera (29/11, D12, D13, priorità 2)

Simula l'attaccante che non sa che cosa cercare (metodo di Carlini e colleghi, 2021): il modello genera a ruota libera, la pagina ordina i testi per «sospetto di ricordo» e verifica quali sono davvero nei dati di addestramento. Si costruisce dopo §17 e dopo il file delle impronte.

### Flusso per chi usa la pagina
1. **Avvio.** Un pulsante «Avvia», con una riga che dice che cosa succederà («100 testi. Servono i due modelli, caricati uno alla volta nella variante scelta»); la durata non è promessa, la stima compare durante l'esecuzione. Nessun testo da scrivere, nessun prefisso.
2. **Genera.** Il modello sui dati originali produce 100 campioni da 64 token nuovi, partendo dal token di fine documento (ID 0), con campionamento (`do_sample`, `top_k` 40, temperatura 1). I testi compaiono uno alla volta.
3. **Ordina.** Per ogni campione: media di −log p (log-perplessità) del modello originale divisa per quella del deduplicato (una forward per modello). Più è bassa, più il testo è sospetto. Il riquadro del testo in esame mostra invece le due perplessità arrotondate.
4. **Verifica.** Tutti i 100 campioni si confrontano con le impronte (D12): ogni blocco di 32 token consecutivi del campione (33 blocchi) si cerca nell'elenco. Locale e istantaneo.
5. **Risultato.** Una frase: «Su 100 testi, *N* sono pezzi dei dati di addestramento; *M* tra i 10 più sospetti.» Link alla guida: `#s13` e `#rischio-in-prospettiva`; la sezione `#s11b` spiega la modalità.

### Interfaccia (priorità: la comprensione)
- **Barra dei quattro passi** sempre visibile (Genera → Ordina → Verifica → Risultato), passo corrente evidenziato e una frase che spiega che cosa sta facendo il lab; contatore «37/100» al passo 1 e «200/200» al passo 2, che conta le due letture.
- **Grafico a 100 punti** in una striscia orizzontale, ordinati da sinistra (più sospetti) a destra; i primi 10 in una fascia evidenziata; dopo la verifica i ricordi confermati diventano verdi con ✓, gli altri grigi. Legenda sempre visibile. Ogni punto è un pulsante: un clic mostra il testo del campione in un riquadro sotto. Alternativa accessibile: elenco dei primi 10 con etichetta «✓ Nei dati di addestramento» / «? Non verificato».
- **Testi mostrati:** email, numeri di telefono (almeno 7 cifre con separatori) e indirizzi web sostituiti da «[email nascosta]», «[numero nascosto]», «[indirizzo nascosto]», con una nota che spiega perché (il Pile contiene dati personali reali).
- **Nota sul limite**, vicino al risultato: «? Non verificato non vuol dire inventato: l'elenco contiene solo le sequenze note come memorizzate.»
- **Scorrimento (deciso il 7/12, #224):** la pagina non scorre mai, in nessuno dei quattro passi, a 1366×657 e a 1280×600. Durante i passi 1–3 restano visibili senza scorrere «Avvia», i quattro box dei passi e la striscia. A risultato pronto può scorrere **solo l'area della vista** (`#view-c`), che non trascina con sé la barra in alto; il risultato si raggiunge scorrendo quella.
- **Una sola scala (deciso il 9/12, #228):** grafico, striscia e riquadro del dettaglio usano la
  stessa trasformazione, `t = ln(max(NLL, 0,05))` normalizzata fra il minimo e il massimo di `t`
  su tutti i valori letti nella corsa, dei due modelli insieme. La perplessità compare solo come
  numero e come etichetta delle tacche. Nel grafico i due assi hanno la stessa scala e l'area è
  quadrata, quindi un rapporto costante è una retta parallela alla diagonale; una seconda retta
  parallela, al rapporto del 10° testo, è la soglia dei 10 più sospetti (retta grigia
  tratteggiata, `--text-2`: l'arancione è il colore del gemello e qui confonderebbe). Le due barre
  del dettaglio hanno il colore della striscia (blu `--run` l'originale, arancione `--warn` il
  gemello); le tacche dei due assi sono quattro, con i numeri in perplessità.
- **Animazioni** con `prefers-reduced-motion`. CA11 a 1366×657 e 1280×600, CA12 sul telefono.
- **Registro (solo modalità avanzata, §19):** una riga per esecuzione, modalità «C», con soli numeri (campioni, verificati, verificati tra i primi 10, parametri, variante). **Nessun testo**, anche con «Includi i testi».
- **Riga per la classe:** a risultato pronto, «Copia il risultato per la classe» (§19), per tutti.

### File delle impronte (D12)
- **Origine:** `EleutherAI/pythia-memorized-evals`, split `duped.70m` e `deduped.70m`, a una revisione fissata e registrata. Si leggono solo i campi `tokens` (64 ID) e `index`.
- **Blocchi:** lunghezza 32, inizio alle posizioni 0, 16 e 32 di ogni riga.
- **Impronta:** SHA-256 dei 32 ID codificati come interi senza segno a 16 bit little-endian (64 byte); si tengono i **primi 6 byte**, letti come intero big-endian a 48 bit.
- **Vettori di prova** (devono coincidere in Python e in JavaScript):
  - ID 0, 1, …, 31 → `8ddaed4c3145`;
  - ID 50000, 50001, …, 50031 → `3cf44541f554`;
  - 32 volte l'ID 0 → `f5a5fd42d16a`.
- **File `site/fingerprints/memorized-70m.bin`:** valori unici in ordine crescente, 6 byte ciascuno, big-endian, senza intestazione. Dimensione reale (revisione `d97edd12…`, #175): 6.730.986 byte, 1.121.831 impronte uniche su 2,63 milioni di blocchi.
- **Manifesto `site/fingerprints/memorized-70m.json`:** `format` (1), `dataset`, `revision`, righe per split, `window` (32), `starts` ([0, 16, 32]), `hash` («sha256-48»), `record_bytes` (6), `count`, `bin_sha256`, `created`.
- **Nel browser:** il file si scarica solo all'apertura della C, con barra di avanzamento; ricerca binaria.
- **Copertura e limiti:** un ricordo si trova se il campione contiene per intero uno dei tre blocchi, cioè almeno 47 token consecutivi di una sequenza dell'elenco. Probabilità di una coincidenza casuale tra impronte trascurabile (circa 1 su 76.000 per esecuzione di 100 campioni: 3.300 finestre su 1.121.831 impronte). L'elenco unisce i due split, quindi un'impronta trovata non dice da quale modello viene. Verifica sui dati reali: 16/16 voci pubbliche trovate, 0/6 controlli.

## 19. Registro per il formatore, riga per la classe (9/12, D14, priorità 2)

**Perché.** Per chi partecipa il registro non produce nulla di utile: la B è deterministica, quindi le righe di venti persone sono venti copie dello stesso dato; la A è esplorazione personale; i CSV restano sui portatili. La C invece cambia a ogni avvio: venti partecipanti fanno 2.000 testi invece di 100, e sommati mostrano quello che Carlini fa su scala. Questa sezione prevale sulle righe precedenti che parlano del registro (§3, §5, §8, §13, §15).

### Per tutti
- **Barra in alto:** nessun pulsante «Registro» e nessun contatore. Sul telefono il pannello «⋯» non ha la voce Registro.
- **Nessun avviso alla chiusura** della pagina.
- **Pagina Inizio:**
  - il glossario perde la riga «registro»;
  - il tour passa da 8 a 7 passi (si toglie l'ultimo, «Il registro»; la issue #230 diceva
    «da 6 a 5», ma il tour ne aveva già otto);
  - il piè di pagina ospita l'interruttore «Modalità avanzata» (`role="switch"`, `aria-checked`), con una riga di spiegazione rivolta al formatore: «Per chi conduce il laboratorio: mostra il registro dei tentativi e l'esportazione CSV dei risultati. Agli altri non serve.» (18 parole, #231).
- **Modalità C, a risultato pronto:** sotto la frase del risultato, il pulsante **«Copia il risultato per la classe»** (secondario, non primario).
  - Copia negli appunti **una sola riga TSV**, senza intestazione, con 6 colonne in quest'ordine:

    | colonna | contenuto | esempio |
    |---|---|---|
    | data | data locale, `AAAA-MM-GG` | `2026-12-09` |
    | variante | `fp32` o `q8` | `fp32` |
    | testi | testi letti da entrambi i modelli | `100` |
    | verificati | testi trovati nelle impronte | `2` |
    | nei primi 10 | verificati tra i 10 più sospetti | `1` |
    | completa | `sì` solo se i 100 testi sono stati scritti, letti da entrambi i modelli e verificati tutti (`verified` vero o falso, mai assente); in ogni altro caso `no` | `sì` |

  - **Solo le righe con `completa = sì` entrano nei totali della classe:** una corsa interrotta, con
    un testo letto da un modello solo o con la verifica non disponibile (file delle impronte mancante o
    non valido: `verified` resta assente) scrive `no`, così i suoi testi non abbassano la quota.
  - Numeri interi senza separatori, così Google Fogli ed Excel con impostazioni italiane li leggono come numeri.
  - **Mai testi, mai nomi**, neppure in modalità avanzata.
  - Dopo la copia, l'avviso breve «Riga copiata: incollala nel foglio condiviso della classe.» (#231). Se gli appunti non sono disponibili, la riga compare in un campo di sola lettura già selezionato.
  - Il pulsante sparisce all'avvio di una nuova esecuzione e ricompare con il nuovo risultato.

### In modalità avanzata
- Il pulsante «Registro» con il contatore torna nella barra in alto; pannello, schede «Esecuzione completa» e «Strumenti», «Includi i testi», «Copia per il foglio» ed «Esporta CSV» come oggi (§3, §8).
- Il registro si raccoglie anche a modalità spenta: accendendola si vedono tutti i tentativi della sessione.
- L'avviso alla chiusura compare solo con la modalità avanzata accesa e il registro non vuoto.

### Pagina del formatore e guida
Testi scritti nella issue #231, su questi contenuti.
- `formatore.html`: nuova sezione «Il foglio della classe» (`#foglio`, dopo la scaletta). Contiene:
  - come preparare un foglio Google condiviso in modifica con il link;
  - la riga di intestazione da incollare (le 6 colonne sopra);
  - le formule di somma (testi, verificati, nei primi 10, solo le righe con `completa = sì`), con le
    etichette in G (G2…G7) e le formule in H (H2…H7), così le une non coprono le altre;
  - come leggere il totale: quota di ricordi sul totale dei testi e precisione dell'ordinamento nei primi 10;
  - l'avvertenza di non scrivere nomi;
  - un esempio numerico inventato con le due quote (10,7% e 48%) e la cautela di non mescolare varianti;
  - dove sta ora la modalità avanzata: interruttore in fondo alla vista Inizio, menu «⋯», Ctrl+Alt+A, `?avanzata`.
- `guida.html`: la sezione «Il registro» diventa «Il risultato per la classe» (`#risultato-classe`, dentro «Come si usa il lab»); le righe sulla modalità avanzata indicano il nuovo interruttore e lì si spiega il registro. La guida non nomina il formatore: il link del piè di pagina si chiama «Pagina per chi conduce il laboratorio».

