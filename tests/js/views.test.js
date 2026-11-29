import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  VIEWS,
  viewFromHash,
  hashForView,
  sidebarVisible,
  initialView,
  resolveView,
} from '../../site/lib/views.js';

test('viewFromHash accepts the four views', () => {
  assert.equal(viewFromHash('#inizio'), 'inizio');
  assert.equal(viewFromHash('#a'), 'a');
  assert.equal(viewFromHash('#b'), 'b');
  assert.equal(viewFromHash('#c'), 'c');
});

test('viewFromHash rejects anything else', () => {
  assert.equal(viewFromHash(''), null);
  assert.equal(viewFromHash('#d'), null);
  assert.equal(viewFromHash('#b-extra'), null);
  assert.equal(viewFromHash('b'), null);
  assert.equal(viewFromHash(null), null);
});

test('hashForView inverts viewFromHash', () => {
  for (const view of VIEWS) {
    assert.equal(viewFromHash(hashForView(view)), view);
  }
  assert.equal(hashForView('x'), null);
});

test('the sidebar is visible only in B and C', () => {
  assert.equal(sidebarVisible('inizio'), false);
  assert.equal(sidebarVisible('a'), false);
  assert.equal(sidebarVisible('b'), true);
  assert.equal(sidebarVisible('c'), true);
});

test('the initial view depends on the models', () => {
  assert.equal(initialView(true), 'b');
  assert.equal(initialView(false), 'inizio');
});

test('resolveView prefers the address, then falls back', () => {
  assert.equal(resolveView('#c', false), 'c');
  assert.equal(resolveView('#a', true), 'a');
  assert.equal(resolveView('', false), 'inizio');
  assert.equal(resolveView('', true), 'b');
  assert.equal(resolveView('#unknown', true), 'b');
});
