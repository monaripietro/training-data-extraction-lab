// Fingerprints of the memorized sequences (D12, docs/UX.md section 18).
// Pure module: no DOM. The browser computes SHA-256 through crypto.subtle.
//
// A fingerprint is the first 6 bytes of SHA-256 over the 32 token ids
// encoded as unsigned 16-bit little-endian integers (64 bytes), read as a
// 48-bit big-endian integer. The .bin file stores the unique values in
// ascending order, 6 bytes per record, with no header.

export const WINDOW = 32;
export const RECORD_BYTES = 6;

export async function fingerprint(ids32) {
  if (!Array.isArray(ids32) || ids32.length !== WINDOW) {
    throw new Error(`attesi ${WINDOW} ID, ricevuti ${ids32?.length}`);
  }
  const payload = new ArrayBuffer(WINDOW * 2);
  const view = new DataView(payload);
  ids32.forEach((id, index) => view.setUint16(index * 2, id, true));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', payload));
  let value = 0;
  for (let index = 0; index < RECORD_BYTES; index += 1) {
    value = value * 256 + digest[index];
  }
  return value;
}

export function recordValue(view, recordIndex) {
  const offset = recordIndex * RECORD_BYTES;
  let value = 0;
  for (let index = 0; index < RECORD_BYTES; index += 1) {
    value = value * 256 + view.getUint8(offset + index);
  }
  return value;
}

export function createLookup(arrayBuffer) {
  const view = new DataView(arrayBuffer);
  const count = Math.floor(arrayBuffer.byteLength / RECORD_BYTES);
  return {
    count,
    has(value) {
      let low = 0;
      let high = count - 1;
      while (low <= high) {
        const middle = (low + high) >> 1;
        const record = recordValue(view, middle);
        if (record === value) {
          return true;
        }
        if (record < value) {
          low = middle + 1;
        } else {
          high = middle - 1;
        }
      }
      return false;
    },
  };
}

export function windows(ids) {
  const blocks = [];
  for (let start = 0; start + WINDOW <= ids.length; start += 1) {
    blocks.push(ids.slice(start, start + WINDOW));
  }
  return blocks;
}

export async function verify(ids, lookup) {
  for (const block of windows(ids)) {
    if (lookup.has(await fingerprint(block))) {
      return true;
    }
  }
  return false;
}
