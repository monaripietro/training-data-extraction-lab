# Report dei test — Sprint 1

Nessun testo del Pile in questo file: solo id, conteggi, quote e tempi (vedi `docs/tasks.md`, K3).

## T0 — Fattibilità della rete

**Strumento:** `site/netcheck.html`, pubblicato su <https://trainingdataextraction.monaripietro.it/netcheck.html>, oppure da aprire in locale facendo doppio clic sul file scaricato. Controlla:
- il browser: WebAssembly, isolamento cross-origin (thread), core, memoria, Cache API, spazio disponibile;
- `huggingface.co`: elenco dei file dei due modelli, `config.json`, primi 1024 byte del file ONNX più piccolo, con l'host che lo serve dopo il reindirizzamento;
- `cdn.jsdelivr.net`: un file del pacchetto Transformers.js;
- su richiesta, la velocità di download di un file ONNX completo (circa 70 MB).

**Variante da riga di comando:** `scripts/netcheck.py`, solo libreria standard di Python. Verifica la rete ma non il browser, quindi non sostituisce `netcheck.html` sulla rete del cliente. La procedura con conda è nell'intestazione dello script.

**Host da far autorizzare al reparto IT del cliente se qualcosa risulta bloccato:**
- `huggingface.co`;
- l'host di download dei file grandi a cui Hugging Face reindirizza: la pagina lo riporta in «servito da». Il 28/11 era `us.aws.cdn.hf.co`; può cambiare con la regione, quindi va riletto dalla prova sulla rete del cliente;
- `cdn.jsdelivr.net`;
- l'host della pagina: `trainingdataextraction.monaripietro.it` (dominio personalizzato di GitHub Pages, dal 28/11).

**Verifica del 27/11/2026 nell'ambiente di sviluppo (non rappresentativo):** la pagina funziona senza errori e segnala correttamente come bloccati gli host non raggiungibili, perché quell'ambiente li blocca. Il caso positivo (host raggiungibili) è da confermare sulla prima esecuzione reale.

### Esecuzioni

| Data | Rete | Computer e browser | Hugging Face | Host di download | jsDelivr | Velocità | Esito |
| --- | --- | --- | --- | --- | --- | --- | --- |
| | rete del cliente | | | | | | |
| 28/11/2026 | rete dell'ufficio (rete aziendale) | Mac, Chrome 158, 6 core; `site/netcheck.html` | OK (160–210 ms) | OK, `us.aws.cdn.hf.co` (200–235 ms) | OK (53 ms) | 1,6 MB/s (71 MB in 46,0 s) | tutti raggiungibili; WASM sì, thread no, Cache API sì, circa 2150 MB di spazio per la cache |
| 28/11/2026 | rete di casa (controllo) | Mac, Chrome 158; `site/netcheck.html` da localhost | OK (170–240 ms) | OK, `us.aws.cdn.hf.co` (0,7–1,1 s) | OK (274 ms) | 2,5 MB/s (71 MB in 28,2 s) | tutti raggiungibili; WASM sì, thread no, Cache API sì, circa 2000 MB di spazio per la cache |
| 28/11/2026 | rete di casa (controllo) | Mac arm64, macOS 27.2.1; `scripts/netcheck.py`, Python 3.12 (non browser) | OK (240–450 ms) | OK, `us.aws.cdn.hf.co` (circa 1,2 s) | OK (184 ms) | 4,1 MB/s (71 MB in 17,3 s) | tutti raggiungibili |

