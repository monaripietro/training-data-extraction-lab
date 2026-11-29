import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  LEVELS,
  tocScrollTop,
  SHOW_ALL,
  defaultLevel,
  describeLevel,
  filterForTarget,
  legacyLevelFromHash,
  levelFromSearch,
  searchForLevel,
  sectionIsVisible,
  levelLabel,
} from '../../site/lib/guide.js';

test('il livello predefinito \u00e8 mostra-tutto', () => {
  assert.equal(defaultLevel(), SHOW_ALL);
});

test('levelFromSearch legge i tre livelli dal parametro', () => {
  assert.equal(levelFromSearch('?livello=1'), 1);
  assert.equal(levelFromSearch('?livello=2'), 2);
  assert.equal(levelFromSearch('?livello=3'), 3);
  assert.equal(levelFromSearch('livello=2'), 2);
  assert.equal(levelFromSearch('?altro=x&livello=3'), 3);
});

test('levelFromSearch senza parametro o non valido torna a null', () => {
  assert.equal(levelFromSearch(''), null);
  assert.equal(levelFromSearch('?'), null);
  assert.equal(levelFromSearch('?livello'), null);
  assert.equal(levelFromSearch('?livello='), null);
  assert.equal(levelFromSearch('?livello=4'), null);
  assert.equal(levelFromSearch('?livello=0'), null);
  assert.equal(levelFromSearch('?livello=tutto'), null);
  assert.equal(levelFromSearch('?livello=x'), null);
  assert.equal(levelFromSearch(null), null);
  assert.equal(levelFromSearch(undefined), null);
});

test('searchForLevel inverte levelFromSearch', () => {
  for (const level of LEVELS) {
    assert.equal(levelFromSearch(searchForLevel(level)), level);
  }
  assert.equal(searchForLevel(SHOW_ALL), '');
  assert.equal(searchForLevel(4), null);
  assert.equal(searchForLevel('x'), null);
});

test('legacyLevelFromHash converte i vecchi indirizzi', () => {
  assert.equal(legacyLevelFromHash('#livello-1'), 1);
  assert.equal(legacyLevelFromHash('#livello-2'), 2);
  assert.equal(legacyLevelFromHash('#livello-3'), 3);
  assert.equal(legacyLevelFromHash('#tutto'), SHOW_ALL);
  assert.equal(legacyLevelFromHash('#s7'), null);
  assert.equal(legacyLevelFromHash(null), null);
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

test('filterForTarget tiene il filtro quando la sezione \u00e8 visibile', () => {
  assert.equal(filterForTarget(1, 1), 1);
  assert.equal(filterForTarget(1, 2), 2);
  assert.equal(filterForTarget(2, 2), 2);
  assert.equal(filterForTarget(null, 1), 1);
  assert.equal(filterForTarget(null, 2), 2);
  assert.equal(filterForTarget(1, SHOW_ALL), SHOW_ALL);
  assert.equal(filterForTarget(null, SHOW_ALL), SHOW_ALL);
});

test('filterForTarget passa a mostra-tutto quando la sezione \u00e8 esclusa', () => {
  assert.equal(filterForTarget(2, 1), SHOW_ALL);
  assert.equal(filterForTarget(3, 1), SHOW_ALL);
  assert.equal(filterForTarget(3, 2), SHOW_ALL);
});

test('levelLabel e describeLevel sono testuali, non solo colore', () => {
  assert.equal(levelLabel(1), 'Livello 1 \u00b7 Primi passi');
  assert.equal(levelLabel(SHOW_ALL), 'Tutti i livelli');
  assert.match(describeLevel(2), /Livello 2/);
  assert.match(describeLevel(SHOW_ALL), /tutte le sezioni sono visibili/);
});

test('tocScrollTop riporta la voce in vista solo dentro un contenitore con scorrimento', () => {
  const toc = { scrollTop: 0, clientHeight: 300, scrollHeight: 900, overflowY: 'auto' };
  assert.equal(tocScrollTop(toc, 40, 20), null);
  assert.equal(tocScrollTop(toc, 700, 40), 440);
  assert.equal(tocScrollTop(toc, 1000, 40), 600);
});

test('tocScrollTop riporta indietro quando la voce sta sopra la vista', () => {
  const toc = { scrollTop: 400, clientHeight: 300, scrollHeight: 900, overflowY: 'auto' };
  assert.equal(tocScrollTop(toc, 100, 30), 100);
  assert.equal(tocScrollTop({ ...toc, scrollTop: 0 }, 0, 30), null);
});

test('tocScrollTop non fa nulla senza scorrimento proprio o con valori non validi', () => {
  assert.equal(tocScrollTop({ scrollTop: 0, clientHeight: 900, scrollHeight: 900, overflowY: 'auto' }, 500, 20), null);
  assert.equal(tocScrollTop({ scrollTop: 0, clientHeight: 300, scrollHeight: 900, overflowY: 'visible' }, 500, 20), null);
  assert.equal(tocScrollTop({ scrollTop: 0, clientHeight: 300, scrollHeight: 900, overflowY: 'static' }, 500, 20), null);
  assert.equal(tocScrollTop(null, 500, 20), null);
  assert.equal(tocScrollTop({ clientHeight: 300, overflowY: 'auto' }, 500, 20), null);
});
