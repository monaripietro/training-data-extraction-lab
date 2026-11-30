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
