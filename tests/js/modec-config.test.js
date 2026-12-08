// I numeri che le prove e2e della modalità C dichiarano, calcolati qui (issue
// #224). Servono perché `tests/e2e/modalita-c.mjs` ha bisogno di Chromium, che
// non è disponibile in tutti gli ambienti: così le aspettative di T4 (12 testi
// verificati, 10 nei primi 10, ordine della griglia, frase del risultato)
// smettono di dipendere da una misura che nessuno esegue.
//
// Usa la configurazione vera delle prove (`tests/e2e/c-config.mjs`), il finto
// modello vero e il file delle impronte vero del repository: se una di queste
// tre cose cambia, questo test cambia con loro.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import { createLookup, verify } from '../../site/lib/fingerprints.js';
import { meanNll, rank, resultSentence, suspicionScore } from '../../site/lib/suspicion.js';
import {
  SAMPLES,
  buildConfig,
  expectedRankOrder,
  sampleIds,
} from '../e2e/c-config.mjs';

const config = await buildConfig();
globalThis.__fakeConfig = config;
const { AutoModelForCausalLM, Tensor } = await import('../e2e/fake-transformers.mjs');

const BIN_URL = new URL('../../site/fingerprints/memorized-70m.bin', import.meta.url);

async function nllFor(repoId, ids) {
  const model = await AutoModelForCausalLM.from_pretrained(repoId, {});
  const input = [0, ...ids];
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
  return meanNll(rows, ids);
}

let cached = null;

async function measure() {
  if (cached) {
    return cached;
  }
  const bytes = await readFile(BIN_URL);
  const lookup = createLookup(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  const samples = [];
  for (let index = 0; index < SAMPLES; index += 1) {
    const ids = sampleIds(config, index);
    const nllOriginal = await nllFor('Xenova/pythia-70m', ids);
    const nllDeduped = await nllFor('Xenova/pythia-70m-deduped', ids);
    samples.push({
      index,
      ids,
      nllOriginal,
      nllDeduped,
      score: suspicionScore(nllOriginal, nllDeduped),
      verified: await verify(ids, lookup),
    });
  }
  const ranked = rank(samples);
  cached = { ranked, samples };
  return cached;
}

test('la configurazione delle prove verifica 12 testi su 100 (#224)', async () => {
  const { ranked } = await measure();
  const verified = ranked.filter((sample) => sample.verified === true);
  assert.equal(verified.length, 12, `testi verificati: ${verified.length}`);
  assert.deepEqual(
    verified.map((sample) => sample.index),
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 40, 70],
    'i testi verificati non sono quelli attesi'
  );
});

test('dieci dei dodici verificati stanno nei primi dieci (#224)', async () => {
  const { ranked } = await measure();
  const top = ranked.slice(0, 10);
  assert.equal(top.filter((sample) => sample.verified === true).length, 10, 'verificati nei primi 10');
  for (const sample of top) {
    assert.equal(
      sample.score.toFixed(2),
      '0.25',
      `rapporto del testo ${sample.index + 1} nei primi 10: ${sample.score}`
    );
  }
});

test('la frase del risultato è quella che la prova T4 attende (#224)', async () => {
  const { ranked } = await measure();
  const verified = ranked.filter((sample) => sample.verified === true).length;
  const topVerified = ranked.slice(0, 10).filter((sample) => sample.verified === true).length;
  assert.equal(
    resultSentence(SAMPLES, verified, topVerified),
    'Su 100 testi, 12 sono pezzi dei dati di addestramento; 10 tra i 10 più sospetti.'
  );
});

test('l’ordine della griglia a fine passo 2 è quello atteso (#224)', async () => {
  const { ranked } = await measure();
  assert.deepEqual(
    ranked.map((sample) => sample.index),
    expectedRankOrder(),
    'ordine della griglia diverso da quello scritto in expectedRankOrder()'
  );
  assert.equal(
    ranked.findIndex((sample) => sample.index === 15) + 1,
    11,
    'il testo 16 non è all’undicesimo posto: la prova T4 lo usa come non verificato in posizione 11'
  );
});

test('i valori del passo 2 sono quelli usati dalla prova T4b e T4c (#224)', async () => {
  const { samples } = await measure();
  const masked = samples[15];
  assert.ok(
    Math.abs(masked.nllOriginal - 2.5) < 1e-3,
    `NLL del testo mascherato: ${masked.nllOriginal}`
  );
  assert.equal(masked.verified, false, 'il testo mascherato non deve risultare verificato');
  assert.equal(
    samples.filter((sample) => Math.abs(sample.nllOriginal - 2) < 1e-3).length,
    10,
    'i testi con NLL 2 devono essere dieci'
  );
});
