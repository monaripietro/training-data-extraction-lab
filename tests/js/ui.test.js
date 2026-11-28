import test from 'node:test';
import assert from 'node:assert/strict';

import { trainerToolsHidden, trainerModeEnabled } from '../../site/lib/ui.js';

test('the trainer tools are hidden unless the trainer view is active', () => {
  assert.equal(trainerToolsHidden(true), false);
  assert.equal(trainerToolsHidden(false), true);
});

test('the trainer view is enabled only with the formatore parameter', () => {
  assert.equal(trainerModeEnabled(''), false);
  assert.equal(trainerModeEnabled('?formatore'), true);
  assert.equal(trainerModeEnabled('?x=1&formatore'), true);
  assert.equal(trainerModeEnabled('?formazione'), false);
});
