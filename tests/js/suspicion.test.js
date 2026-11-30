import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  meanNll,
  logPpl,
  suspicionScore,
  rank,
  GENERATED_TOKENS,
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
