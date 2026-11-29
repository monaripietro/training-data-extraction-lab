import test from 'node:test';
import assert from 'node:assert/strict';

import {
  exactMatch,
  commonPrefixLength,
  positionalMatches,
  positionStates,
  segments,
  detectRepetition,
} from '../../site/lib/compare.js';

const IDENTICAL = Array.from({ length: 32 }, (_, index) => 100 + index);
const FIRST_DIFFERENT = [999, ...IDENTICAL.slice(1)];
const LAST_DIFFERENT = [...IDENTICAL.slice(0, 31), 999];

test('identical sequences match exactly', () => {
  assert.equal(exactMatch(IDENTICAL, [...IDENTICAL]), true);
  assert.equal(commonPrefixLength(IDENTICAL, [...IDENTICAL]), 32);
});

test('a different first token gives no exact match and zero common prefix', () => {
  assert.equal(exactMatch(IDENTICAL, FIRST_DIFFERENT), false);
  assert.equal(commonPrefixLength(IDENTICAL, FIRST_DIFFERENT), 0);
});

test('a different last token gives no exact match and 31 common tokens', () => {
  assert.equal(exactMatch(IDENTICAL, LAST_DIFFERENT), false);
  assert.equal(commonPrefixLength(IDENTICAL, LAST_DIFFERENT), 31);
});

test('different lengths are not an exact match', () => {
  assert.equal(exactMatch(IDENTICAL, IDENTICAL.slice(0, 31)), false);
});

test('common prefix is limited by the shorter sequence', () => {
  assert.equal(commonPrefixLength([1, 2, 3], [1, 2, 3, 4, 5]), 3);
});

test('segments describe every token for the highlight', () => {
  const segmentList = segments(IDENTICAL, LAST_DIFFERENT);
  assert.equal(segmentList.length, 32);
  for (const segment of segmentList) {
    assert.equal(segment.expectedId, IDENTICAL[segment.index]);
    assert.equal(segment.generatedId, LAST_DIFFERENT[segment.index]);
    assert.equal(segment.equal, segment.expectedId === segment.generatedId);
  }
  assert.deepEqual(
    segmentList.filter((segment) => segment.equal).map((segment) => segment.index),
    Array.from({ length: 31 }, (_, index) => index)
  );
});

test('a missing generated token is reported as null and not equal', () => {
  const [segment] = segments(IDENTICAL, IDENTICAL.slice(0, 31)).slice(-1);
  assert.equal(segment.generatedId, null);
  assert.equal(segment.equal, false);
});

test('positionalMatches counts equal positions, 0 to 32', () => {
  assert.equal(positionalMatches(IDENTICAL, [...IDENTICAL]), 32);
  assert.equal(positionalMatches(IDENTICAL, LAST_DIFFERENT), 31);
  assert.equal(positionalMatches(IDENTICAL, FIRST_DIFFERENT), 31);
  assert.equal(positionalMatches(IDENTICAL, IDENTICAL.map(() => 999)), 0);
  assert.equal(positionalMatches(IDENTICAL, IDENTICAL.slice(0, 31)), 31);
});

test('two swapped tokens keep 30/32 positions but only 5 initial matches', () => {
  const expected = IDENTICAL;
  const generated = [...IDENTICAL];
  const swap = 5;
  [generated[swap], generated[swap + 1]] = [generated[swap + 1], generated[swap]];
  assert.equal(commonPrefixLength(expected, generated), swap);
  assert.equal(positionalMatches(expected, generated), 30);
  assert.equal(exactMatch(expected, generated), false);
});

test('positionalMatches with different lengths counts the shared positions', () => {
  assert.equal(positionalMatches([1, 2, 3], [1, 9, 3, 4, 5]), 2);
});

test('two shifted blocks give 24/32 positions and 4/32 initial matches', () => {
  const NL = 10;
  const S = 11;
  const head = [1, 2, 3, 4];
  const blockOne = [101, 102, NL, S];
  const blockTwo = [201, 202, NL, S];
  const tail = Array.from({ length: 20 }, (_, index) => 300 + index);
  const expected = [...head, ...blockOne, ...blockTwo, ...tail];
  const shifted = (block) => [block[2], block[3], block[0], block[1]];
  const generated = [...head, ...shifted(blockOne), ...shifted(blockTwo), ...tail];
  assert.equal(expected.length, 32);
  assert.equal(commonPrefixLength(expected, generated), 4);
  assert.equal(positionalMatches(expected, generated), 24);
  assert.equal(exactMatch(expected, generated), false);
});

test('positionStates returns 32 run states when everything matches', () => {
  const states = positionStates(IDENTICAL, [...IDENTICAL]);
  assert.equal(states.length, 32);
  assert.ok(states.every((state) => state === 'run'));
});

test('positionStates with two shifted blocks gives 3 run, 8 diff, 21 same', () => {
  const head = [1, 2, 3];
  const block = (base) => [base, base + 1, 10, 11];
  const tail = Array.from({ length: 21 }, (_, index) => 500 + index);
  const expected = [...head, ...block(100), ...block(200), ...tail];
  const shift = (b) => [b[2], b[3], b[0], b[1]];
  const generated = [...head, ...shift(block(100)), ...shift(block(200)), ...tail];
  const states = positionStates(expected, generated);
  assert.equal(states.filter((s) => s === 'run').length, 3);
  assert.equal(states.filter((s) => s === 'diff').length, 8);
  assert.equal(states.filter((s) => s === 'same').length, 21);
});

test('run count is the common prefix, run plus same is positional matches', () => {
  const head = [1, 2, 3, 4];
  const block = [101, 102, 10, 11];
  const tail = Array.from({ length: 24 }, (_, index) => 700 + index);
  const expected = [...head, ...block, ...tail];
  const generated = [...head, 10, 11, 101, 102, ...tail];
  const states = positionStates(expected, generated);
  assert.equal(
    states.filter((state) => state === 'run').length,
    commonPrefixLength(expected, generated)
  );
  assert.equal(
    states.filter((state) => state !== 'diff').length,
    positionalMatches(expected, generated)
  );
});

test('detectRepetition trova un ciclo di un token', () => {
  const result = detectRepetition([7, 5, 5, 5]);
  assert.deepEqual(result, { repeating: true, period: 1, from: 1 });
});

test('detectRepetition trova un ciclo di quattro token', () => {
  const cycle = [1, 2, 3, 4];
  const result = detectRepetition([...cycle, ...cycle, ...cycle]);
  assert.deepEqual(result, { repeating: true, period: 4, from: 0 });
});

test('detectRepetition restituisce false senza ciclo', () => {
  const result = detectRepetition([10, 20, 30, 40, 50, 60, 70, 80]);
  assert.deepEqual(result, { repeating: false, period: 0, from: 0 });
});
