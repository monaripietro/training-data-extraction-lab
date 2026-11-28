import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  LEVELS,
  SHOW_ALL,
  levelFromHash,
  hashForLevel,
  defaultLevel,
  sectionIsVisible,
  sectionIsOpen,
  levelLabel,
  describeLevel,
} from '../../site/lib/guide.js';

test('levelFromHash legge i tre livelli e mostra-tutto', () => {
  assert.equal(levelFromHash('#livello-1'), 1);
  assert.equal(levelFromHash('#livello-2'), 2);
  assert.equal(levelFromHash('#livello-3'), 3);
  assert.equal(levelFromHash('#tutto'), SHOW_ALL);
  assert.equal(levelFromHash('tutto'), SHOW_ALL);
});

test('levelFromHash rifiuta valori non validi', () => {
  assert.equal(levelFromHash(''), null);
  assert.equal(levelFromHash('#livello-4'), null);
  assert.equal(levelFromHash('#livello-0'), null);
  assert.equal(levelFromHash('#livello-'), null);
  assert.equal(levelFromHash('#altro'), null);
  assert.equal(levelFromHash(null), null);
  assert.equal(levelFromHash(undefined), null);
});

test('hashForLevel inverte levelFromHash', () => {
  for (const level of LEVELS) {
    assert.equal(levelFromHash(hashForLevel(level)), level);
  }
  assert.equal(hashForLevel(SHOW_ALL), '#tutto');
  assert.equal(hashForLevel(4), null);
  assert.equal(hashForLevel('x'), null);
});

test('il livello predefinito è il primo', () => {
  assert.equal(defaultLevel(), 1);
});

test('a un livello si vedono le sue sezioni e quelle dei livelli precedenti', () => {
  assert.equal(sectionIsVisible(1, 1), true);
  assert.equal(sectionIsVisible(2, 1), false);
  assert.equal(sectionIsVisible(1, 2), true);
  assert.equal(sectionIsVisible(2, 2), true);
  assert.equal(sectionIsVisible(3, 2), false);
  assert.equal(sectionIsVisible(3, 3), true);
});

test('con mostra-tutto si vedono tutte le sezioni', () => {
  for (const level of LEVELS) {
    assert.equal(sectionIsVisible(level, SHOW_ALL), true);
  }
});

test('le sezioni dei livelli precedenti sono compresse, non aperte', () => {
  assert.equal(sectionIsOpen(1, 2), false);
  assert.equal(sectionIsOpen(2, 2), true);
  assert.equal(sectionIsOpen(3, 2), false);
  assert.equal(sectionIsOpen(1, 1), true);
});

test('con mostra-tutto tutte le sezioni sono aperte', () => {
  for (const level of LEVELS) {
    assert.equal(sectionIsOpen(level, SHOW_ALL), true);
  }
});

test('le sezioni fuori livello non sono né visibili né aperte', () => {
  assert.equal(sectionIsOpen(3, 1), false);
  assert.equal(sectionIsOpen(2, 1), false);
});

test('levelLabel e describeLevel sono testuali, non solo colore', () => {
  assert.equal(levelLabel(1), 'Livello 1 \u00b7 Primi passi');
  assert.equal(levelLabel(SHOW_ALL), 'Tutti i livelli');
  assert.match(describeLevel(2), /Livello 2/);
  assert.match(describeLevel(SHOW_ALL), /tutte le sezioni sono aperte/);
});
