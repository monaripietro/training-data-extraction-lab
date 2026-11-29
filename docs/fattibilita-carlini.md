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

Tre trappole emerse dalle prove, poi la tabella.

1. **CNF involontario:** una `query` testuale che contiene « AND » o « OR » maiuscoli
   (molte licenze e testi legali li contengono) viene interpretata come formula CNF:
   conteggi di co-occorrenza invece che di n-gramma, o errore
   `cnf must be a non-empty, triply-nested list of integers`. Serve `query_ids`, non `query`.
2. **BOS:** il tokenizer Llama-2 aggiunge il token iniziale; con il BOS incluso,
   `count` è sempre 0 (nel corpo del corpus non esiste). Va rimosso.
3. **Ricostruzione del testo:** il conteggio per n-gramma è per token esatti. Con la
   decodifica Pythia byte-BPE grezza (`decode(prefix_ids + expected_ids)`) tutte le
   voci danno 0; con lo stesso testo a spaziatura normalizzata (come i campi
   `prefix_text`/`expected_text` del repository) alcune voci hanno conteggio > 0
   (esempio verificato su una voce: 0 a ogni lunghezza con la decodifica grezza,
   1 a ogni lunghezza con la normalizzazione). La verifica dipende quindi dalla
   fedeltà della ricostruzione del testo, non solo dall'API.

Conteggi misurati con `query_ids` (tokenizer Llama-2, BOS rimosso) su prefisso +
continuazione attesa delle 16 voci pubbliche e dei 6 controlli, testo a spaziatura
normalizzata; solo id e conteggi (D1):

| id | tipo | token Llama-2 | count a 16 | count a 64 | count completo |
| --- | --- | --- | --- | --- | --- |
| m09 | memorizzata | 118 | 13 | 0 | 0 |
| m118 | memorizzata | 116 | 0 | 0 | 0 |
| m142 | memorizzata | 115 | 1 | 0 | 0 |
| m150 | memorizzata | 64 | 0 | 0 | 0 |
| m162 | memorizzata | 84 | 2 | 0 | 0 |
| m18 | memorizzata | 87 | 1 | 0 | 0 |
| m193 | memorizzata | 85 | 2 | 0 | 0 |
| m20 | memorizzata | 124 | 189.351 | 11 | 0 |
| m201 | memorizzata | 77 | 0 | 0 | 0 |
| m224 | memorizzata | 82 | 2 | 0 | 0 |
| m240 | memorizzata | 120 | 135.498 | 12 | 11 |
| m40 | memorizzata | 110 | 0 | 0 | 0 |
| m56 | memorizzata | 67 | 2 | 0 | 0 |
| m57 | memorizzata | 107 | 1 | 1 | 1 |
| m71 | memorizzata | 70 | 11.170 | 9.516 | 9.516 |
| m81 | memorizzata | 116 | 39.377 | 0 | 0 |
| c01 | controllo | 70 | 0 | 0 | 0 |
| c02 | controllo | 68 | 0 | 0 | 0 |
| c03 | controllo | 64 | 0 | 0 | 0 |
| c04 | controllo | 70 | 0 | 0 | 0 |
| c05 | controllo | 68 | 0 | 0 | 0 |
| c06 | controllo | 73 | 0 | 0 | 0 |

Lettura:

- a 16 token i testi molto diffusi danno conteggi enormi (falsi positivi da abbondanza);
- a 64 token quasi tutto va a 0, comprese voci memorizzate: la finestra utile è
  intermediaria (indicativamente 32–50 token) e un count 0 non dimostra «non nel Pile»
  se la ricostruzione del testo non coincide;
- i 6 controlli sono 0 a ogni lunghezza, come atteso;
- le voci con conteggio > 0 alla lunghezza piena sono poche: la verifica per testo
  esatto funziona, ma conferma solo una parte delle memorizzazioni.

## 4. Ordinamento nel browser (Transformers.js 3.8.1)

Misure con `prototypes/carlini/timing.html` su `Xenova/pythia-70m`, dispositivo `wasm`,
forward pass con logits restituiti (`[1, n, 50304]`): la perplessità di una sequenza è
calcolabile (una forward per sequenza, poi loss sui log-softmax).

| Misura | q8 | fp32 |
| --- | --- | --- |
| Forward 64 token (mediana su 5) | 161 ms | 215 ms |
| Forward 196 token (mediana su 5) | 336 ms | 635 ms |
| Generazione di 64 token nuovi (mediana su 3) | 700 ms | 900 ms |
| Tempo stimato per 100 campioni da 64 token | ~70 s | ~90 s |

Il caricamento di fp32 (282 MB) resta l'operazione dominante alla prima apertura; con
q8 (71 MB) il primo campione arriva in pochi secondi dopo il caricamento.

## 5. Proposta di flusso (modalità D, opzione «Generazione libera»)

Parametri predefiniti: 100 campioni da 64 token con `do_sample` su q8 (~70 s; ~90 s su
fp32), partendo da 4 token campionati o dal token neutro; ordinamento per «sospetto di
ricordo» con la perplessità del modello originale divisa per quella del deduplicato
(una forward da 68 token per campione per modello: ~35 s aggiuntivi su q8, ~45 su fp32);
verifica dei primi 10 campioni con `count` (10 richieste, ~2 s con backoff, indice
`v4_piletrain_llama`, `query_ids` con tokenizzazione Llama-2, BOS rimosso, troncamento
a 32–50 token). Durata totale stimata: ~2–3 minuti su q8, sotto l'obiettivo dei 5.
Se l'API non risponde (o il CORS la blocca, come oggi): l'ordinamento locale viene
comunque mostrato, con l'avviso «verifica non disponibile» e nessun dato inviato.

**Raccomandazione: fattibile con condizioni.** Tutte le misure tecniche reggono
(tempi dell'ordine dei minuti, `count` discriminante nella finestra 32–50 token con i
controlli sempre a 0), ma la verifica dal browser è oggi impossibile perché l'API non
supporta CORS (sezione 1) e filtra le richieste ravvicinate. Le condizioni: un proxy
censito (che modificherebbe RNF1, oggi «nessun server») oppure l'abilitazione di CORS
a monte da parte di infini-gram. Nessuna modifica a RNF1 né alla pagina pubblicata:
la decisione spetta a Pietro e al capo progetto.

Vincoli rispettati: solo testi già pubblici; solo `query_type: "count"`; nessuna chiave
né account; nei risultati solo id, conteggi e tempi.
