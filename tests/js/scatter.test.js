// Guardie sulla geometria del grafico della modalita C (issue #181, rifatta
// nell'issue #228): scala unica logaritmica sui due assi, area quadrata, rette a
// rapporto costante parallele alla diagonale, soglia dei dieci piu sospetti,
// tacche in perplessita.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { perplexityTicks, scatterLayout } from '../../site/lib/scatter.js';

const TOLERANCE = 0.5;

function sample(index, original, deduped, position = index) {
  return {
    index,
    perplexityOriginal: original,
    perplexityDeduped: deduped,
    score: Math.log(original) / Math.log(deduped),
    position,
  };
}

test('un punto per testo, con coordinate coerenti (#181)', () => {
  const samples = [
    sample(0, 3.2, 9.8),
    sample(1, 9.8, 9.8),
    sample(2, 50, 25),
  ];
  const layout = scatterLayout(samples, { topCount: 2 });
  assert.equal(layout.points.length, 3);
  const [first, second, third] = layout.points;
  assert.equal(first.position, 0);
  assert.equal(first.top, true);
  assert.equal(second.top, true);
  assert.equal(third.top, false);
  assert.ok(first.cy > second.cy, 'meno perplessita originale = piu in basso (sospetto)');
  assert.ok(first.cx < third.cx, 'piu perplessita del gemello = piu a destra');
});

test('l’area del grafico e quadrata: le due scale sono identiche (#228)', () => {
  const { plot } = scatterLayout([sample(0, 1, 10)], { width: 300, height: 300 });
  assert.ok(Math.abs((plot.right - plot.left) - (plot.bottom - plot.top)) < 1e-9,
    `area ${plot.right - plot.left}x${plot.bottom - plot.top}`);
});

function nllSample(index, nllOriginal, nllDeduped, position = index) {
  return {
    index,
    nllOriginal,
    nllDeduped,
    perplexityOriginal: Math.exp(nllOriginal),
    perplexityDeduped: Math.exp(nllDeduped),
    score: nllOriginal / nllDeduped,
    position,
  };
}

test('lo stesso rapporto di NLL sta su una parallela alla diagonale (#228)', () => {
  // Rapporto 0,5 fra le NLL su valori diversi: nel disegno la somma cy + cx
  // resta la stessa, perche l'asse verticale cresce verso l'alto e la retta ha
  // pendenza -1 (la diagonale e cy + cx = left + bottom).
  const samples = [nllSample(0, 0.5, 1), nllSample(1, 1, 2), nllSample(2, 2, 4)];
  const layout = scatterLayout(samples, { topCount: 10 });
  const sums = layout.points.map((point) => point.cy + point.cx);
  for (const sum of sums) {
    assert.ok(
      Math.abs(sum - sums[0]) <= TOLERANCE,
      `cy + cx = ${sum}, atteso ${sums[0]} (differenza ${Math.abs(sum - sums[0])} px)`
    );
  }
  const { diagonal } = layout;
  const onDiagonal = diagonal.x1 + diagonal.y1;
  assert.ok(sums[0] > onDiagonal, 'il rapporto 0,5 sta sotto la diagonale');
});

test('la soglia passa per il decimo testo e nessuno dei primi dieci sta sopra (#228)', () => {
  const samples = [];
  for (let index = 0; index < 12; index += 1) {
    const ratio = (index + 1) / 10;
    samples.push(sample(index, ratio, 1, index));
  }
  const layout = scatterLayout(samples, { topCount: 10 });
  const threshold = layout.threshold;
  assert.ok(threshold, 'manca la retta della soglia');
  assert.ok(
    Math.abs((threshold.x1 - threshold.x) + (threshold.y1 - threshold.y)) <= TOLERANCE,
    'il primo estremo non sta sulla retta a 45 gradi passante per il decimo punto'
  );
  assert.ok(
    Math.abs((threshold.x2 - threshold.x) + (threshold.y2 - threshold.y)) <= TOLERANCE,
    'il secondo estremo non sta sulla retta a 45 gradi passante per il decimo punto'
  );
  const tenth = layout.points.find((point) => point.position === 9);
  assert.ok(tenth, 'manca il decimo punto');
  assert.ok(
    Math.abs(threshold.x - tenth.cx) <= TOLERANCE && Math.abs(threshold.y - tenth.cy) <= TOLERANCE,
    'la soglia non passa per il decimo punto'
  );
  for (const point of layout.points.filter((item) => item.top)) {
    const yOnThreshold = threshold.y - (point.cx - threshold.x);
    assert.ok(
      point.cy >= yOnThreshold - TOLERANCE,
      `il punto in posizione ${point.position + 1} sta sopra la soglia`
    );
  }
});

test('le tacche sono 3-5 per asse e stanno nell’intervallo dei dati (#228)', () => {
  const layout = scatterLayout(
    [sample(0, 1, 2), sample(1, 40, 90)],
    { width: 300, height: 300 }
  );
  assert.ok(layout.ticks.length >= 3 && layout.ticks.length <= 5, `tacche: ${layout.ticks.length}`);
  const { plot } = layout;
  const positions = layout.ticks.map((tick) => tick.cx);
  assert.deepEqual(positions, [...positions].sort((a, b) => a - b), 'le tacche non sono ordinate');
  for (const tick of layout.ticks) {
    assert.ok(tick.value >= layout.min && tick.value <= layout.max, `tacca fuori intervallo: ${tick.value}`);
    assert.ok(tick.cx >= plot.left - 0.001 && tick.cx <= plot.right + 0.001, 'tacca x fuori area');
    assert.ok(tick.cy >= plot.top - 0.001 && tick.cy <= plot.bottom + 0.001, 'tacca y fuori area');
  }
});

test('perplexityTicks da 3 a 5 valori tondi (#228)', () => {
  assert.deepEqual(perplexityTicks(1, 100), [1, 3, 10, 30, 100]);
  assert.equal(perplexityTicks(1.4, 1.6).length, 3, 'senza valori tondi tornano gli estremi');
  for (const [min, max] of [[1, 2], [1, 10], [1, 100], [2, 3000], [1.4, 1.6]]) {
    const ticks = perplexityTicks(min, max);
    assert.ok(ticks.length >= 3 && ticks.length <= 5, `tacche ${ticks.length} fra ${min} e ${max}`);
    for (const value of ticks) {
      assert.ok(value >= min && value <= max, `tacca ${value} fuori da ${min}-${max}`);
    }
  }
});

test('la diagonale e la zona sospetta stanno nel riquadro (#181)', () => {
  const { diagonal, region, plot } = scatterLayout([sample(0, 1, 10)], { width: 300, height: 300 });
  assert.equal(diagonal.x1, plot.left);
  assert.equal(diagonal.y1, plot.bottom);
  assert.equal(diagonal.x2, plot.right);
  assert.equal(diagonal.y2, plot.top);
  assert.equal(region.x1, plot.left);
  assert.equal(region.y1, plot.bottom);
  assert.equal(region.x2, plot.right);
  assert.equal(region.y2, plot.top);
});

test('salta i testi senza perplessita (#181)', () => {
  const layout = scatterLayout([
    sample(0, 3.2, 9.8),
    { index: 1, perplexityOriginal: null, perplexityDeduped: null, score: Infinity, position: 1 },
  ]);
  assert.equal(layout.points.length, 1);
  assert.equal(layout.points[0].index, 0);
  assert.equal(layout.points[0].top, true);
  assert.equal(layout.threshold, null, 'senza dieci testi non c e soglia');
});
