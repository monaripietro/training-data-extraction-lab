import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  defaultVariant,
  trainerToolsHidden,
  advancedModeEnabled,
} from '../../site/lib/ui.js';

test('the advanced tools are hidden unless the advanced mode is active', () => {
  assert.equal(trainerToolsHidden(true), false);
  assert.equal(trainerToolsHidden(false), true);
});

test('advancedModeEnabled accepts avanzata and formatore', () => {
  assert.equal(advancedModeEnabled(''), false);
  assert.equal(advancedModeEnabled('?formatore'), true);
  assert.equal(advancedModeEnabled('?avanzata'), true);
  assert.equal(advancedModeEnabled('?x=1&avanzata'), true);
  assert.equal(advancedModeEnabled('?avanzata=0'), true);
  assert.equal(advancedModeEnabled('?formazione'), false);
});

test('la variante predefinita dipende dallo schermo (D9)', () => {
  assert.equal(defaultVariant(true), 'q8');
  assert.equal(defaultVariant(false), 'fp32');
});
