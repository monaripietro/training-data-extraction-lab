// Guardie sul modulo delle barre proporzionali del passo 2 della modalit\u00e0 C
// (issue #211): altezza % = (valore - minimo) / (massimo - minimo) per modello.

import test from 'node:test';
import assert from 'node:assert/strict';
import { barHeights } from '../../site/lib/bars.js';

test('normalizza i valori fra 0% e 100%', () => {
  assert.deepEqual(barHeights([2, 4, 6]), [0, 50, 100]);
});

test('normalizza ogni modello per conto suo', () => {
  const original = barHeights([1, 2, 3]);
  const deduped = barHeights([10, 20, 30]);
  assert.deepEqual(original, [0, 50, 100]);
  assert.deepEqual(deduped, [0, 50, 100]);
});

test('i valori mancanti restano senza barra', () => {
  assert.deepEqual(barHeights([null, 5, 10, undefined]), [null, 0, 100, null]);
});

test('con tutti i valori uguali la barra sta a met\u00e0', () => {
  assert.deepEqual(barHeights([7, 7, 7]), [50, 50, 50]);
});

test('senza valori leggibili nessuna barra', () => {
  assert.deepEqual(barHeights([null, null]), [null, null]);
});

test('le altezze restano fra 0 e 100 con valori negativi o grandi', () => {
  const heights = barHeights([-1e9, 0, 1e9, Number.POSITIVE_INFINITY]);
  assert.deepEqual(heights, [0, 50, 100, null]);
});

test('un elenco non valido \u00e8 un errore', () => {
  assert.throws(() => barHeights('no'), /servono i valori come elenco/);
});
