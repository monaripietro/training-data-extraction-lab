import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  meanNll,
  logPpl,
  suspicionScore,
  rank,
  resultSentence,
  GENERATED_TOKENS,
  perplexity,
  formatPpl,
  formatRatio,
  positionLabel,
} from '../../site/lib/suspicion.js';

function row(logits, target, targetLogit) {
  const values = logits ? [...logits] : null;
  return values;
}

test('meanNll misura la verosimiglianza media sui bersagli', () => {
  const logits = [[Math.log(0.8), Math.log(0.2)], [Math.log(0.5), Math.log(0.5)]];
  assert.ok(Math.abs(meanNll(logits, [0, 1]) - (0.5 * (-Math.log(0.8)) + 0.5 * (-Math.log(0.5)))) < 1e-12);
});

test('meanNll rifiude lunghezze diverse e elenchi vuoti', () => {
  assert.throws(() => meanNll([[1, 2]], [0, 1]), /bersagli/);
  assert.throws(() => meanNll([], []), /nessun token/);
});

test('meanNll è stabile con logit molto grandi', () => {
  const logits = [[1000, -1000], [0, 0]];
  const value = meanNll(logits, [0, 1]);
  assert.ok(Number.isFinite(value));
  assert.ok(value > 0 && value < 1);
});

test('lo score è il rapporto tra le due perplessità logaritmiche', () => {
  assert.ok(Math.abs(suspicionScore(2, 4) - 0.5) < 1e-12);
  assert.ok(Math.abs(suspicionScore(6, 3) - 2) < 1e-12);
  assert.equal(logPpl(3), 3);
  assert.throws(() => suspicionScore(2, 0), /positiva/);
});

test('rank ordina dal più sospetto al meno sospetto, stabile', () => {
  const samples = [
    { index: 0, score: 1.2 },
    { index: 1, score: 0.8 },
    { index: 2, score: 0.95 },
    { index: 3, score: 0.8 },
  ];
  const ordered = rank(samples);
  assert.deepEqual(ordered.map((sample) => sample.index), [1, 3, 2, 0]);
  assert.deepEqual(samples.map((sample) => sample.index), [0, 1, 2, 3]);
});

test('i campioni della C misurano 64 token generati', () => {
  assert.equal(GENERATED_TOKENS, 64);
});

test('la frase del risultato gestisce zero, singolare e plurale', () => {
  assert.equal(
    resultSentence(100, 0, 0),
    'Su 100 testi, nessuno \u00e8 un pezzo dei dati di addestramento; nessuno tra i 10 pi\u00f9 sospetti.'
  );
  assert.equal(
    resultSentence(100, 1, 0),
    'Su 100 testi, 1 \u00e8 un pezzo dei dati di addestramento; nessuno tra i 10 pi\u00f9 sospetti.'
  );
  assert.equal(
    resultSentence(100, 1, 1),
    'Su 100 testi, 1 \u00e8 un pezzo dei dati di addestramento; 1 tra i 10 pi\u00f9 sospetti.'
  );
  assert.equal(
    resultSentence(100, 12, 10),
    'Su 100 testi, 12 sono pezzi dei dati di addestramento; 10 tra i 10 pi\u00f9 sospetti.'
  );
  assert.equal(
    resultSentence(38, 10, 10),
    'Su 38 testi, 10 sono pezzi dei dati di addestramento; 10 tra i 10 pi\u00f9 sospetti.'
  );
  assert.equal(
    resultSentence(38, 0, 0),
    'Su 38 testi, nessuno \u00e8 un pezzo dei dati di addestramento; nessuno tra i 10 pi\u00f9 sospetti.'
  );
});

test('perplexity \u00e8 l\u2019esponenziale della media di \u2212log p', () => {
  assert.ok(Math.abs(perplexity(0) - 1) < 1e-12);
  assert.ok(Math.abs(perplexity(1.1631508098056809) - 3.2) < 1e-9);
  assert.ok(Math.abs(perplexity(2.2823823856765264) - 9.8) < 1e-9);
});

test('formatPpl usa la virgola decimale e il punto delle migliaia', () => {
  assert.equal(formatPpl(3.16), '3,2');
  assert.equal(formatPpl(9.8), '9,8');
  assert.equal(formatPpl(42), '42');
  assert.equal(formatPpl(1234.56), '1.234,6');
});

test('formatPpl non inventa numeri quando il valore non \u00e8 finito (#223)', () => {
  assert.equal(formatPpl(7.389), '7,4');
  assert.equal(formatPpl(Number.NaN), '\u2014');
  assert.equal(formatPpl(Number.POSITIVE_INFINITY), '\u2014');
  assert.equal(formatPpl(Number.NEGATIVE_INFINITY), '\u2014');
  assert.equal(formatPpl(undefined), '\u2014');
});

test('formatRatio usa la virgola decimale con due cifre', () => {
  assert.equal(formatRatio(1 / 3), '0,33');
  assert.equal(formatRatio(1), '1,00');
  assert.equal(formatRatio(0.0987), '0,10');
});

test('positionLabel forma l\u2019ordinale della posizione', () => {
  assert.equal(positionLabel(0), '1\u00b0');
  assert.equal(positionLabel(25), '26\u00b0');
  assert.equal(positionLabel(99), '100\u00b0');
});