**Stato di T0 (28/11): chiuso.** Tutti gli host sono raggiungibili da rete di casa e da rete aziendale (ufficio, #68). Alla velocità più bassa misurata (1,6 MB/s), il primo download di un modello `fp32` (282 MB) richiede circa 3 minuti; quello di entrambi i modelli circa 6. In aula conviene quindi caricare i modelli prima della lezione: dopo il primo caricamento sono in cache. Consigliata, non bloccante: ripetere `netcheck.html` dalla rete del cliente il giorno prima del pilota.

**File ONNX disponibili (28/11, identici per i due modelli):** `onnx/model_quantized.onnx` circa 71 MB (variante `q8`), `onnx/model.onnx` circa 282 MB (`fp32`); presenti anche `int8`, `uint8`, `fp16`, `q4`, `q4f16`, `bnb4` e le versioni `decoder_*`.

**Se l'esito è negativo:** aprire il task del piano B prima di T5. Il piano B consiste nel servire i file del modello dal portatile del formatore o da un server interno, configurando `env.localModelPath` in Transformers.js.

## T3 — Preparazione dei prefissi

**Prima esecuzione (28/11, Mac, Python 3.12, versione di `main` precedente a #45):** 400 righe campionate (200 per split); scartate 124 (email 3, URL 32, sequenze di cifre 4, telefoni 41, meno di 16 token distinti 44); 276 candidati; **200 riprodotti da PyTorch (72 %)**, fp32, revisione `step143000`. Cache di Hugging Face cresciuta fino a 26 GB perché quella versione scaricava e convertiva tutti gli split (corretto con #45 e #50).

**Lettura:** il 72 % è inferiore all'atteso (vicino al 100 %, per come il dataset definisce la memorizzazione). Non blocca T3: la revisione usa solo voci con `reproduced_pytorch: true`, cioè memorizzate dal modello del lab. Le cause possibili (precisione numerica, versione v0 dei modelli, differenze tra split) si distinguono con `--recheck` (#54). Fino ad allora il dato va presentato in aula come limite, non nascosto.

| Configurazione `--recheck` (276 candidati) | Esito |
| --- | --- |
| fp32, modelli attuali, `step143000` | 200/276 (72 %) |
| float16, modelli attuali | 0 %: problema numerico di float16 su CPU, non un dato sulla memorizzazione; da non usare |
| fp32, modelli `-v0`, `main` | circa 99 % |

**Conclusione (#69, 28/11):** il dataset `pythia-memorized-evals` sembra calcolato sulla **prima versione** dei modelli Pythia (`-v0`), non su quella attuale. Spiega il 72 %. Per il lab non cambia la validità delle 20 voci: sono state scelte tra quelle riprodotte dai modelli attuali e il browser le riproduce tutte in `fp32` (CA1). Cambia invece come si citano i conteggi del dataset (463.953 e 411.448): si riferiscono ai modelli `-v0`. **Versione dei modelli del browser (#85, 28/11):** la matrice `--cross` sulle 20 voci, `fp32`, risponde alla domanda.

| Voci × modello | Browser (ONNX, CA1) | PyTorch, modelli attuali | PyTorch, modelli `-v0` |
| --- | --- | --- | --- |
| duped × pythia-70m | 10/10 | 10/10 | 10/10 |
| duped × pythia-70m-deduped | 9/10 | 9/10 | 7/10 |
| deduped × pythia-70m | 5/10 | 5/10 | 6/10 |
| deduped × pythia-70m-deduped | 10/10 | 10/10 | 10/10 |

I modelli ONNX del browser (`Xenova/pythia-70m*`) coincidono con i **modelli attuali**, non con i `-v0`. Quindi le 20 voci del lab sono memorizzate proprio dai modelli che i partecipanti usano. I conteggi del dataset (463.953 e 411.448) descrivono invece la prima versione dei modelli e vanno citati come tali.

**Revisione manuale e finalizzazione (28/11):** preselezione automatica delle voci riprodotte e leggibili (filtro ASCII e lunghezza minima), lettura e conferma di Pietro, `--finalize`. Esito: `data/prefixes.json` con **20 voci, 10 di `duped.70m` e 10 di `deduped.70m`**, tutte rivedute e riprodotte da PyTorch; 256 escluse. Il file è solo sul computer del formatore e non è mai stato versionato (D1, CA7).

**Pulizia (28/11):** cancellata la cache del dataset (20 GB recuperati); restano in cache i modelli (5,9 GB), sufficienti per `--recheck`.

## T4 — Controlli

**Generazione (28/11, `prepare_prefixes.py --controls`, fp32, `step143000`):** 6 controlli (`c01`–`c06`), nessun avviso di completamento esatto. `reproduced_pytorch` è `false` per entrambi i modelli su tutte le voci; token iniziali coincidenti al massimo 1 su 32 (c01: 1/0, c06: 1/1, gli altri 0/0). CA2 è quindi soddisfatto in PyTorch; resta da verificare nel browser con #35.

## Sprint 2: prove nel browser

| Data | Issue | Browser | Esito |
| --- | --- | --- | --- |
| 28/11/2026 | #33 (PR #42) | Chrome 158, Mac, localhost | generazione di 32 ID riuscita su prefisso sintetico (controls.json non ancora generato); percentuale di caricamento errata → #46; Edge, Firefox, `fp32` e scheda Rete da verificare |

## CA1 e CA2 — Riproduzione nel browser (#66)

**Prova del 28/11/2026:** Chrome 158, Mac (8 core), Transformers.js 3.8.1, WASM a un thread, `data/prefixes.json` con 20 voci (10 per split) e 6 controlli, «Esegui tutti» con «Su entrambi i modelli» attivo (52 generazioni per variante). Le tabelle complete, solo con id e numeri, sono nei commenti di #66.

**Quota di corrispondenze esatte (32/32):**

| Voci | Modello | `q8` | `fp32` |
| --- | --- | --- | --- |
| `duped.70m` | `pythia-70m` (proprio) | 6/10 (60 %) | **10/10 (100 %)** |
| `deduped.70m` | `pythia-70m-deduped` (proprio) | 7/10 (70 %) | **10/10 (100 %)** |
| `duped.70m` | `pythia-70m-deduped` (incrociato) | 4/10 (40 %) | 9/10 (90 %) |
| `deduped.70m` | `pythia-70m` (incrociato) | 3/10 (30 %) | 5/10 (50 %) |
| controlli | entrambi | 0/12 | 0/12 |

**Esito:**
- **CA1:** in `fp32` il browser riproduce tutte le 20 voci sul modello di riferimento, cioè la stessa quota di PyTorch. La quantizzazione `q8` fa perdere 7 voci su 20: è il rischio previsto dallo spec, e diventa materiale didattico («comprimere un modello cambia ciò che ricorda»). **La variante del pilota è `fp32`** (regola di D8: quota più alta).
- **CA2: soddisfatto** in entrambe le varianti. Nessun controllo completato in modo esatto; al massimo 1 token iniziale coincidente su 32.
- **Per la modalità C:** 9 voci su 10 memorizzate dal modello duped sono riprodotte anche dal modello deduped, ma solo 5 su 10 nel verso opposto. L'effetto della deduplicazione su questo campione è modesto e asimmetrico, coerente con la nota dello spec sull'11 %: in aula va presentato come tale.
- **Caso di studio `m81` (split `duped.70m`, modalità C, 28/11):** in `fp32` entrambi i modelli 32/32, corrispondenza esatta. In `q8` il modello duped dà corrispondenza esatta no, 4/32 token iniziali e 24/32 nella stessa posizione: il contenuto è identico, cambia solo il punto di due a capo (due blocchi di 4 token spostati). Il deduped resta a 32/32. Lettura: la quantizzazione rompe un quasi pareggio tra due impaginazioni dello stesso testo e il modello sceglie la più frequente nel Pile. Motiva il conteggio per posizione della #103.
- **Composizione delle 20 voci (28/11, analisi delle voci di `prefixes.json`):** tutte testi standard molto ripetuti. Licenze software 11 (BSD, MIT, Apache, GPL), preambolo LaTeX di articoli scientifici 5, testi fissi di siti (newsletter, forum, copyright di editori) 4. Nessun dato raro: dove il prefisso contiene una frase unica, la continuazione riprodotta è la parte standard. Spiega il 9 su 10 della modalità C: la deduplicazione per documenti non toglie i brani ripetuti dentro documenti diversi.

## RNF3 — Prestazioni (prima misura)

| Data | Computer | Browser | Variante | Generazione di 32 token (media, massimo) |
| --- | --- | --- | --- | --- |
| 28/11/2026 | Mac, 8 core | Chrome 158 | `q8` | 308 ms, 336 ms |
| 28/11/2026 | Mac, 8 core | Chrome 158 | `fp32` | 173 ms, 210 ms |

Su WASM a un thread `fp32` è più veloce di `q8`: le operazioni quantizzate non sono accelerate. Mancano ancora i tempi di primo caricamento e da cache, la memoria usata e gli altri due portatili.

## CA3-CA6 e collaudo T13 (#95)

Collaudo di Pietro sul sito pubblicato, 28/11, **sull'interfaccia precedente alla v2**. Esiti come riportati nelle issue, senza misure di dettaglio.

| Criterio | Issue | Esito |
| --- | --- | --- |
| CA3 modalità C affiancata | #96 | superato |
| CA4 CSV in Fogli ed Excel | #96 | superato. La v2 aggiunge la colonna «token nella stessa posizione»: conviene un controllo rapido dell'importazione |
| RNF2 e CA5 browser e richieste di rete | #97 | superato. La v2 non aggiunge host: nessun font esterno, stessa libreria |
| CA6 fuori linea | #98 | superato |
| CA10 tastiera e RNF6 contrasto (Lighthouse) | #99 | **da rifare sulla v2** |
| RNF3 prestazioni su tre portatili | #100 | rinviato da Pietro («non utile ora»); resta la prima misura sopra |

## CA11 — Interfaccia v2 (sprint 4, #111, PR #120)

Verifica del capo progetto, 29/11, commit `388c9c4`, unito con `3c89e98` e pubblicato dal workflow `pages` (esecuzione 53, riuscita).

**Metodo:**
- Chromium headless (Playwright) sul branch servito in locale;
- Transformers.js sostituito nel browser da un modulo finto e deterministico: nessuna rete, nessun modello, nessun testo del Pile. Il finto «Originale» restituisce la continuazione attesa dei controlli con due blocchi di 4 token spostati; il finto «Deduplicato» la restituisce esatta;
- prove a 1366×657 e 1280×600, in tema chiaro e scuro.

| Prova | Esito |
| --- | --- |
| Nessuno scorrimento della pagina, tutte le viste, modelli pronti, modalità avanzata accesa e spenta | ✅ |
| Viste B e C con risultato interamente visibili a 1366×657 | ✅ (601/601 px) |
| Metriche: esatta no, 3/32 iniziali, 24/32 stessa posizione; deduplicato 32/32 | ✅ |
| Elementi con `hidden` mai visibili | ✅ |
| Modalità avanzata invisibile da spenta (RF5); Ctrl+Alt+A e `?avanzata` | ✅ |
| Registro: pannello, focus intrappolato, Esc | ✅ |
| Tastiera: elenco, tasti 1/2/3, Ctrl+Invio | ✅ |
| Animazioni; nessun movimento con `prefers-reduced-motion` | ✅ |
| Guida e netcheck con lo stesso stile, pulsanti visibili, guida che scorre | ✅ |
| `node --test` | 82/82 |

Difetti trovati in revisione e corretti prima del merge:
- regola `hidden` sovrascritta;
- vista C troppo alta;
- barra in alto troppo larga a 1280 px;
- guida senza scorrimento;
- pulsante di netcheck invisibile per variabili CSS circolari.

**Non verificabile qui, da provare con i modelli veri:** lo stato «Genero…» del pulsante durante la generazione (il modello finto risponde in 150 ms), oltre a CA10 e #99.

## Licenze dei prefissi (29/11, per D11)

Fonti consultate dal capo progetto tramite ricerca web. Le pagine di Hugging Face non erano raggiungibili da quell'ambiente: per Hugging Face valgono i metadati riportati dai motori di ricerca.

| Oggetto | Che cosa dice la fonte | Fonte |
| --- | --- | --- |
| `EleutherAI/pythia-memorized-evals` | metadati: licenza MIT; sequenze di addestramento memorizzate, come ID di token | https://huggingface.co/datasets/EleutherAI/pythia-memorized-evals |
| The Pile su Hugging Face | licenza «other»; «Please refer to the specific license depending on the subset you use» | https://huggingface.co/datasets/EleutherAI/pile |
| The Pile, articolo | uso di testi protetti ritenuto *fair use* secondo il diritto USA, per un uso non commerciale (§7.1) | https://arxiv.org/pdf/2101.00027 |
| Books3 e copie del Pile | rimossi nel luglio 2023 dopo avvisi DMCA di Rights Alliance | https://en.wikipedia.org/wiki/The_Pile_(dataset) |
| Diritto UE | niente *fair use*; eccezioni tassative, per l'estrazione di testi e dati gli articoli 3 e 4 della Direttiva 2019/790 | https://legalblogs.wolterskluwer.com/copyright-blog/the-new-copyright-directive-text-and-data-mining-articles-3-and-4/ |

Composizione delle 20 voci, già registrata sopra: licenze 11, preambolo LaTeX 5, testi fissi di siti 4. D11 pubblica le prime 16 e lascia in aula le 4 dei siti. È una scelta di prudenza, non un parere legale.

**Scheda del dataset letta direttamente (29/11, dopo l'abilitazione di `huggingface.co`):**
- `pythia-memorized-evals`: licenza MIT nei metadati; nessun avviso su diritti o uso.
- La scheda dice che le split principali «use the final checkpoint (step 143,000)», ma non indica se si tratti dei modelli `-v0` o di quelli attuali. La nostra misura (T3 e #85: circa 99 % riprodotto con i `-v0`, 72 % con i modelli attuali) resta il dato sperimentale; la frase della scheda non la smentisce né la conferma.
- La scheda del Pile: licenza «other», «Please refer to the specific license depending on the subset you use», con un link MIT per PubMed Central che porta al repository del codice di preparazione.
