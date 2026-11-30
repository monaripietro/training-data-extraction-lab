import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { TOUR_STEPS, stepAt, hasNext, hasPrev } from '../../site/lib/tour.js';

test('il tour ha otto passi con titolo, testo e guida', () => {
  assert.equal(TOUR_STEPS.length, 8);
  for (const step of TOUR_STEPS) {
    assert.ok(step.targetId, 'targetId mancante');
    assert.ok(step.title, 'titolo mancante');
    assert.ok(step.text, 'testo mancante');
    assert.ok(step.guide.startsWith('guida.html#'), 'link guida mancante');
  }
});

test('ogni passo punta a un elemento esistente della pagina', async () => {
  const html = await readFile(new URL('../../site/index.html', import.meta.url), 'utf-8');
  for (const step of TOUR_STEPS) {
    assert.ok(
      html.includes(`id="${step.targetId}"`),
      `nessun elemento con id "${step.targetId}"`
    );
  }
});

test('stepAt, hasNext e hasPrev delimitano il tour', () => {
  assert.equal(stepAt(0).title, TOUR_STEPS[0].title);
  assert.equal(stepAt(99), null);
  assert.equal(hasPrev(0), false);
  assert.equal(hasPrev(1), true);
  assert.equal(hasNext(7), false);
  assert.equal(hasNext(6), true);
});

test('il passo sulla C punta ad Avvia e alla guida s13', () => {
  const step = TOUR_STEPS.find((entry) => entry.targetId === 'c-run');
  assert.equal(step.title, 'Generazione libera');
  assert.equal(step.view, 'c');
  assert.equal(step.guide, 'guida.html#s13');
});
