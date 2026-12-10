# Prove end-to-end della modalità C (T3\u2013T12 dell'issue #167)

Queste prove aprono la pagina vera in Chromium senza interfaccia, servendo il
sito con un server http locale sulla sola interfaccia di loopback, e
sostituiscono Transformers.js con il modulo finto `fake-transformers.mjs`
(servito tramite una route di Playwright sull'indirizzo di
`cdn.jsdelivr.net`). Il file delle impronte è quello vero del repository.
Nessun modello o dataset viene scaricato.

## Come si lanciano

In una directory a parte (fuori dal repository, per non versionare
`node_modules`):

```
npm i playwright@1.65.1
npx playwright install chromium
```

Poi, dalla radice del repository:

```
node tests/e2e/modalita-c.mjs
```

Lo script stampa una riga `ok` per ciascuno dei test T3\u2013T12, con la misura
rilevata, ed esce con codice diverso da zero al primo fallimento. La durata
con i modelli veri (T13) non si misura qui: serve la sessione locale con i
modelli scaricati da Hugging Face.

Tutti gli script chiudono server e browser anche quando un controllo fallisce
e escono con codice 1 (`harness.mjs`, issue #218): una prova rossa non lascia
il processo appeso.

## Altri script di layout

Si lanciano allo stesso modo (dalla radice del repository, con Playwright
installato in una directory a parte):

- `node tests/e2e/layout-179.mjs` — barra in alto, vista C, CA11 e CA12;
- `node tests/e2e/layout-201.mjs` — box avviso della modalità B (issue #201):
  niente tracimazione orizzontale, niente sovrapposizioni, «Leggi tutto» dentro
  il box, a 1440×900, 1366×768, 1280×720, 1100×700 e 390×844;
- `node tests/e2e/layout-202.mjs` — «Leggi tutto» da 1200px e modale a schermo
  intero sul telefono (issue #202);
- `node tests/e2e/layout-212.mjs` — i quattro box dei passi della modalità C
  hanno la stessa geometria e lo stesso testo al passo 1 e al passo 4
  (issue #212), a 1366×768 e 390×844;
- `node tests/e2e/layout-210.mjs` — la striscia dei 100 testi sta su una riga,
  larga quanto la vista in tutti e quattro i passi, scorre in orizzontale e si
  trascina con il puntatore; un clic vero su un quadratino apre il dettaglio, e a
  risultato pronto si vedono senza scorrere la frase e il grafico (issue #210),
  a 1366×768, 1470×830 e 390×844.
- `node tests/e2e/layout-211.mjs` — nel passo 2 della modalità C ogni
  quadratino ha due barre proporzionali alla perplessità dei due modelli,
  blu a sinistra e arancione a destra, con il ✓ del passo 3 invariato
  (issue #211), a 1366×768;
- `node tests/e2e/layout-228.mjs` — grafico, striscia e dettaglio della modalità
  C usano una sola scala, il logaritmo della NLL (issue #228): i 95 testi
  normali non stanno schiacciati in un angolo, la soglia dei 10 è disegnata e i
  punti cerchiati stanno sotto la retta, le barre del dettaglio sono larghe
  quanto quelle del quadratino è alto e hanno gli stessi colori in tema chiaro e
  scuro, e a 390×844 il riquadro entra nello schermo dopo il clic;
- `node tests/e2e/registro-d14.mjs` — D14 (issue #230): a modalità avanzata
  spenta non c'è il pulsante Registro (nemmeno nel pannello del telefono) e
  chiudere la pagina non chiede conferma; accesa dal piè di pagina di Inizio
  tornano pulsante, righe raccolte prima e avviso alla chiusura; nella C, a
  390×844 e 1280×800, «Copia il risultato per la classe» mette negli appunti
  una riga TSV di sei campi con i numeri della frase a schermo, e senza appunti
  la riga compare in un campo di sola lettura già selezionato.

Gli screenshot finiscono in `tests/e2e/screenshots/<issue>/`.
