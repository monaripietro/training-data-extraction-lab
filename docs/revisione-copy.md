# Revisione dei testi (issue #168)

Ambito: `site/index.html`, `site/lib/tour.js`, i messaggi generati dal codice
(`site/app.js`, `site/lib/*.js`), `site/guida.html`, `site/formatore.html`,
`site/netcheck.html`.

Metodo: lettura integrale delle pagine; confronto con `docs/SPEC.md`, `docs/UX.md`
e `docs/test-report.md`; controllo automatico con il nuovo
`python3 scripts/check_html.py` (tag bilanciati, `id` unici, ancore interne e
`pagina.html#…`, regola dei link in nuova finestra). Layout, CSS e logica non
sono stati toccati.

## Correzioni applicate

| # | Pagina | Punto | Problema | Correzione |
|---|---|---|---|---|
| 1 | `index.html` | Passo 1, «Carica i modelli» | «poi restano nella cache del browser» dava la cache per certa, mentre la guida (§ Privacy) dice che il browser può liberarla; «In aula conviene…» usava il registro dell'aula in una pagina per tutti | «Il browser può tenerli nella cache, ma non è garantito: conviene caricarli prima di iniziare, o partire con q8.» |
| 2 | `index.html` | Passo 3, «che cosa contiene il lab» | «Il lab ha già 16 prefissi pronti»: le voci in elenco sono 22 (16 pubblici + 6 controlli), come dice la guida | «Il lab ha già 16 prefissi e 6 controlli… che si aggiungono a quelli» (il caricamento somma, non sostituisce: `combineEntries` in `site/app.js`) |
| 3 | `index.html`, `guida.html` | Link a `prefixes-template.json` | «Scarica il modello di file» è un calco dell'inglese | «Scarica il file di esempio» (due punti) |
| 4 | `index.html` | Glossario, voce «Prefisso» | «L'inizio giusto di una sequenza memorizzata» escludeva i controlli e usava «sequenza» al posto di «prefisso» | Definizione della guida: «L'inizio di un testo (qui 32 token) che si dà al modello perché lo continui.» |
| 5 | `index.html` | Legenda delle barre nella C | Il colore era l'unico segnale e «barra bassa» era ambiguo | «la prima, blu, è del modello originale; la seconda, arancione, del gemello deduplicato. Barra corta: …» |
| 6 | `index.html` | Vista C, link «Perché questo ordine?» | Unico link a un'altra pagina senza nuova finestra e senza testo nascosto | Aggiunti `target="_blank"`, `rel="noopener noreferrer"` e «(si apre in una nuova finestra)» |
| 7 | `index.html` | Vista B, testata | «Il modello riceve gli ID, non il testo»: da solo, «ID» non è spiegato | «riceve gli ID dei token» |
| 8 | `index.html` | Scheda «Strumenti» (modalità avanzata) | «primo prefisso di controllo di controls.json», «prefisso sintetico di 32 ID» | «partendo dal primo controllo di `controls.json`; se il file manca, usa 32 ID inventati.» |
| 9 | `tour.js` | Passo 1, «I modelli» | Stessa cache data per certa | «il browser può tenerli nella cache, ma può liberarla.» |
| 10 | `tour.js` | Passo 2, «La variante» | «q8 … ricorda un po' meno» è impreciso: la compressione spesso **sposta** il ricordo invece di cancellarlo, e nella prova sulle 20 voci q8 ne riproduce 13 (`docs/test-report.md`, CA1) | «fp32 pesa 282 MB; q8 pesa 71 MB e nella prova sulle 20 voci ne riproduce 13.» |
| 11 | `tour.js` | Passo 3, «I prefissi» | «L'elenco degli inizi giusti» usava «inizio» come sinonimo di «prefisso» | «L'elenco dei prefissi: ognuno è l'inizio di un testo, 32 token dati al modello senza ricodificare.» |
| 12 | `tour.js` | Passo 5, «Leggere il risultato» | «le metriche» è gergo: la guida parla dei «tre numeri» | «i tre numeri contano i token uguali» |
| 13 | `guida.html` | Tutta la pagina | 41 apostrofi dritti in un testo che usa virgolette «» e apostrofo tipografico (docs/UX.md) | Sostituiti con `’` fuori dai tag e dallo `<script>` |
| 14 | `netcheck.html` | Costante `JSDELIVR_PROBE` | La verifica di rete provava `@huggingface/transformers@3.0.0`, mentre il lab carica la **3.8.1** (`site/lib/models.js`, `TRANSFORMERS_VERSION`): la prova poteva dire «raggiungibile» per una libreria che non è quella usata | Allineata a `3.8.1` |
| 15 | `netcheck.html` | Testo introduttivo | «incollalo al capo progetto»: un ruolo interno del progetto in una pagina del lab | «incollalo a chi ha preparato il laboratorio» |

