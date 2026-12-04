import { test } from 'node:test';
import assert from 'node:assert/strict';
import { logScale, scatterLayout } from '../../site/lib/scatter.js';

test('logScale mappa in modo monotono e blocca fuori intervallo', () => {
  assert.equal(logScale(1, 1, 100, 0, 100), 0);
  assert.equal(logScale(100, 1, 100, 0, 100), 100);
  assert.equal(logScale(10, 1, 100, 0, 100), 50);
  assert.equal(logScale(0.1, 1, 100, 0, 100), 0);
  assert.equal(logScale(1000, 1, 100, 0, 100), 100);
  assert.ok(logScale(50, 1, 100, 0, 100) > logScale(10, 1, 100, 0, 100));
});

test('scatterLayout mette un punto per testo, con coordinate coerenti', () => {
  const samples = [
    { index: 0, perplexityOriginal: 3.2, perplexityDeduped: 9.8, score: 0.33, verified: true },
    { index: 1, perplexityOriginal: 9.8, perplexityDeduped: 9.8, score: 1, verified: false },
    { index: 2, perplexityOriginal: 50, perplexityDeduped: 25, score: 2, verified: false },
  ];
  const layout = scatterLayout(samples, { width: 420, height: 260, topCount: 2 });
  assert.equal(layout.points.length, 3);
  const [first, second, third] = layout.points;
  assert.equal(first.position, 0);
  assert.equal(first.top, true);
  assert.equal(second.top, true);
  assert.equal(third.top, false);
  assert.ok(first.cy > second.cy, 'meno perplessit\u00e0 originale = pi\u00f9 in basso (sospetto)');
  assert.ok(first.cx < third.cx, 'pi\u00f9 perplessit\u00e0 del gemello = pi\u00f9 a destra');
  const { diagonal } = layout;
  const tFirst = (first.cx - diagonal.x1) / (diagonal.x2 - diagonal.x1);
  const yOnDiagonal = diagonal.y1 + tFirst * (diagonal.y2 - diagonal.y1);
  assert.ok(first.cy > yOnDiagonal, 'il punto sospetto sta sotto la diagonale');
  const tSecond = (second.cx - diagonal.x1) / (diagonal.x2 - diagonal.x1);
  const ySecondOnDiagonal = diagonal.y1 + tSecond * (diagonal.y2 - diagonal.y1);
  assert.ok(Math.abs(second.cy - ySecondOnDiagonal) < 1e-9, 'stessa sicurezza sta sulla diagonale');
});

test('la diagonale e la zona sospetta attraversano il riquadro da angolo a angolo', () => {
  const layout = scatterLayout(
    [{ index: 0, perplexityOriginal: 1, perplexityDeduped: 10, score: 0.1, verified: false }],
    { width: 420, height: 260 }
  );
  const { diagonal, region } = layout;
  assert.equal(diagonal.x1, region.x1);
  assert.equal(diagonal.y1, region.y1);
  assert.equal(diagonal.x2, region.x2);
  assert.equal(diagonal.y2, region.y2);
});

test('scatterLayout salta i testi senza perplessit\u00e0', () => {
  const samples = [
    { index: 0, perplexityOriginal: 3.2, perplexityDeduped: 9.8, score: 0.33, verified: false },
    { index: 1, perplexityOriginal: null, perplexityDeduped: null, score: Infinity, verified: null },
  ];
  const layout = scatterLayout(samples);
  assert.equal(layout.points.length, 1);
  assert.equal(layout.points[0].index, 0);
  assert.equal(layout.points[0].top, true);
});
