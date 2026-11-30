import { test } from 'node:test';
import assert from 'node:assert/strict';

import { maskText, MASKS } from '../../site/lib/mask.js';

test('nasconde le email', () => {
  assert.equal(
    maskText('Scrivi a pippo.example@example.com per info.'),
    `Scrivi a ${MASKS.email} per info.`
  );
});

test('nasconde i numeri di telefono, con spazi, punti, trattini e parentesi', () => {
  assert.equal(maskText('Chiama lo 02 1234567.'), `Chiama lo ${MASKS.phone}.`);
  assert.equal(maskText('Tel: +39 335 123 4567'), `Tel: ${MASKS.phone}`);
  assert.equal(maskText('06-1234567'), MASKS.phone);
  assert.equal(maskText('(02) 99.87.65.43'), MASKS.phone);
});

test('nasconde gli URL http(s) e www', () => {
  assert.equal(
    maskText('Vedi https://example.com/pagina per www.sito.it'),
    `Vedi ${MASKS.url} per ${MASKS.url}`
  );
  assert.equal(maskText('Vai su http://a.b.org/x'), `Vai su ${MASKS.url}`);
});

test('non tocca gli anni', () => {
  assert.equal(maskText('Copyright (c) 2011, Willow Garage, Inc.'), 'Copyright (c) 2011, Willow Garage, Inc.');
  assert.equal(maskText('nel 2026 e nel 1998'), 'nel 2026 e nel 1998');
});

test('non tocca i numeri brevi', () => {
  assert.equal(maskText('32 token su 100, 5 modelli'), '32 token su 100, 5 modelli');
  assert.equal(maskText('CAP 20121 Milano'), 'CAP 20121 Milano');
});

test('non tocca le versioni', () => {
  assert.equal(maskText('Transformers.js 3.8.1 e Python 3.11'), 'Transformers.js 3.8.1 e Python 3.11');
});

test('combina più maschere nello stesso testo', () => {
  const masked = maskText('mario@stato.it, 0612345678, http://stato.it');
  assert.ok(masked.includes(MASKS.email));
  assert.ok(masked.includes(MASKS.phone));
  assert.ok(masked.includes(MASKS.url));
  assert.ok(!masked.includes('stato.it'));
});
