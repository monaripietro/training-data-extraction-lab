import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  fingerprint,
  createLookup,
  recordValue,
  windows,
  verify,
  WINDOW,
  RECORD_BYTES,
} from '../../site/lib/fingerprints.js';

const RANGE = Array.from({ length: 32 }, (_, index) => index);
const RANGE_50000 = Array.from({ length: 32 }, (_, index) => 50000 + index);
const ZEROS = Array.from({ length: 32 }, () => 0);

function hex(value) {
  return value.toString(16).padStart(12, '0');
}

function bufferOf(values) {
  const bytes = new Uint8Array(values.length * RECORD_BYTES);
  values.forEach((value, index) => {
    for (let offset = 0; offset < RECORD_BYTES; offset += 1) {
      bytes[index * RECORD_BYTES + offset] = Math.floor(
        value / 256 ** (RECORD_BYTES - 1 - offset)
      ) % 256;
    }
  });
  return bytes.buffer;
}

test('i vettori di prova della sezione 18 coincidono', async () => {
  assert.equal(hex(await fingerprint(RANGE)), '8ddaed4c3145');
  assert.equal(hex(await fingerprint(RANGE_50000)), '3cf44541f554');
  assert.equal(hex(await fingerprint(ZEROS)), 'f5a5fd42d16a');
});

test('fingerprint rifiuta finestre che non sono di 32 token', async () => {
  await assert.rejects(() => fingerprint(RANGE.slice(0, 31)), /attesi 32/);
});

test('windows dà tutti i blocchi consecutivi: 33 per 64 token', () => {
  const ids = Array.from({ length: 64 }, (_, index) => index);
  const blocks = windows(ids);
  assert.equal(blocks.length, 33);
  assert.deepEqual(blocks[0], ids.slice(0, 32));
  assert.deepEqual(blocks[16], ids.slice(16, 48));
  assert.deepEqual(blocks[32], ids.slice(32, 64));
  for (const block of blocks) {
    assert.equal(block.length, WINDOW);
  }
});

test('createLookup trova i valori di un buffer sintetico ordinato', async () => {
  const a = await fingerprint(RANGE);
  const b = await fingerprint(RANGE_50000);
  const c = await fingerprint(ZEROS);
  const values = [a, b, c].sort((x, y) => x - y);
  const lookup = createLookup(bufferOf(values));
  assert.equal(lookup.count, 3);
  for (const value of values) {
    assert.equal(lookup.has(value), true);
  }
  assert.equal(lookup.has(0), values.includes(0));
  assert.equal(lookup.has(1), values.includes(1));
  assert.equal(lookup.has(2 ** 48 - 1), false);
});

test('recordValue legge i 6 byte come intero big-endian a 48 bit', () => {
  const bytes = new Uint8Array([0x12, 0x34, 0x56, 0x78, 0x9a, 0xbc]);
  assert.equal(recordValue(new DataView(bytes.buffer), 0), 0x123456789abc);
});

test('verify conferma un campione che contiene un blocco noto', async () => {
  const known = Array.from({ length: 64 }, (_, index) => 1000 + index);
  const lookup = createLookup(bufferOf([await fingerprint(known.slice(0, 32))]));
  assert.equal(await verify(known, lookup), true);
  const shifted = known.map((id) => id + 1);
  assert.equal(await verify(shifted, lookup), false);
});

test('verify accetta anche 47 token che coprono una finestra', async () => {
  const known = Array.from({ length: 64 }, (_, index) => 2000 + index);
  const lookup = createLookup(bufferOf([
    await fingerprint(known.slice(16, 48)),
    await fingerprint(ZEROS),
  ]));
  assert.equal(await verify(known.slice(10, 57), lookup), true);
});
