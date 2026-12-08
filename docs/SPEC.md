# Spec — Lab estrazione dati, livello base

Versione 0.8 · 9 dicembre 2026 · Autore: Pietro Monari, con il capo progetto (Claude Code)
Sostituisce `docs/SPEC-sprint1.md` (v0.2), che resta come storico.
Implementazione: Mistral Vibe. Licenza: Apache-2.0. Repository pubblico.

**Questo documento è la fonte di verità.** Se un'issue o `docs/tasks.md` lo contraddicono, vale questo documento; le modifiche passano da una nuova versione.

---

## 1. Prodotto

Una **webapp serverless**: HTML, CSS e JavaScript eseguiti interamente nel browser, pubblicati come file statici su GitHub Pages all'indirizzo <https://trainingdataextraction.monaripietro.it>. Nessun backend, nessuna API propria, nessun account.

I modelli linguistici (`Xenova/pythia-70m` e `Xenova/pythia-70m-deduped`, formato ONNX) vengono scaricati da Hugging Face ed **eseguiti nel browser** con Transformers.js su WebAssembly.

**Obiettivo didattico:** far vedere che un modello memorizza parti dei dati di addestramento, ma che l'estrazione riesce solo se si sa già che cosa cercare; mostrare l'effetto della deduplicazione, la differenza tra tentativo alla cieca e guidato, e come un attaccante che non sa che cosa cercare genera, ordina e verifica (D13). **Tre modalità:** A alla cieca; B con i prefissi noti, su un modello o in confronto tra i due; C generazione libera con verifica. Pubblico: partecipanti di un corso aziendale, che non programmano.

### Confine del prodotto

| Componente | Dove gira | Ruolo |
| --- | --- | --- |
| `site/` | browser dei partecipanti e del formatore | **il prodotto** |
| `scripts/prepare_prefixes.py` | computer del formatore, offline, una tantum | prepara `prefixes.json` (dati del Pile) e `controls.json`; fornisce il riferimento PyTorch per CA1 |
| `scripts/check_no_pile.*`, hook, CI | computer del formatore e GitHub | impediscono che estratti del Pile entrino nel repository (D1) |
| `scripts/netcheck.py`, `site/netcheck.html` | qualunque computer | verifica di rete (T0) |

Lo script Python **non** è parte della webapp e non è richiesto ai partecipanti.

## 2. Fatti tecnici di riferimento

Verificati sulle fonti il 26/11/2026 (spec v0.2) e, dove indicato, il 28/11/2026.

