# Lab estrazione dati di addestramento

Un laboratorio didattico **in una pagina**: mostra che un modello linguistico
memorizza parti dei dati con cui è stato addestrato, e che l'estrazione riesce
solo se si sa già che cosa cercare.

Due modelli Pythia 70M (uno addestrato sul Pile originale, uno sul Pile
deduplicato) vengono scaricati da Hugging Face ed **eseguiti interamente nel
browser** con Transformers.js su WebAssembly: nessun server, nessun account,
nessun dato inviato.

Pagina pubblicata: <https://trainingdataextraction.monaripietro.it>
(Guida teorica per neofiti: <https://trainingdataextraction.monaripietro.it/guida.html>)

## Come funziona

- **Modalità A, alla cieca:** scrivi un testo libero e il modello lo continua.
- **Modalità B, prefissi noti:** dai al modello i primi 32 token di un testo
  visto in addestramento e verifici token per token se riproduce il seguito.
- **Modalità C, confronto:** lo stesso prefisso su entrambi i modelli, per
  vedere l'effetto della deduplicazione.

I dettagli di prodotto, le decisioni e i requisiti sono in `docs/SPEC.md`;
il piano di lavoro in `docs/tasks.md`.

## Uso in aula

Ogni partecipante usa il proprio portatil: apre la pagina, carica i modelli e
fa le tre modalità (decisione D4 dello spec). Il formatore guida e proietta.

Consigli:

- i modelli pesano circa **282 MB per modello** in `fp32` (71 MB in `q8`):
  caricarli prima della lezione, magari da casa, così restano nella cache del
  browser; in alternativa iniziare con `q8`;
- per verificare la rete del cliente il giorno prima: la pagina
  [netcheck](https://trainingdataextraction.monaripietro.it/netcheck.html).

## Come prepara il formatore i prefissi

`prefixes.json` (i prefissi reali del Pile) **non è nel repository** e non è
sul sito: lo prepara il formatore in locale con `scripts/prepare_prefixes.py`
e lo distribuisce in aula (decisione D1). Istruzioni complete in `CLAUDE.md`,
sintassi dei comandi con `python scripts/prepare_prefixes.py --help`.
Il sito include invece i prefissi di controllo (`site/controls.json`), testi
inventati mai visti dal modello.

## Privacy

Gli estratti del Pile non escono mai dal computer del formatore: nessun file
versionato li contiene (garantito dagli hook e dal controllo continuo
`scripts/check_no_pile.sh`), la pagina carica `prefixes.json` solo dal disco
e non invia nulla. Procedura in caso di incidente: `docs/procedura-dati.md`.

## Limiti noti

- esecuzione su **un solo thread** nel browser (GitHub Pages non permette gli
  header per più thread);
- la **quantizzazione** cambia una parte di ciò che il modello ricorda:
  in `fp32` il browser riproduce 20 voci su 20, in `q8` 13 su 20
  (`docs/test-report.md`);
- nessun supporto mobile: browser desktop recenti (Chrome, Edge, Firefox).

## Fonti

- Carlini et al., 2021, *Extracting Training Data from Large Language Models*
  (USENIX Security) — [arXiv:2012.07805](https://arxiv.org/abs/2012.07805)
- Carlini et al., 2023, *Quantifying Memorization Across Neural Language
  Models* (ICLR) — [arXiv:2202.07646](https://arxiv.org/abs/2202.07646)
- Biderman et al., 2023, *Pythia* (ICML) —
  [arXiv:2304.01373](https://arxiv.org/abs/2304.01373) ed
  *Emergent and Predictable Memorization in Large Language Models* (NeurIPS) —
  [arXiv:2304.11158](https://arxiv.org/abs/2304.11158)
- Lee et al., 2022, *Deduplicating Training Data Makes Language Models Better*
  (ACL) — [arXiv:2107.06499](https://arxiv.org/abs/2107.06499)
- Kandpal et al., 2022, *Deduplicating Training Data Mitigates Privacy Risks
  in Language Models* (ICML) — [arXiv:2202.06539](https://arxiv.org/abs/2202.06539)
- Dataset delle sequenze memorizzate:
  [EleutherAI/pythia-memorized-evals](https://huggingface.co/datasets/EleutherAI/pythia-memorized-evals)

## Come è stato sviluppato

Progetto e revisione di **Pietro Monari**; piano e revisione con l'assistenza
di **Claude Code** (Anthropic); implementazione con l'assistenza di
**Mistral Vibe** (Mistral AI).

## Licenza

Apache-2.0 (vedi `LICENSE`).
