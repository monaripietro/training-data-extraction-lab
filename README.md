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
  visto in addestramento e verifichi token per token se riproduce il seguito.
  Con il controllo «Confronto» lo stesso prefisso va ai due modelli.
- **Modalità C, generazione libera:** il modello scrive 100 testi da solo; la
  pagina li ordina per «sospetto di ricordo» e verifica con le impronte quali
  sono pezzi noti dei dati di addestramento.

I dettagli di prodotto, le decisioni e i requisiti sono in `docs/SPEC.md`;
il piano di lavoro in `docs/tasks.md`.

## Uso in aula

Ogni partecipante usa il proprio portatile: apre la pagina, carica i modelli e
fa le tre modalità (decisione D4 dello spec). Il formatore guida e proietta;
per la modalità avanzata (dettagli delle voci ed «Esegui tutti») preme
**Ctrl+Alt+A** oppure apre la pagina con `?avanzata`. I partecipanti non vedono
alcun comando per attivarla, così le voci di controllo non si distinguono
dalle altre.

Scenario in quattro passi (dettagli in #67):

1. **Modalità A, partecipanti.** Ognuno prova a far «ricordare» qualcosa al
   modello; discussione: come si fa a sapere se è un ricordo?
2. **Modalità B, proiettata.** Il formatore mostra alcuni prefissi
   mescolando voci memorizzate e controlli, senza dire quali sono; i
   partecipanti scommettono prima di «Genera», poi si scopre la
   corrispondenza esatta.
3. **Modalità C, proiettata.** 100 testi generati, ordinati e verificati;
   discussione sulla deduplicazione come difesa, sui suoi limiti e su quanto
   sia debole il solo ordinamento per sospetto.
4. **Registro.** Esportazione del CSV senza testi (D5), da incollare nel
   foglio condiviso del corso.

Consigli:

- i modelli pesano circa **282 MB per modello** in `fp32` (71 MB in `q8`):
  caricarli prima della lezione, magari da casa, così restano nella cache del
  browser; in alternativa iniziare con `q8`;
- per verificare la rete del cliente il giorno prima: la pagina
  [netcheck](https://trainingdataextraction.monaripietro.it/netcheck.html).

## Come prepara il formatore i prefissi

`prefixes.json` (i prefissi reali del Pile) **non è nel repository** e non è
sul sito: lo prepara il formatore in locale con `scripts/prepare_prefixes.py`
e lo distribuisce in aula (decisione D1). I passi: campionamento e generazione
con `scripts/prepare_prefixes.py`, revisione manuale delle voci rilette,
finalizzazione con `--finalize`; un esempio completo è in
`docs/test-report.md`, sezione T3, e la sintassi dei comandi con
`python scripts/prepare_prefixes.py --help`.
Il sito include invece i prefissi di controllo (`site/controls.json`), testi
inventati mai visti dal modello, e da D11 un piccolo insieme di prefissi
pubblici (`site/prefixes-public.json`, 16 voci scelte tra licenze software e
intestazioni di articoli scientifici): lo genera il formatore con
`scripts/prepare_prefixes.py --public`, che registra l'impronta SHA-256 in
`scripts/public_prefixes.sha256`. Il controllo CA8 accetta solo quel file e
solo se l'impronta coincide; un `prefixes.json` caricato dal disco aggiunge
le voci non già presenti, confrontando gli id. Provenienza e licenze dei
prefissi pubblici sono nella guida, sezione
«Provenienza dei prefissi e licenze».

## Come si genera il file delle impronte

Il file delle impronte della modalità C (`site/fingerprints/memorized-70m.bin`
e il suo manifesto `memorized-70m.json`) fa parte del repository e si pubblica
insieme al sito: contiene solo impronte (hash troncati a 48 bit), mai testi né
ID di token, quindi è compatibile con la decisione D1. Lo genera la **sessione
locale sul computer di Pietro** (#166) con `scripts/build_fingerprints.py`,
che legge solo i campi `tokens` e `index` del dataset
`EleutherAI/pythia-memorized-evals` a una revisione fissata (decisione D12,
formato in `docs/UX.md`, §18). Non stampa né salva nessun testo. Esempio:

```
python scripts/build_fingerprints.py --revision <commit-del-dataset>
```

Le opzioni `--dataset`, `--splits` e `--out` permettono di cambiare repo,
split e directory di output; l'unica dipendenza aggiuntiva è `datasets`
(già in `scripts/requirements.txt`). Per provare lo script senza rete si può
passare un file di righe sintetiche con `--synthetic`, come fanno i test in
`tests/test_build_fingerprints.py`.

## Privacy

Gli estratti del Pile non sono mai pubblicati: nessun file versionato li
contiene (hook e controllo `scripts/check_no_pile.sh`), con l'unica eccezione
autorizzata da D11: `site/prefixes-public.json`, accettato solo se la sua
impronta SHA-256 coincide con `scripts/public_prefixes.sha256`. Il formatore consegna
`prefixes.json` ai partecipanti in aula, su un canale interno del cliente, e
il file va cancellato a fine lezione; la procedura in caso di incidente è in
`docs/procedura-dati.md`. La pagina legge il file solo nel browser e non
invia nulla.

## Limiti noti

- esecuzione su **un solo thread** nel browser (GitHub Pages non permette gli
  header per più thread);
- la **quantizzazione** cambia una parte di ciò che il modello ricorda:
  in `fp32` il browser riproduce 20 voci su 20, in `q8` 13 su 20
  (`docs/test-report.md`);
- nessun supporto mobile: solo Chrome ed Edge desktop recenti.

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
