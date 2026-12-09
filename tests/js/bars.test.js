// Guardie sulle barre della modalita C (issue #211) sulla scala unica
// dell'issue #228: lunghezza = logNllPosition * 100, cioe il logaritmo della
// NLL normalizzato tra minimo e massimo di tutti i valori letti, dei due modelli
// insieme. Cosi la barra di un quadratino e quella del suo dettaglio hanno la
// stessa lunghezza.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { barHeights, barPercent, barRange } from '../../site/lib/bars.js';

function rounded(values) {
  return values.map((value) => (value === null ? null : Math.round(value * 10) / 10));
}

test('le barre usano il logaritmo della NLL, comune ai due modelli (#228)', () => {
  // ln 1 = 0 · ln 5 = 1,6094: la scala copre 0-100 sul totale dei due elenchi.
  const { original, deduped } = barHeights([1, 2], [3, 5]);
  assert.deepEqual(rounded(original), [0, 43.1]);
  assert.deepEqual(rounded(deduped), [68.3, 100]);
});

test('la scala copre 0 e 100 sul totale dei due elenchi (#228)', () => {
  const { original, deduped } = barHeights([10, 30], [20, 40]);
  assert.equal(Math.min(...original, ...deduped), 0);
  assert.equal(Math.max(...original, ...deduped), 100);
});

test('i valori mancanti restano senza barra (#228)', () => {
  const { original, deduped } = barHeights([null, 5], [undefined, 15]);
  assert.deepEqual(original, [null, 0]);
  assert.deepEqual(deduped, [null, 100]);
});

test('con tutti i valori uguali la barra sta a metà (#228)', () => {
  const { original, deduped } = barHeights([7, 7], [7, 7]);
  assert.deepEqual(original, [50, 50]);
  assert.deepEqual(deduped, [50, 50]);
});

test('senza valori leggibili nessuna barra (#228)', () => {
  assert.deepEqual(barHeights([null], [null]), { original: [null], deduped: [null] });
  assert.equal(barRange([null], [null]), null);
  assert.deepEqual(barHeights([], []), { original: [], deduped: [] });
});

test('barPercent accetta l’intervallo condiviso (#228)', () => {
  const range = barRange([1], [9]);
  assert.equal(barPercent(1, range), 0);
  assert.equal(barPercent(9, range), 100);
  assert.ok(
    Math.abs(barPercent(3, range) - (Math.log(3) / Math.log(9)) * 100) < 1e-9,
    'fra 1 e 9 il valore 3 sta a meta della scala logaritmica'
  );
  assert.equal(barPercent(null, range), null);
});

test('servono due elenchi (#228)', () => {
  assert.throws(() => barHeights(null, []), /servono i due elenchi di valori/);
  assert.throws(() => barHeights([], undefined), /servono i due elenchi di valori/);
});
