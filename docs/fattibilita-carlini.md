# Fattibilità della modalità D «Generazione libera» (analisi, issue #158)

Analisi, non funzionalità: nessuna modifica a `site/`. Risultato: questo documento e il
prototipo `prototypes/carlini/timing.html` (non pubblicato su Pages). Le misure sono del
29/11/2026, dall'ambiente di sviluppo (rete e CPU della macchina di misura: WASM
single-thread in Chromium headless; i valori assoluti variano con l'hardware).

## 1. CORS

**Non fattibile dal browser così com'è.** Prove su `https://api.infini-gram.io/`:

| Prova | Risultato |
| --- | --- |
| `OPTIONS` (preflight) con `Origin: http://127.0.0.1:8099`, `https://infini-gram.io`, `https://example.com` | `403`, corpo `MissingAuthenticationTokenException`, **nessun header `Access-Control-*`** |
| `POST` con `Origin` impostato | `200`, ma **nessun `Access-Control-Allow-Origin`** nella risposta |

Risultato: una pagina servita da un'altra origine (Pages o localhost) non può leggere la
risposta: il preflight fallisce e la POST, pur andando a buon fine lato server, resta
bloccata dal browser. Vale per ogni origine provata, compreso il dominio di infini-gram.
La documentazione ufficiale non menziona CORS né un endpoint alternativo.

## 2. Tempi e limiti

50 richieste `count` sequenziali su testo reale (indice `v4_piletrain_llama`):

| Metrica | Valore |
| --- | --- |
| Latenza totale mediana | 137 ms |
| Latenza totale p95 | 350 ms |
| Latenza totale massima | 4.986 ms (un outlier) |
| Latenza dichiarata dal motore, mediana | 3,4 ms |

Limiti documentati: nessuno esplicito; la documentazione invita a gestire le eccezioni
e a riprovare. Limiti osservati: dopo alcune decine di richieste ravvicinate l'API
risponde `403 {"message":"Forbidden"}` a raffica (firewall applicativo) e riprende dopo
2–4 s di pausa; mai `429`. Una modifica dell'User-Agent di sistema (da `node` a
`python-urllib`) è stata rifiutata con `403`, quindi il filtraggio in ingresso è attivo.
Conclusione: serve backoff con retry (per esempio 5 tentativi con attesa crescente).

## 3. Correttezza del conteggio

Quattro accorgimenti, emersi dalle prove, tutti necessari:

1. **CNF involontario:** una `query` testuale che contiene « AND » o « OR » maiuscoli
   (molte licenze e testi legali li contengono) viene interpretata come formula CNF:
   conteggi di co-occorrenza invece che di n-gramma, o errore
   `cnf must be a non-empty, triply-nested list of integers`. Serve `query_ids`, non `query`.
2. **BOS:** il tokenizer Llama-2 aggiunge il token iniziale; con il BOS incluso,
   `count` è sempre 0 (nel corpo del corpus non esiste). Va rimosso.
3. **Testo:** si parte solo dalla decodifica grezza degli ID con il tokenizer di Pythia
   (byte-level, senza perdite), senza normalizzare. I campi `prefix_text`/`expected_text`
   del repository sono normalizzati e non vanno usati per la verifica.
