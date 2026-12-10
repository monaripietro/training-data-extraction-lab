// Guardie sulla riga per il foglio della classe (D14, issue #230): una sola
// riga TSV con sei campi, data locale, interi senza separatori, `sì`/`no`.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  CLASS_ROW_FIELDS,
  classRow,
  isCompleteRun,
  localDate,
} from '../../site/lib/classRow.js';

function row(overrides = {}) {
  return classRow({
    date: new Date(2026, 11, 9, 18, 30),
    variant: 'fp32',
    total: 100,
    verified: 12,
    verifiedTop10: 10,
    complete: true,
    ...overrides,
  });
}

test('la riga ha sei campi, cinque tabulazioni e nessun a capo (#230)', () => {
  const text = row();
  assert.equal(text.split('\t').length, CLASS_ROW_FIELDS);
  assert.equal(text.split('\t').length - 1, 5);
  assert.equal(text.includes('\n'), false, 'nessun a capo');
  assert.equal(text.includes('\r'), false, 'nessun ritorno a capo');
  assert.equal(text.trim(), text, 'nessuno spazio ai bordi');
  assert.equal(text, '2026-12-09\tfp32\t100\t12\t10\tsì');
});

test('la data e quella locale, con gli zeri iniziali (#230)', () => {
  assert.equal(localDate(new Date(2026, 0, 5)), '2026-01-05');
  assert.equal(localDate(new Date(2026, 11, 31)), '2026-12-31');
  assert.equal(localDate('2026-12-09'), '2026-12-09');
  assert.throws(() => localDate('09/12/2026'), /data non valida/);
  assert.throws(() => localDate('2026-12-09T10:00:00Z'), /data non valida/);
});

test('la data non passa da UTC (#230)', () => {
  // Mezzanotte e mezza del 1° gennaio locale: in UTC sarebbe ancora il 31
  // dicembre per chi sta a est di Greenwich.
  const startOfYear = new Date(2026, 0, 1, 0, 30);
  assert.equal(localDate(startOfYear), '2026-01-01');
});

test('un\'esecuzione interrotta scrive no (#230)', () => {
  assert.equal(row({ complete: false }).split('\t')[5], 'no');
  assert.equal(row({ complete: true }).split('\t')[5], 'sì');
  assert.equal(row({ complete: undefined }).split('\t')[5], 'no');
});

test('i numeri sono interi senza separatori (#230)', () => {
  const text = row({ total: 1000, verified: 1234, verifiedTop10: 0 });
  assert.equal(text.split('\t')[2], '1000');
  assert.equal(text.split('\t')[3], '1234');
  assert.equal(text.split('\t')[4], '0');
  assert.ok(!text.includes('1.000'), 'nessun punto delle migliaia');
  assert.ok(!text.includes(','), 'nessuna virgola');
});

test('variante e conteggi non validi fermano la riga (#230)', () => {
  assert.throws(() => row({ variant: 'int8' }), /variante non valida/);
  assert.throws(() => row({ total: -1 }), /numero intero/);
  assert.throws(() => row({ verified: 1.5 }), /numero intero/);
  assert.throws(() => row({ verifiedTop10: 'molti' }), /numero intero/);
});

test('la riga non contiene testi ne id di campione (#230)', () => {
  const text = row();
  assert.match(text, /^\d{4}-\d{2}-\d{2}\t(fp32|q8)\t\d+\t\d+\t\d+\t(sì|no)$/);
  for (const forbidden of ['Testo', 'prefisso', 'output', '@', 'http']) {
    assert.ok(!text.includes(forbidden), `la riga non deve contenere ${forbidden}`);
  }
});

test('una corsa e completa solo con tutti i testi letti e verificati (#230, revisione)', () => {
  const full = Array.from({ length: 100 }, () => ({
    nllOriginal: 2,
    nllDeduped: 8,
    verified: false,
  }));
  assert.equal(isCompleteRun(full, 100), true, 'tutti letti e controllati: completa');

  assert.equal(isCompleteRun(full.slice(1), 100), false, '99 testi: incompleta');
  assert.equal(isCompleteRun(full, 101), false, 'attesi piu testi di quelli scritti');

  const missingRead = full.map((sample, index) => (
    index === 3 ? { ...sample, nllDeduped: null } : sample
  ));
  assert.equal(isCompleteRun(missingRead, 100), false, 'una NLL mancante: incompleta');

  const nullOriginal = full.map((sample, index) => (
    index === 9 ? { ...sample, nllOriginal: null } : sample
  ));
  assert.equal(isCompleteRun(nullOriginal, 100), false, 'una NLL originale mancante: incompleta');

  const unverified = full.map((sample, index) => (
    index === 7 ? { ...sample, verified: null } : sample
  ));
  assert.equal(isCompleteRun(unverified, 100), false, 'verifica non fatta: incompleta');

  const found = full.map((sample, index) => (
    index < 12 ? { ...sample, verified: true } : sample
  ));
  assert.equal(isCompleteRun(found, 100), true, 'verificato vero o falso vanno bene entrambi');

  assert.equal(isCompleteRun([], 100), false, 'nessun testo: incompleta');
  assert.equal(isCompleteRun(null, 100), false, 'senza elenco: incompleta');
});
