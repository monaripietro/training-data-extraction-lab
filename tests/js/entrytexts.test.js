import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PREPARING_TEXT,
  missingTexts,
  previewText,
  tokenizerPlan,
} from '../../site/lib/entryTexts.js';

test('missingTexts segnala i testi assenti o vuoti', () => {
  assert.deepEqual(missingTexts({}), ['prefix_text', 'expected_text']);
  assert.deepEqual(missingTexts({ prefix_text: '', expected_text: 'x' }), ['prefix_text']);
  assert.deepEqual(
    missingTexts({ prefix_text: 'a', expected_text: 'b' }),
    []
  );
});

test('previewText usa il testo della voce o il segnaposto', () => {
  assert.equal(previewText({ prefix_text: 'Licenza MIT…' }), 'Licenza MIT…');
  assert.equal(previewText({}), PREPARING_TEXT);
  assert.equal(previewText({ prefix_text: '' }), PREPARING_TEXT);
});

test('tokenizerPlan sceglie il tokenizer del modello quando esiste', () => {
  assert.equal(tokenizerPlan(0), 'standalone');
  assert.equal(tokenizerPlan(1), 'model');
  assert.equal(tokenizerPlan(2), 'model');
});