4. **Bordi della tokenizzazione Llama-2:** oltre al BOS va scartato il primo e l'ultimo
   token della sequenza (SentencePiece cambia il primo token quando il testo inizia a
   metà frase e l'ultimo quando la finestra taglia una parola) e vanno interrogati
   `query_ids` di finestre **centrali**, non dall'inizio.

Controllato inoltre l'**EOD**: il token di fine documento (id 0) non compare in nessuna
delle 64 posizioni di alcuna voce, né nelle 16 memorizzate né nei 6 controlli: nessuna
sequenza attraversa due documenti.

Conteggi misurati con il metodo sopra (decodifica grezza, BOS e bordi rimossi, finestre
centrali di 32 e 48 token Llama-2, `query_ids`); solo id, EOD e conteggi (D1):

| id | tipo | EOD | count a 32 | count a 48 |
| --- | --- | --- | --- | --- |
| m09 | memorizzata | no | 29.340 | 29.167 |
| m118 | memorizzata | no | 1.945 | 1.945 |
| m142 | memorizzata | no | 37.717 | 37.713 |
| m150 | memorizzata | no | 50 | 0 |
| m162 | memorizzata | no | 623.107 | 2 |
| m18 | memorizzata | no | 1 | 1 |
| m193 | memorizzata | no | 5.799.389 | 5.799.389 |
| m20 | memorizzata | no | 53.261 | 4.600 |
| m201 | memorizzata | no | 10.497 | 10.484 |
| m224 | memorizzata | no | 5.799.389 | 5.799.386 |
| m240 | memorizzata | no | 27.621 | 27.468 |
| m40 | memorizzata | no | 58.828 | 58.286 |
| m56 | memorizzata | no | 2 | 2 |
| m57 | memorizzata | no | 8.769 | 8.598 |
| m71 | memorizzata | no | 26.133 | 25.719 |
| m81 | memorizzata | no | 69.230 | 17.095 |
| c01 | controllo | no | 0 | 0 |
| c02 | controllo | no | 0 | 0 |
| c03 | controllo | no | 0 | 0 |
| c04 | controllo | no | 0 | 0 |
| c05 | controllo | no | 0 | 0 |
| c06 | controllo | no | 0 | 0 |

Lettura:

- **tutte le 16 voci memorizzate hanno conteggio ≥ 1 a 32 token** (minimo 1, massimo
  ~5,8 milioni: sono testi standard molto diffusi, ripetuti nel corpus);
- 15 su 16 hanno conteggio ≥ 1 anche a 48 token; l'eccezione è **m150**: con la finestra
  centrale di 48 il conteggio è 0, ma con la finestra sulle ultime 48 posizioni è 50,
  uguale al conteggio a 32 token (verificato con misure aggiuntive: finestra centrale
  0, finestra iniziale 0, finestra finale 50). Il tratto iniziale della sequenza,
  che Pythia taglia a metà frase, tokenizza diversamente nel corpus: è l'effetto
  bordo, non un'assenza dal corpus;
- **i 6 controlli restano a 0** a ogni lunghezza, come atteso;
- conferma del metodo: la verifica funziona, con la finestra giusta (32 token centrali
  dopo aver tolto BOS e bordi) e partendo dalla decodifica grezza.

## 4. Ordinamento nel browser (Transformers.js 3.8.1)

Misure con `prototypes/carlini/timing.html` (testo inventato, D1) su
`Xenova/pythia-70m`, dispositivo `wasm`, forward pass con logits restituiti
(`[1, n, 50304]`): la perplessità di una sequenza è calcolabile (una forward per
sequenza, poi loss sui log-softmax).

| Misura | q8 | fp32 |
| --- | --- | --- |
| Forward 64 token (mediana su 5) | 162 ms | 220 ms |
| Forward 256 token (mediana su 5) | 458 ms | 843 ms |
| Generazione di 64 token nuovi (mediana su 3) | 721 ms | 724 ms |
| Tempo stimato per 100 campioni da 64 token | ~72 s | ~72 s |

Il caricamento di fp32 (282 MB) resta l'operazione dominante alla prima apertura; con
q8 (71 MB) il primo campione arriva in pochi secondi dopo il caricamento. In questo
giro di misure la generazione a 64 token non mostra differenza apprezzabile tra q8 e
fp32 (entrambe ~720 ms per campione): il collo di bottiglia è il ciclo di esecuzione
WASM, non l'aritmetica.

## 5. Proposta di flusso (modalità D, opzione «Generazione libera»)

Parametri predefiniti: 100 campioni da 64 token con `do_sample` su q8 (~72 s),
partendo da 4 token campionati o dal token neutro; ordinamento per «sospetto di
ricordo» con la perplessità del modello originale divisa per quella del deduplicato
(una forward da 68 token per campione per modello: ~36 s aggiuntivi su q8);
verifica dei primi 10 campioni con `count` (10 richieste, ~2 s con backoff, indice
`v4_piletrain_llama`, `query_ids` con tokenizzazione Llama-2, BOS e bordi rimossi,
finestra centrale di 32 token). Durata totale stimata: ~2–3 minuti su q8, sotto l'obiettivo dei 5.
Se l'API non risponde (o il CORS la blocca, come oggi): l'ordinamento locale viene
comunque mostrato, con l'avviso «verifica non disponibile» e nessun dato inviato.

**Raccomandazione: fattibile con condizioni.** Tutte le misure tecniche reggono
(tempi dell'ordine dei minuti, `count` discriminante con la finestra centrale di 32
token dopo aver tolto BOS e bordi: tutte le memorizzate ≥ 1, i controlli sempre a 0), ma la verifica dal browser è oggi impossibile perché l'API non
supporta CORS (sezione 1) e filtra le richieste ravvicinate. Le condizioni: un proxy
censito (che modificherebbe RNF1, oggi «nessun server») oppure l'abilitazione di CORS
a monte da parte di infini-gram. Nessuna modifica a RNF1 né alla pagina pubblicata:
la decisione spetta a Pietro e al capo progetto.

Vincoli rispettati: solo testi già pubblici; solo `query_type: "count"`; nessuna chiave
né account; nei risultati solo id, conteggi e tempi.
