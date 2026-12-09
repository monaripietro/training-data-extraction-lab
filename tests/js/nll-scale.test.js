// Guardie sulla scala unica della modalita C (issue #228): t = ln(max(NLL,
// 0,05)) normalizzata tra minimo e massimo di tutti i valori letti, dei due
// modelli insieme. La usano striscia, grafico e dettaglio.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { NLL_FLOOR, logNllPosition, logNllRange } from '../../site/lib/nllScale.js';

const A = [0.4, 1, 2.5, 9];
const B = [0.9, 1, 3, 9];
const TOLERANCE = 0.001;

function expected(value) {
  return (Math.log(value) - Math.log(0.4)) / (Math.log(9) - Math.log(0.4));
}

test('la posizione e il logaritmo della NLL normalizzato (#228)', () => {
  const range = logNllRange(A, B);
  for (const value of [...A, ...B]) {
    const position = logNllPosition(value, range);
    assert.ok(
      Math.abs(position - expected(value)) < TOLERANCE,
      `NLL ${value}: posizione ${position}, attesa ${expected(value)}`
    );
  }
});

test('gli estremi stanno a 0 e a 1 (#228)', () => {
  const range = logNllRange(A, B);
  assert.equal(logNllPosition(0.4, range), 0);
  assert.equal(logNllPosition(9, range), 1);
});

test('la soglia e 0,05 (#228)', () => {
  assert.equal(NLL_FLOOR, 0.05);
  const range = logNllRange([0, 0.01, 1], []);
  assert.equal(range.min, Math.log(0.05));
  assert.equal(logNllPosition(0, range), 0);
  assert.equal(logNllPosition(0.01, range), 0);
});

test('un valore mancante non ha posizione (#228)', () => {
  const range = logNllRange(A, B);
  assert.equal(logNllPosition(null, range), null);
  assert.equal(logNllPosition(undefined, range), null);
  assert.equal(logNllPosition(Number.NaN, range), null);
  assert.equal(logNllPosition(Number.POSITIVE_INFINITY, range), null);
  assert.equal(logNllPosition(1, null), null);
  assert.equal(logNllRange([], []), null);
  assert.equal(logNllRange([null], [undefined]), null);
});

test('con tutti i valori uguali la posizione sta a meta (#228)', () => {
  const range = logNllRange([2, 2], [2]);
  assert.equal(logNllPosition(2, range), 0.5);
});

test('la posizione resta dentro 0 e 1 (#228)', () => {
  const range = logNllRange(A, B);
  assert.equal(logNllPosition(1000, range), 1);
  assert.equal(logNllPosition(0.0001, range), 0);
});