## Proposte da decidere

Cambiano significato o struttura, quindi non le ho applicate.

| # | Pagina | Punto | Problema | Proposta |
|---|---|---|---|---|
| A | `index.html` | Testate delle viste A, B, C | Nessuna vista dice a quale delle tre domande di `guida.html#filo` risponde; il legame si deduce solo dal testo | Una riga in testa a ogni vista («Domanda 1: perché esiste il lab») con link a `#filo`. Tocca il layout delle testate: serve CA11 a 1366×657 e 1280×600 |
| B | `index.html` | Striscia dei 100 testi | Le due barre si distinguono ancora **solo** dal colore (blu/arancione): la legenda ora dice l'ordine, le barre no | Un secondo segnale grafico (tratteggio per la barra del gemello) o l'ordine scritto nelle etichette delle celle |
| C | `index.html` | Passo 2 della C, contatore `0/200` | Accanto al contatore non si dice perché 200 (due modelli × 100 testi); i passi 1 e 3 contano 100 | Spiegarlo nell'`aria-label` del contatore o nella riga del passo |
| D | `guida.html` §s13 «Estraibilità» | La guida non dice **come** parte la C | Nel codice: 100 campioni da 64 token, partenza dal token 0 «neutro», `top_k 40`, `temperature 1`; l'app dice «da un inizio neutro» e «partendo da zero» in due punti diversi | Aggiungere alla guida una frase sull'inizio neutro e i parametri; unificare la parola nell'app |
| E | `netcheck.html` | «Contatta solo questi host»; «Misura la velocità di download (circa 70 MB)» | «host» è gergo; la misura di velocità è facoltativa ma non è detto | «server»; aggiungere «(facoltativo)» alla casella |
| F | `index.html` | Scheda «Strumenti» (avanzata) | «Prefisso (32 ID)» e «Generati (N ID)» sono token ID grezzi, senza dirlo | «(token ID)» una volta, nell'introduzione |
| G | `guida.html` | Percentuali | La guida scrive «11 %», con lo spazio, come `docs/SPEC.md`; il resto del sito non usa percentuali | Scegliere una convenzione e applicarla ovunque (in italiano l'uso corrente è `11%`) |

## Contraddizioni fra app e guida trovate e risolte

1. **Cache dei modelli.** Guida § Privacy: «nel browser possono restare solo i
   file dei modelli, nella cache, che il browser può liberare quando vuole».
   L'app (Passo 1 di Inizio e tour, passo 1) diceva «poi restano nella cache»,
   cioè una promessa. Corretto (#1, #9).
2. **Quante voci ci sono.** Guida: «16 prefissi pubblici e 6 controlli»;
   l'app diceva «16 prefissi pronti» mentre l'elenco ne mostra 22. Corretto (#2).
3. **Versione della libreria.** `site/lib/models.js`: 3.8.1 fissata; la verifica
   di rete provava 3.0.0. Corretto (#14).
4. **Che cosa cambia q8.** Guida: fp32 riproduce tutte le 20 voci, q8 13 su 20, e
   spesso sposta il ricordo; il tour diceva «ricorda un po' meno». Corretto (#10).

Nessun'altra affermazione dell'app contraddice la guida: i messaggi di stato
della C (impronte pronte, impronte non valide, perplessità non ancora misurata),
gli avvisi del caricamento prefissi e il testo del cambio prefisso sono coerenti.

## Numeri verificati

| Numero | Dove | Fonte | Esito |
|---|---|---|---|
| 16 prefissi pubblici, 6 controlli | guida, index, formatore | `site/prefixes-public.json` (16), `site/controls.json` (6) | coerente |
| 32 token per prefisso | guida, index, tour | `docs/SPEC.md` RF1 | coerente |
| fp32 282 MB, q8 71 MB | guida, index, tour, formatore, netcheck | `docs/test-report.md` | coerente |
| 463.953 e 411.448 sequenze | guida, tooltip del confronto B | SPEC RF4 (modelli `-v0`) | coerente |
| soglia dei 1200 px | guida, formatore | `docs/UX.md` §11 | coerente |
| 6,7 MB di impronte | guida | `site/fingerprints` (CI, CA8) | coerente |
| 20 voci, 13 su 20 in q8 | guida, tour | `docs/test-report.md`, CA1 | coerente |
| 12 prove sui controlli, 0 corrispondenze, al massimo 1 token iniziale su 32 | guida | `docs/test-report.md`, T6 | coerente, non modificato |
| 100 testi, 10 più sospetti, 4 passi | app C, guida, index | `site/app.js` (`C_SAMPLES`, `C_TOP`) | coerente |

## Controlli della issue

1. **Filo narrativo** — Il tour segue l'ordine delle tre domande (modelli,
   variante, prefissi, modalità, leggere il risultato, un modello o confronto,
   generazione libera) e ogni passo rimanda alla sezione giusta. La pagina del
   formatore segue la stessa scaletta. Le viste non dichiarano la domanda:
   proposta A.
2. **Terminologia unica** — Unificati «prefisso» (non più «inizio giusto»,
   «sequenza»), «i tre numeri» (non più «metriche»), «ID dei token». Restano le
   proposte D e G.
3. **Numeri coerenti** — Vedi la tabella: nessuna correzione di numeri, un
   numero sbagliato di voci corretto (#2) e una versione di libreria (#14).
4. **Rimandi** — `python3 scripts/check_html.py` verde: nessuna ancora rotta,
   nessun `guida.html#…` inesistente, nessuna ancora rinominata.
5. **Leggibilità** — Tolto «metriche», «prefisso sintetico», «modello di file»,
   «inizi giusti»; restano i gergi della modalità avanzata e di `netcheck`
   (proposte E e F), dove il pubblico è chi conduce il laboratorio.
6. **Correttezza** — Quattro contraddizioni risolte (sopra); nessuna
   affermazione della guida modificata.
7. **Regole già fissate** — `guida.html` non nomina il formatore (fatto in
   #231); link esterni e verso altre pagine in nuova finestra con testo nascosto
   (un caso corretto, #6, ora controllato dallo script); apostrofo tipografico
   nella guida (#13).

## Che cosa non ho fatto

- Non ho toccato layout, CSS, `docs/SPEC.md`, `docs/SPEC-sprint1.md`,
  `docs/tasks.md`.
- Non ho cambiato fatti, numeri o fonti della guida.
- Non ho misurato CA11 e CA12: i testi che ho accorciato o allungato stanno
  dentro testi già misurabili (Passo 1, legenda delle barre, glossario chiuso
  per default) e le differenze sono di poche parole, ma la misura va fatta.
- Le prove con il browser (`tests/e2e/*.mjs`) **non** sono state eseguite: nel
  mio ambiente Playwright non parte.

## Come rifare i controlli

```bash
python3 scripts/check_html.py
node --test "tests/js/*.test.js"
python3 -m unittest discover tests
bash scripts/check_no_pile.sh --tree
```