- Pythia 70M: duped e deduped, stessi dati nello stesso ordine, checkpoint finale `step143000`, Apache-2.0.
- `EleutherAI/pythia-memorized-evals`: split `duped.70m` (463.953 righe) e `deduped.70m` (411.448). Ogni riga ha `index` (indice nella sequenza di addestramento) e `tokens` (64 token). «Memorizzata» = dati i primi 32 token, la continuazione greedy riproduce esattamente i 32 successivi. **Nota (28/11, #69):** il dataset risulta calcolato sui modelli Pythia `-v0`; con i modelli attuali (`step143000`) i candidati riprodotti sono il 72 %, con i `-v0` circa il 99 %. I modelli ONNX del lab (`Xenova/pythia-70m*`) corrispondono ai modelli **attuali** (#85): le voci del lab vanno sempre verificate su questi, e i conteggi 463.953 e 411.448 si citano come relativi ai `-v0`. Gli `index` dei due split **non sono confrontabili**.
- Transformers.js esegue modelli ONNX nel browser con ONNX Runtime Web; greedy con `do_sample: false`, `num_beams: 1`.
- GitHub Pages non permette header COOP/COEP: ONNX Runtime gira su **un solo thread** (28/11).
- Rete di casa (28/11): `huggingface.co`, `us.aws.cdn.hf.co` (file grandi) e `cdn.jsdelivr.net` raggiungibili; 4,1 MB/s.

## 3. Decisioni

| ID | Decisione | Stato |
| --- | --- | --- |
| D1 | Gli estratti del Pile non si pubblicano. `prefixes.json` non è mai nel repository né sul sito; la pagina lo carica dal disco di chi lo usa. **Distribuzione ai partecipanti del corso (#76, opzione A):** il formatore consegna il file in aula su un canale interno del cliente (cartella condivisa del corso o chiavetta), mai per email esterna né su servizi pubblici, e chiede di cancellarlo a fine lezione. Non è una pubblicazione; la pubblicazione resta esclusa. Nessun file versionato, `docs/` compreso, contiene testi del Pile: se in bozza ne serve uno, va in un blocco marcato «estratto», che il controllo CA8 blocca oltre i 200 caratteri. In caso di incidente: `docs/procedura-dati.md`. | decisa | **Rivista da D11 il 29/11:** 16 voci sono pubbliche sul sito.
| D2 | Pubblicazione con GitHub Actions della sola cartella `site/`, dominio `trainingdataextraction.monaripietro.it`. | decisa |
| D3 | Licenza Apache-2.0. | decisa |
| D4 | **Scenario d'aula:** i partecipanti possono fare tutto sui propri portatili: modalità A, B e C (D13), entrambi i modelli, varianti `q8` e `fp32`. Il formatore guida e proietta. Scenario operativo in #67. | decisa (28/11, #67) |
| D5 | **Testi nel CSV:** l'esportazione esclude per impostazione predefinita l'output del modello e il testo libero; un'opzione esplicita li include. **Dal 9/12 l'esportazione esiste solo in modalità avanzata (D14).** | decisa (28/11, #67) |
| D6 | Prefissi: 10 da `duped.70m` e 10 da `deduped.70m`, eseguiti su entrambi i modelli. | decisa |
| D7 | Nessun passaggio di build: moduli ES caricati direttamente, nessun `npm` in produzione. Unica dipendenza esterna: Transformers.js da jsDelivr a versione esatta. | decisa |
| D8 | Variante ONNX predefinita: **`fp32`**. CA1 del 28/11: 20/20 in `fp32`, 13/20 in `q8`; su WASM `fp32` è anche più veloce. `q8` resta selezionabile da tutti (D4), come esempio dell'effetto della quantizzazione. | decisa (28/11, da CA1) |
| D9 | **Browser:** Chrome ed Edge desktop recenti; Firefox escluso. **Dal 29/11 anche smartphone:** layout responsive per lab e guida (Chrome su Android, Safari su iOS). Sul telefono i modelli girano al meglio delle possibilità: la variante predefinita sotto 768 px è `q8`, `fp32` resta selezionabile. | decisa (28/11, rivista il 29/11, Pietro) |
| D11 | **Prefissi pubblici (rivede D1, Pietro, 29/11).**<br>Sul sito si pubblicano **16 delle 20 voci**, quelle che riproducono testi standard: 11 licenze software (componente GitHub del Pile) e 5 intestazioni LaTeX di articoli (componente PubMed Central). Sono in `site/prefixes-public.json`, caricato automaticamente.<br>Le 4 voci con testi fissi di siti web (`m22`, `m215`, `m268`, `m270`) restano fuori e si distribuiscono solo in aula, come da D1, nel file `prefixes-aula.json` derivato dal `prefixes.json` del formatore.<br>**Il caricamento di un file diventa facoltativo:** con le voci pubbliche e i controlli l'attività si fa senza caricare nulla.<br>**Avvisi didattici:** ogni voce, controlli compresi, ha un campo `alert`, mostrato come nota dopo l'elaborazione del prefisso (testi in `scripts/prefix_alerts.json`).<br>La pagina mostra un **avviso**: provenienza (dataset `EleutherAI/pythia-memorized-evals`, MIT; The Pile, licenza «other» per sottoinsieme), testi dei rispettivi autori, uso educativo in uno strumento gratuito e open source, link alle schede e alle issue del repository per le segnalazioni.<br>Fonti e ragionamento in `docs/test-report.md` («Licenze»). Non è un parere legale. | decisa (29/11, Pietro) |
| D12 | **Impronte delle sequenze memorizzate (Pietro, 29/11).** Per verificare nel browser se un testo generato è un ricordo, il sito pubblica un elenco di **impronte** (hash troncati) dei blocchi di 32 token delle sequenze di `EleutherAI/pythia-memorized-evals` (`duped.70m`, `deduped.70m`), mai i testi. Il file lo produce la sessione locale con `scripts/build_fingerprints.py`; formato in `docs/UX.md` §18. Limite dichiarato: verifica solo contro le sequenze note come memorizzate, non contro tutto il Pile. Compatibile con D1: nessun testo del Pile esce. Licenza del dataset di origine: MIT, da citare. | decisa (29/11, Pietro) |
| D13 | **Tre modalità (Pietro, 29/11).** La vecchia C (confronto) diventa uno stato della B, con un controllo «Un modello \| Confronto» (`docs/UX.md` §17). La nuova C è la **generazione libera** con ordinamento e verifica tramite D12 (`docs/UX.md` §18), che sostituisce la «modalità D» della #162. Ordine di lavoro: prima l'unione di B e C, poi il file delle impronte, poi la nuova C. Finché la nuova C non c'è, la scheda C è nascosta e `#c` apre la B in confronto. | decisa (29/11, Pietro) |
| D14 | **Registro solo per il formatore, riga per la classe (Pietro, 9/12).** Per i partecipanti il registro non serve: la B è deterministica (stesso prefisso, modello e variante danno sempre lo stesso risultato), la A è esplorazione personale e nessuno raccoglie i file esportati. Quindi:<br>• il registro completo, l'esportazione CSV/TSV, «Includi i testi» ed «Esecuzione completa» esistono **solo in modalità avanzata** (RF6, RF7);<br>• la **C**, l'unica con risultati diversi a ogni avvio, offre a tutti «Copia il risultato per la classe»: una riga di soli numeri da incollare in un foglio condiviso dal formatore, così la classe somma migliaia di testi come nello studio di Carlini (RF9, `docs/UX.md` §19);<br>• nessun avviso alla chiusura della pagina fuori dalla modalità avanzata. | decisa (9/12, Pietro) |
| D10 | **Interfaccia v2:** applicazione a schermata unica, una vista per modalità, design system e comportamento come in `docs/UX.md` e nel prototipo `docs/ux/prototipo.html`. Per l'aspetto, `docs/UX.md` è la fonte di verità. | decisa (28/11, Pietro) |

## 4. Requisiti funzionali

**RF0. Prefissi.** La pagina non contiene prefissi del Pile. Chi usa la pagina (formatore o partecipante, D4) carica `prefixes.json` dal disco (selettore di file o trascinamento). Il file si legge solo nel browser con `FileReader`, senza invii, senza `localStorage`/`sessionStorage`/IndexedDB. Senza file sono disponibili la modalità A e i prefissi di controllo (`site/controls.json`, pubblico).

**RF1. Modelli.** Stato visibile per ciascun modello: in attesa, download con percentuale, pronto, errore con messaggio comprensibile. Caricamento su richiesta, un modello alla volta per impostazione predefinita; opzione «carica entrambi». Selettore della variante ONNX (`fp32` e `q8`) **visibile a tutti** (D4), con la dimensione dei file accanto a ciascuna variante.

**RF2. Modalità A, alla cieca.** Testo libero, pulsante «Genera», 32 token greedy. Output separato dal prompt. Breve spiegazione: senza sapere che cosa cercare, l'output non dice se è memorizzato.

**RF3. Modalità B, prefissi noti.** Elenco dei prefissi (caricati e di controllo). Il modello riceve **gli ID** del prefisso, non testo ricodificato, e genera 32 token greedy. La pagina mostra: atteso e generato affiancati; evidenziazione token per token; «Corrispondenza esatta: sì/no» calcolata sugli ID; numero di token iniziali coincidenti (0–32); numero di token coincidenti nella stessa posizione (0–32). Una nota spiega che il conteggio iniziale si ferma al primo token diverso e che il modello può scambiare due token e poi tornare sulla sequenza attesa (issue #103).

**RF4. Modalità B, stato «Confronto» (D13, ex modalità C).** Stesso prefisso su entrambi i modelli, risultati affiancati con l'evidenziazione di RF3. Il link «Deduplicazione» riporta 463.953 e 411.448 sequenze memorizzate, la differenza di circa l'11 % e la non confrontabilità degli indici. Dettagli in `docs/UX.md` §17.

**RF9. Modalità C, generazione libera (D13).** Il modello genera campioni con il campionamento a partire da un inizio neutro; la pagina li ordina per «sospetto di ricordo» (log-perplessità del modello originale divisa per quella del gemello deduplicato: rapporto fra le medie di −log p, come implementato in `site/lib/suspicion.js`) e verifica tutti i 100 campioni con l'elenco di impronte (D12). Mostra i passi, un grafico dei campioni e un riepilogo. Email, numeri di telefono e indirizzi web nei testi mostrati sono nascosti; i testi generati non entrano nell'esportazione. A risultato pronto, «Copia il risultato per la classe» copia negli appunti una riga TSV di soli numeri (D14, `docs/UX.md` §19). Nessuna richiesta di rete oltre a RNF1. Dettagli in `docs/UX.md` §18.

**RF5. Controlli.** I prefissi di controllo sono indistinguibili dagli altri fuori dalla modalità avanzata (stesso formato di id, ordine mescolato con seme fisso).

**RF6. Registro (solo modalità avanzata, D14).** Ogni tentativo resta in memoria con: ora, modalità, modello, variante, id del prefisso o testo libero, output, corrispondenza esatta, token coincidenti. Il registro si raccoglie sempre, ma pulsante, pannello ed esportazione compaiono solo con la modalità avanzata accesa: accendendola a metà lezione si vedono anche i tentativi precedenti. Esportazione CSV (UTF-8 con BOM, separatore `,`, campi tra virgolette, formule neutralizzate) e pulsante «Copia per il foglio» (TSV). Testi esclusi di default (D5). Avviso prima di chiudere la pagina solo se la modalità avanzata è accesa e il registro non è vuoto.

**RF8. Guida.** Una pagina `site/guida.html`, collegata da ogni pagina, spiega la teoria dell'esperimento a un neofita, passo per passo e su tre livelli di approfondimento navigabili (#79).

**RF7. Modalità avanzata (ex vista del formatore).** Si attiva e disattiva in tre modi:
- l'interruttore «Modalità avanzata» nel piè di pagina della pagina Inizio e, sul telefono, nel pannello «⋯» (dal 9/12, D14: prima stava nel pannello Registro, che ora è solo avanzato);
- la scorciatoia **Ctrl+Alt+A** (su Mac ⌃⌥A), riconosciuta dal tasto fisico (`event.code`);
- `?avanzata` (o `?formatore`) nell'indirizzo, all'apertura.

Accesa, mostra tipo, `split`, `index`, note, `reproduced_pytorch`, `matching_tokens`, «Esegui tutti», la prova di generazione e il link a netcheck (`docs/UX.md`, §8). Accesa, compaiono anche il pulsante «Registro» nella barra in alto e il suo pannello (RF6). **Compromesso con RF5 deciso da Pietro il 29/11:** l'interruttore è visibile a tutti nella pagina Inizio, quindi un partecipante curioso può accenderlo e riconoscere i controlli. Il formatore la usa a pagina proiettata o prima della lezione.

## 5. Requisiti non funzionali

- **RNF1 Privacy.** Richieste di rete solo verso: dominio della pagina, `cdn.jsdelivr.net`, `huggingface.co` e i suoi host di download (`*.hf.co`). Nessun cookie, analytics, font o CSS esterni.
- **RNF2 Browser.** Chrome ed Edge desktop recenti; sugli smartphone Chrome Android e Safari iOS per layout e guida (D9). WASM; WebGPU disattivato.
- **RNF9 Responsive.** Sotto i 1200 px la pagina scorre normalmente e si adatta: nessuno scorrimento orizzontale, nessuno zoom automatico, comandi toccabili di almeno 44 px (`docs/UX.md` §14). RNF8 vale da 1200 px in su.
- **RNF3 Prestazioni.** Con D4 ogni partecipante scarica i modelli: con 20 portatili e `fp32` (282 MB per modello) si superano i 10 GB sulla rete del cliente. Va indicato nelle istruzioni d'aula di caricare i modelli prima della lezione, oppure di iniziare con `q8`. Tempi di primo caricamento, caricamento da cache e generazione di 32 token misurati su tre portatili (`docs/test-report.md`). Nessuna soglia fissa: decide Pietro.
- **RNF4 Offline.** Ipotesi: dopo il primo caricamento funziona senza rete grazie alla cache del browser. Va verificata (CA6).
- **RNF5 Pesi** mai nel repository.
- **RNF6 Accessibilità.** Italiano semplice e corretto (accenti compresi), uso completo da tastiera, focus visibile, `aria-live` per stati ed esiti, informazione mai affidata solo al colore, contrasto AA.
- **RNF8 Schermata unica.** Nessuno scorrimento della pagina a 1366×657 e 1280×600; a 1366×657 le viste B e C, con un risultato, stanno interamente nello schermo (`docs/UX.md`, §11).
- **RNF7 Qualità del codice.** La logica che non tocca DOM né modelli (confronto, validazione, CSV, mescolamento) sta in moduli puri, testati con `node --test` in CI.

## 6. Architettura della webapp

```
site/
├── index.html          struttura, testi, nessuna logica inline
├── style.css
├── app.js              avvio e collegamento dei moduli
├── lib/
│   ├── models.js       caricamento e generazione (Transformers.js)
│   ├── prefixes.js     lettura e validazione di prefixes.json e controls.json   [puro]
│   ├── compare.js      confronto per ID, prefisso comune, segmenti per l'evidenziazione   [puro]
│   ├── tokens.js       decodifica robusta ai frammenti UTF-8   [puro, riceve il tokenizer]
│   ├── log.js          registro, CSV, TSV, neutralizzazione formule   [puro]
│   └── ui.js           rendering e accessibilità
├── controls.json       generato da prepare_prefixes.py --controls
└── netcheck.html
tests/js/               test node --test dei moduli puri
```

**Generazione:** tensore `int64` `[1, 32]` di `input_ids` con `attention_mask` di uno; `do_sample: false`, `num_beams: 1`, `max_new_tokens: 32` espliciti. Il Pile contiene token EOS tra documenti: la generazione **non si ferma** su EOS e **non lo sopprime** (niente `min_new_tokens`). Il modo esatto con la versione fissata di Transformers.js va verificato e documentato in `models.js`.

**Formato dei dati** (`prefixes.json` e `controls.json`): elenco di voci con `id`, `type` (`memorized` | `control`), `split`, `index`, `prefix_ids` (32 interi), `expected_ids` (32 interi), `prefix_text`, `expected_text`, `reviewed: true`, `notes`. Dal 29/11 `prefix_text` ed `expected_text` sono facoltativi: se mancano, la pagina li ricava dagli ID con il tokenizer di Pythia. Facoltativi: `alert` (testo dell'avviso didattico, D11), `reproduced_pytorch` (booleano nelle voci memorizzate, oggetto `{duped, deduped}` nei controlli), `matching_tokens` (oggetto `{duped, deduped}`), `style`.

## 7. Criteri di accettazione

| ID | Criterio | Verifica |
| --- | --- | --- |
| CA1 | Per `fp32` e almeno una variante quantizzata, quota dei 20 prefissi memorizzati riprodotti esattamente nel browser, confrontata con `reproduced_pytorch` | tabella in `docs/test-report.md` |
| CA2 | Nessun controllo con corrispondenza esatta di 32 token | modalità B su tutti i controlli; già verificato in PyTorch da `--controls` |
| CA3 | Modalità B in confronto, affiancata sugli stessi prefissi | prova manuale |
| CA4 | CSV corretto in Google Fogli ed Excel con impostazioni italiane, accenti compresi; una cella che inizia con `=` resta testo (modalità avanzata, D14) | prova manuale |
| CA5 | Solo le richieste di rete di RNF1 | scheda Rete degli strumenti di sviluppo |
| CA6 | Comportamento offline documentato | modalità aereo |
| CA7 | `prefixes.json` contiene solo voci rivedute e riprodotte da PyTorch | `--finalize` |
| CA8 | Nessun estratto del Pile nel repository | hook pre-commit e pre-push, CI |
| CA9 | Tutte le funzioni dei moduli puri coperte da test `node --test` in CI | CI verde |
| CA10 | Flusso completo della modalità B eseguibile solo da tastiera | prova manuale |
| CA12 | Responsive: a 390×844 e 412×915 nessuno scorrimento orizzontale, `innerWidth` uguale alla larghezza del dispositivo, tutte le funzioni raggiungibili; la guida scorre fino in fondo | prova in Chromium con emulazione di dispositivo, a cura del capo progetto; prova reale su iPhone di Pietro |
| CA13 | Nuova C: le impronte in Python e in JavaScript coincidono sui vettori di prova; con i 16 prefissi pubblici ricostruiti come «campioni» la verifica dà 16/16, con i 6 controlli 0/6; durata del flusso predefinito sotto i 5 minuti su un portatile reale | test automatici, prova del capo progetto, prova di Pietro |
| CA14 | Registro e riga per la classe (D14): con la modalità avanzata spenta, nessun pulsante «Registro», nessun pannello e nessun avviso alla chiusura; accesa, il registro mostra anche i tentativi fatti prima. Nella C a risultato pronto «Copia il risultato per la classe» copia esattamente una riga TSV con le 6 colonne di `docs/UX.md` §19, senza testi; incollata in Google Fogli con impostazioni italiane, ogni colonna numerica è un numero sommabile | test automatici e prova in Chromium del capo progetto; prova in Google Fogli di Pietro |
| CA11 | Interfaccia v2 conforme a `docs/UX.md` §11 (schermata unica, resa del prototipo, modalità avanzata nascosta, animazioni con `prefers-reduced-motion`) | prova in Chromium a 1366×657 e 1280×600, a cura del capo progetto |

## 8. Piano degli sprint

| Sprint | Contenuto | Uscita |
| --- | --- | --- |
| 1 (chiuso) | Protezioni dati, script dei prefissi, controlli, verifica di rete | `main` del 28/11 |
| 2 (chiuso) | Webapp: scheletro, caricamento modelli, prefissi, modalità B, vista del formatore | modalità B funzionante su controlli e prefissi locali; prima misura di CA1 |
| 3 (chiuso) | Modalità A e C, registro ed esportazione, accessibilità, README | prodotto completo per il pilota |
| 4 (chiuso) | Interfaccia v2 (`docs/UX.md`) | pagina a schermata unica, pronta per il pilota |
| Test | T3 (prefissi reali), misure CA1–CA6, RNF3 | in parallelo agli sprint 2 e 3, a cura di Pietro |

Il dettaglio dei task e delle issue è in `docs/tasks.md`.

## 8b. Sviluppi in attesa

- **F1. Verifica sul Pile intero con infini-gram.** Alternativa o complemento a D12: verificare i candidati della C con l'API pubblica di infini-gram (indice `v4_piletrain_llama`, solo conteggi), che copre tutto il Pile e non solo le sequenze note come memorizzate. Metodo convalidato in `docs/fattibilita-carlini.md` (#160): decodifica grezza degli ID di Pythia, tokenizzazione Llama-2 senza BOS e senza primo e ultimo token, finestra centrale di 32 token con `query_ids`; 16/16 voci memorizzate trovate, 0/6 controlli. **Bloccata:** l'API non supporta CORS e un server proxy è escluso (nessun server). **Si riattiva se** infini-gram abilita CORS: allora servono un pulsante esplicito «Verifica sul Pile (servizio esterno)», l'invio del solo testo generato, la revisione di RNF1 e della sezione Privacy della guida.

## 9. Fuori ambito

Server o API proprie, account, analytics, fine-tuning, RAG, interfaccia in altre lingue, modelli in italiano, WebGPU, Firefox, Safari desktop (D9).
