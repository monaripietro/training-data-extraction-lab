// Guardia sul finto Transformers.js delle prove end-to-end (issue #224).
//
// Le prove e2e non girano in tutti gli ambienti (servono Chromium e le librerie
// di sistema), quindi il difetto del finto è arrivato fino a `main`: la riga p
// metteva il bersaglio ids[p - 1], cioè un token sfasato, e la NLL letta
// dall'app valeva circa 1000 per tutti i testi. Qui si misura senza browser:
// la NLL che il finto fa leggere deve essere quella configurata, riga per riga.

import test from 'node:test';
import assert from 'node:assert/strict';
import { meanNll } from '../../site/lib/suspicion.js';

const IDS = Array.from({ length: 64 }, (_, position) => 10 + ((position * 37) % 900));
const START = 0;
const TOLERANCE = 1e-3;

globalThis.__fakeConfig = {
  samples: [{ ids: IDS, nll: { duped: 2, deduped: 8 }, text: '' }],
  defaultNll: { duped: 8, deduped: 8 },
  genDelayMs: 0,
  nllDelayMs: 0,
};

const { AutoModelForCausalLM, Tensor } = await import('../e2e/fake-transformers.mjs');

async function logitRows(repoId, ids = IDS) {
  const model = await AutoModelForCausalLM.from_pretrained(repoId, {});
  const input = [START, ...ids];
  const output = await model({
    input_ids: new Tensor(
      'int64',
      BigInt64Array.from(input.map((id) => BigInt(id))),
      [1, input.length]
    ),
  });
  const { data, dims } = output.logits;
  const vocab = dims[dims.length - 1];
  const rows = [];
  for (let position = 0; position < ids.length; position += 1) {
    rows.push(data.subarray(position * vocab, (position + 1) * vocab));
  }
  return rows;
}

test('il finto fa leggere la NLL configurata, riga per riga (#224)', async () => {
  const original = (await logitRows('Xenova/pythia-70m')).map(
    (row, position) => meanNll([row], [IDS[position]])
  );
  const twin = (await logitRows('Xenova/pythia-70m-deduped')).map(
    (row, position) => meanNll([row], [IDS[position]])
  );
  assert.equal(original.length, IDS.length, 'una riga per token');
  original.forEach((value, position) => {
    assert.ok(
      Math.abs(value - 2) < TOLERANCE,
      `originale, posizione ${position}: NLL ${value} invece di 2 (riga sfasata?)`
    );
  });
  twin.forEach((value, position) => {
    assert.ok(
      Math.abs(value - 8) < TOLERANCE,
      `gemello, posizione ${position}: NLL ${value} invece di 8 (riga sfasata?)`
    );
  });
});

test('il rapporto fra i due modelli è quello configurato (#224)', async () => {
  const original = meanNll(await logitRows('Xenova/pythia-70m'), IDS);
  const twin = meanNll(await logitRows('Xenova/pythia-70m-deduped'), IDS);
  assert.ok(Math.abs(original - 2) < TOLERANCE, `media dell'originale: ${original}`);
  assert.ok(Math.abs(twin - 8) < TOLERANCE, `media del gemello: ${twin}`);
  assert.equal(
    (original / twin).toFixed(2),
    '0.25',
    `rapporto dei due modelli: ${original / twin}`
  );
});

test('i testi non configurati usano la NLL predefinita (#224)', async () => {
  const other = Array.from({ length: 64 }, (_, position) => 700 + position);
  const rows = await logitRows('Xenova/pythia-70m', other);
  assert.ok(
    Math.abs(meanNll(rows, other) - 8) < TOLERANCE,
    'un testo non configurato deve valere defaultNll'
  );
});

test('i valori della prova #211 sono misurati esattamente (#224)', async () => {
  // layout-211 confronta le altezze delle barre con una scala costruita sui
  // valori configurati: se il finto li deforma, quella prova diventa rossa per
  // un motivo che non c'entra con le barre. Qui si controllano gli estremi
  // delle due liste usate là: 1 .. 10,9 per l'originale, 4,05 .. 9 per il gemello.
  const cases = [1, 10.9, 4.05, 9];
  for (const value of cases) {
    globalThis.__fakeConfig.samples = [{ ids: IDS, nll: { duped: value, deduped: value }, text: '' }];
    const rows = await logitRows('Xenova/pythia-70m', IDS);
    const measured = meanNll(rows, IDS);
    assert.ok(
      Math.abs(measured - value) < TOLERANCE,
      `NLL configurata ${value}, misurata ${measured}`
    );
  }
});
