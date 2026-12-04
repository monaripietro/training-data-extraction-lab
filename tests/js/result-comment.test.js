// Commento del risultato della modalità B · confronto (#204).

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  compareComment,
  outcomeSentence,
  EXPECTED_TOKENS,
  NEAR_MISS_TOKENS,
  guideFor,
} from '../../site/lib/result-comment.js';

const exact = { exact: true, common: 32, positional: 32 };
const stopAt = (tokens) => ({ exact: false, common: tokens, positional: tokens });
const nothing = { exact: false, common: 0, positional: 0 };

test('entrambi i modelli esatti: il commento lo dice e nomina i 32 token', () => {
  const sentence = outcomeSentence({ dupe: exact, dedupe: exact });
  assert.match(sentence, /Tutti e due i modelli/);
  assert.ok(sentence.includes(String(EXPECTED_TOKENS)));
  assert.ok(!sentence.includes('si ferma'));
});

test('solo il modello originale è esatto: si dice quanto fa il deduplicato', () => {
  const sentence = outcomeSentence({ dupe: exact, dedupe: stopAt(4) });
  assert.match(sentence, /solo il modello addestrato sui dati originali/);
  assert.match(sentence, /deduplicato si ferma dopo 4 token iniziali/);
  assert.match(sentence, /4 uguali nella stessa posizione su 32/);
});

test('solo il modello deduplicato è esatto: il confronto è simmetrico', () => {
  const sentence = outcomeSentence({ dupe: stopAt(7), dedupe: exact });
  assert.match(sentence, /solo il modello deduplicato/);
  assert.match(sentence, /addestrato sui dati originali si ferma dopo 7 token iniziali/);
});

test('nessuno dei due esatto: si riporta il migliore', () => {
  const sentence = outcomeSentence({ dupe: stopAt(5), dedupe: stopAt(3) });
  assert.match(sentence, /Nessuno dei due/);
  assert.match(sentence, /si ferma dopo 5 token iniziali/);
});

test('nessun token in comune: il commento non parla di token iniziali', () => {
  const sentence = outcomeSentence({ dupe: nothing, dedupe: nothing });
  assert.match(sentence, /nessun token generato coincide/);
  assert.ok(!sentence.includes('si ferma dopo'));
});

test('un ricordo quasi esatto aggiunge il rimando alla guida', () => {
  const near = outcomeSentence({ dupe: stopAt(NEAR_MISS_TOKENS), dedupe: nothing });
  assert.match(near, /quasi esatto/);
  assert.match(near, /§7b/);
  const below = outcomeSentence({ dupe: stopAt(NEAR_MISS_TOKENS - 1), dedupe: nothing });
  assert.ok(!below.includes('quasi esatto'));
});

test('le misure fuori scala non rompono il commento', () => {
  const sentence = outcomeSentence({
    dupe: { exact: false, common: 99, positional: -3 },
    dedupe: { exact: false, common: Number.NaN, positional: undefined },
  });
  assert.match(sentence, /si ferma dopo 32 token iniziali/);
  assert.ok(!sentence.includes('NaN'));
  assert.ok(!sentence.includes('undefined'));
});

test('la nota della famiglia arriva nel commento, se c\'è', () => {
  const withNote = compareComment({
    dupe: exact,
    dedupe: exact,
    note: { source: 'Provenienza.', why: 'Spiegazione.' },
  });
  assert.equal(withNote.why, 'Spiegazione.');
  assert.equal(withNote.source, 'Provenienza.');
  assert.match(withNote.outcome, /Tutti e due i modelli/);
});

test('senza nota il commento resta, ma senza spiegazione', () => {
  const withoutNote = compareComment({ dupe: exact, dedupe: stopAt(2) });
  assert.equal(withoutNote.why, null);
  assert.equal(withoutNote.source, null);
  assert.ok(withoutNote.outcome.length > 0);
  assert.equal(compareComment({ dupe: exact, dedupe: exact, note: { why: '   ' } }).why, null);
});

test('il rimando alla guida cambia con la famiglia, e manca senza nota', () => {
  const memorized = compareComment({
    dupe: exact,
    dedupe: exact,
    note: { family: 'bsd', source: 'Provenienza.', why: 'Spiegazione.' },
  });
  assert.equal(memorized.guide.href, 'guida.html#s11');
  const control = compareComment({
    dupe: nothing,
    dedupe: nothing,
    note: { family: 'control', source: 'Provenienza.', why: 'Spiegazione.' },
  });
  assert.equal(control.guide.href, 'guida.html#s10');
  assert.equal(guideFor(null), null);
  assert.equal(compareComment({ dupe: exact, dedupe: exact }).guide, null);
});
