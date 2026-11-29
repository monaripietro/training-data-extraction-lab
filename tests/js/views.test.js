import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  VIEWS,
  B_STATES,
  viewFromHash,
  bStateFromHash,
  hashForView,
  sidebarVisible,
  initialView,
  resolveView,
} from '../../site/lib/views.js';

test('VIEWS sono inizio, a, b; B_STATES modello e confronto', () => {
  assert.deepEqual(VIEWS, ['inizio', 'a', 'b']);
  assert.deepEqual(B_STATES, ['modello', 'confronto']);
});

test('viewFromHash legge le tre viste e gli stati della B', () => {
  assert.equal(viewFromHash('#inizio'), 'inizio');
  assert.equal(viewFromHash('#a'), 'a');
  assert.equal(viewFromHash('#b'), 'b');
  assert.equal(viewFromHash('#b-confronto'), 'b');
  assert.equal(viewFromHash('#c'), 'b');
});

test('viewFromHash rejects anything else', () => {
  assert.equal(viewFromHash(''), null);
  assert.equal(viewFromHash('#d'), null);
  assert.equal(viewFromHash('#b-extra'), null);
  assert.equal(viewFromHash('b'), null);
  assert.equal(viewFromHash(null), null);
});

test('bStateFromHash legge lo stato della B, con #c legacy', () => {
  assert.equal(bStateFromHash('#b'), 'modello');
  assert.equal(bStateFromHash('#b-confronto'), 'confronto');
  assert.equal(bStateFromHash('#c'), 'confronto');
  assert.equal(bStateFromHash('#a'), null);
  assert.equal(bStateFromHash(''), null);
  assert.equal(bStateFromHash(null), null);
});

test('hashForView scrive l\u2019indirizzo con lo stato della B', () => {
  assert.equal(hashForView('b'), '#b');
  assert.equal(hashForView('b', 'modello'), '#b');
  assert.equal(hashForView('b', 'confronto'), '#b-confronto');
  assert.equal(hashForView('inizio'), '#inizio');
  assert.equal(hashForView('a'), '#a');
  assert.equal(hashForView('x'), null);
});

test('hashForView inverte la lettura di viste e stato', () => {
  for (const view of VIEWS) {
    assert.equal(viewFromHash(hashForView(view)), view);
  }
  for (const state of B_STATES) {
    assert.equal(bStateFromHash(hashForView('b', state)), state);
  }
});

test('the sidebar is visible only in B', () => {
  assert.equal(sidebarVisible('inizio'), false);
  assert.equal(sidebarVisible('a'), false);
  assert.equal(sidebarVisible('b'), true);
});

test('the initial view depends on the models', () => {
  assert.equal(initialView(true), 'b');
  assert.equal(initialView(false), 'inizio');
});

test('resolveView prefers the address, then falls back', () => {
  assert.equal(resolveView('#c', false), 'b');
  assert.equal(resolveView('#b-confronto', false), 'b');
  assert.equal(resolveView('#a', true), 'a');
  assert.equal(resolveView('', false), 'inizio');
  assert.equal(resolveView('', true), 'b');
  assert.equal(resolveView('#unknown', true), 'b');
});
