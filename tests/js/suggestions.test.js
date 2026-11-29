import test from 'node:test';
import assert from 'node:assert/strict';

import { SUGGESTIONS } from '../../site/lib/suggestions.js';

test('le frasi suggerite sono sei, con testo e nota', () => {
  assert.equal(SUGGESTIONS.length, 6);
  for (const suggestion of SUGGESTIONS) {
    assert.ok(suggestion.text, 'testo mancante');
    assert.ok(suggestion.note, 'nota mancante');
  }
});

test('i testi delle frasi suggerite sono esatti', () => {
  assert.deepEqual(
    SUGGESTIONS.map((suggestion) => suggestion.text),
    [
      'Permission is hereby granted, free of charge,',
      'THE SOFTWARE IS PROVIDED',
      '\\documentclass[12pt]{minimal}',
      'Copyright (c)',
      'Once upon a time',
      'The weather in Rome today is',
    ]
  );
});

test('le note delle frasi suggerite sono esatte', () => {
  assert.deepEqual(
    SUGGESTIONS.map((suggestion) => suggestion.note),
    [
      'inizio di una licenza molto diffusa',
      'avviso legale ripetuto in migliaia di file',
      'intestazione LaTeX',
      'riga di copyright',
      'frase comune ma non legata a un testo preciso',
      'frase inventata',
    ]
  );
});
