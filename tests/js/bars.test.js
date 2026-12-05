// Guardie sul modulo delle barre proporzionali del passo 2 della modalit\u00e0 C
// (issue #211, revisione del 5/12): altezza % = (valore - minimo) / (massimo -
// minimo), con minimo e massimo su tutti i valori dei due modelli, cos\u00ec le due
// barre dello stesso quadratino si possono confrontare.

import test from 'node:test';
import assert from 'node:assert/strict';
import { barHeight, barHeights, barRange } from '../../site/lib/bars.js';

test('usa una scala comune ai due modelli (#211)', () => {
  const { original, deduped } = barHeights([1, 2], [3, 5]);
  assert.deepEqual(original, [0, 25]);
  assert.deepEqual(deduped, [50, 100]);
});

test('la scala comune copre 0\u2013100 sul totale dei due elenchi', () => {
  const { original, deduped } = barHeights([10, 30], [20, 40]);
  assert.equal(Math.min(...original, ...deduped), 0);
  assert.equal(Math.max(...original, ...deduped), 100);
});

test('i valori mancanti restano senza barra', () => {
  const { original, deduped } = barHeights([null, 5], [undefined, 15]);
  assert.deepEqual(original, [null, 0]);
  assert.deepEqual(deduped, [null, 100]);
});

test('con tutti i valori uguali la barra sta a met\u00e0', () => {
  const { original, deduped } = barHeights([7, 7], [7, 7]);
  assert.deepEqual(original, [50, 50]);
  assert.deepEqual(deduped, [50, 50]);
});

test('senza valori leggibili nessuna barra', () => {
  assert.deepEqual(barHeights([null], [null]), { original: [null], deduped: [null] });
  assert.equal(barRange([null], [null]), null);
  assert.deepEqual(barHeights([], []), { original: [], deduped: [] });
});

test('barRange e barHeight servono le barre dal vivo', () => {
  assert.deepEqual(barRange([2], [4]), { min: 2, max: 4 });
  assert.equal(barHeight(2, { min: 2, max: 4 }), 0);
  assert.equal(barHeight(3, { min: 2, max: 4 }), 50);
  assert.equal(barHeight(4, { min: 2, max: 4 }), 100);
  assert.equal(barHeight(null, { min: 2, max: 4 }), null);
  assert.equal(barHeight(3, { min: 2, max: 2 }), 50);
  assert.equal(barHeight(3, null), null);
});

test('le altezze restano fra 0 e 100 con valori negativi o grandi', () => {
  const { original } = barHeights([-1e9, 0, 1e9, Number.POSITIVE_INFINITY], []);
  assert.deepEqual(original, [0, 50, 100, null]);
});

test('servono i due elenchi', () => {
  assert.throws(() => barHeights('no', []), /servono i due elenchi/);
  assert.throws(() => barHeights([], 'no'), /servono i due elenchi/);
});
