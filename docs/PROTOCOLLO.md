# Protocollo di lavoro

Come Pietro, il capo progetto (Claude Code nel cloud), lo sviluppatore (Mistral Vibe) e la sessione locale di Claude Code si passano il lavoro **senza messaggi in chat**. Il canale è GitHub: issue, etichette e pull request. La **dashboard** è un'issue fissata con l'etichetta `dashboard`, aggiornata da sola dal workflow `dashboard.yml` a ogni cambiamento e ogni ora.

## Etichette

| Etichetta | Significato |
| --- | --- |
| `chi:pietro` · `chi:capo-progetto` · `chi:vibe` · `chi:locale` | chi deve agire adesso (una sola per issue) |
| `stato:da-fare` | pronta per chi è indicato |
| `stato:in-corso` | qualcuno ci sta lavorando |
| `stato:in-revisione` | PR aperta, la rivede il capo progetto |
| `stato:da-verificare` | PR approvata nel codice, Pietro la prova nel browser |
| `stato:da-unire` | approvata e verificata, Pietro fa il merge |
| `stato:bloccato` | ferma; il motivo è nell'ultimo commento |
| `priorità:1` … `priorità:3` | ordine dentro lo stesso responsabile (1 = prima) |
| `domanda` | richiesta di chiarimento, sempre con `chi:capo-progetto` |
| `sprint` | issue di coordinamento di uno sprint: non compare tra le attività |
| `dev` | sviluppo: codice, script, test (dal 29/11) |
| `copy` | testi: guida, pagina per il formatore, testi dell’app; nessuna modifica a codice o layout (dal 29/11) |

## Passaggi

```
capo progetto apre l'issue ── chi:vibe, stato:da-fare
        │
Vibe la prende ───────────── stato:in-corso
Vibe apre la PR (Closes #n) ─ chi:capo-progetto, stato:in-revisione
        │
capo progetto rivede
  ├─ modifiche richieste ─── chi:vibe, stato:da-fare (commento nella PR e nell'issue)
  ├─ serve prova nel browser  chi:pietro, stato:da-verificare
  └─ approvata ───────────── chi:pietro, stato:da-unire
        │
Pietro verifica e unisce ─── l'issue si chiude da sola con «Closes #n»
  └─ la prova fallisce ───── chi:capo-progetto, stato:da-fare (commento con l'errore)
```

Domande: chi ha un dubbio apre un'issue con `domanda` e `chi:capo-progetto`. Il capo progetto risponde nell'issue e la chiude, oppure la trasforma in lavoro e riassegna le etichette.

Prove in locale: le attività che richiedono il computer di Pietro hanno `chi:locale`. Il corpo dell'issue contiene il prompt esatto da eseguire; l'esito va scritto come commento, **solo numeri e id, mai testi del Pile**, e poi l'etichetta passa a `chi:capo-progetto`.

## Regole

- Un'issue ha **una sola** etichetta `chi:` e **una sola** `stato:`. Chi cambia lo stato aggiorna anche `chi:`.
- Ogni issue porta un **test di verifica del risultato**: il criterio «Fatto quando» deve essere misurabile — comando o test automatico eseguibile, oppure prova manuale con i passi esatti. Nella PR si riporta l'esito del test (comando eseguito e output, oppure i passi della prova e il risultato). Il controllo è automatico in CI: `scripts/check_issue_tests.py` verifica che ogni issue aperta con etichetta `stato:` abbia la sezione di verifica con un comando eseguibile.
- Chi finisce un passaggio lascia un commento di una riga con cosa ha fatto e il link (PR, run della CI).
- Nessuno, tranne Pietro, fa il merge.

## PR, branch e commit (regola introdotta il 29/11)

Due volte (#104 e #128) Pietro ha unito una PR prima che arrivassero gli ultimi commit. Quei commit sono rimasti su un branch senza PR, invisibili. Per evitarlo:

1. **Una PR unita o chiusa non si tocca più.** Prima di ogni `git push`, lo sviluppatore controlla lo stato della PR del branch. Se è unita o chiusa:
   - **non** fa push su quel branch;
   - crea un **branch nuovo da `main` aggiornato** (`fix/<sprint>-<slug>`);
   - apre una **PR nuova**, che rimanda alla precedente («Segue #128»).

   Vale anche per i ritocchi minori chiesti in una revisione arrivata dopo il merge.
2. **Correzioni su una PR ancora aperta:** si fanno sullo stesso branch. Il capo progetto scrive le modifiche richieste nella PR (titolo «Revisione del capo progetto · commit `abc1234`») e ne mette un rimando nell'issue (titolo «Modifiche richieste sulla PR #n»), perché tutti i commenti risultano firmati dallo stesso account. Un'issue `stato:da-fare` con una PR aperta significa sempre «modifiche richieste»: lo sviluppatore legge tutti i commenti successivi al suo ultimo commit prima di lavorare. Unire `main` nel branch non conta come correzione. Dopo il push lo sviluppatore scrive nella PR un commento di una riga con lo sha del nuovo commit («Correzioni in `abc1234`») e rimette l'issue a `chi:capo-progetto`, `stato:in-revisione`. **Senza commit nuovo non si rimette in revisione.**
3. **Il capo progetto approva uno sha preciso.** Il commento di approvazione dice sempre «commit `abc1234`: approvata».
4. **Pietro unisce solo lo sha approvato.** Prima di premere «Merge», controlla che l'ultimo commit della PR, nella scheda «Commits», sia quello nel commento di approvazione. Se ce n'è uno più recente, non unisce e chiede «controlla».
5. **PR in bozza:** finché lo sviluppatore lavora su più issue nella stessa PR, la tiene in bozza. La segna pronta solo quando ha finito e non prevede altri commit.
- La dashboard non si modifica a mano.

## Frasi fisse

Bastano queste, sempre uguali, per far ripartire chi non si sveglia da solo:

- **Per Vibe:** «Procedi con la dashboard del progetto, secondo `docs/PROTOCOLLO.md`.»
- **Per la sessione locale:** «Esegui le attività `chi:locale` della dashboard, secondo `CLAUDE.md` e `docs/PROTOCOLLO.md`.»

Il capo progetto controlla la dashboard quando Pietro glielo chiede (per esempio «rivedi le issue» o «controlla le PR»); non c'è un controllo automatico periodico.
