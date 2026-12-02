import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MODELS,
  VARIANTS,
  DEFAULT_VARIANT,
  generationParams,
  buildGenerateArgs,
  generateFromIds,
  tokenizeText,
  TRANSFORMERS_VERSION,
  TRANSFORMERS_URL,
  samplingParams,
  buildSampleArgs,
  generateSample,
  sampleNll,
} from '../../site/lib/models.js';
import { meanNll } from '../../site/lib/suspicion.js';

class FakeTensor {
  constructor(type, data, dims) {
    this.type = type;
    this.data = data;
    this.dims = dims;
  }
}

const fakeModule = { Tensor: FakeTensor };

function fakeModel(sequence) {
  return {
    generate: async (args) => ({
      args,
      tolist: () => [sequence],
    }),
  };
}

const PREFIX = Array.from({ length: 32 }, (_, index) => 100 + index);
const GENERATED = Array.from({ length: 32 }, (_, index) => 500 + index);

test('generation params follow SPEC section 6', () => {
  const params = generationParams();
  assert.equal(params.do_sample, false);
  assert.equal(params.num_beams, 1);
  assert.equal(params.max_new_tokens, 32);
  assert.equal(params.eos_token_id, null);
  assert.equal('min_new_tokens' in params, false);
});

test('variants expose fp32 (default, decision D8 renewed) and q8', () => {
  assert.deepEqual(VARIANTS, ['q8', 'fp32']);
  assert.equal(DEFAULT_VARIANT, 'fp32');
});

test('both pythia models are available', () => {
  assert.deepEqual(
    MODELS.map((model) => model.repoId),
    ['Xenova/pythia-70m', 'Xenova/pythia-70m-deduped']
  );
});

test('transformers.js is pinned to an exact 3.x version on jsDelivr', () => {
  assert.match(TRANSFORMERS_VERSION, /^3\.\d+\.\d+$/);
  assert.equal(
    TRANSFORMERS_URL,
    `https://cdn.jsdelivr.net/npm/@huggingface/transformers@${TRANSFORMERS_VERSION}`
  );
});

test('buildGenerateArgs builds int64 tensors of shape [1, 32] with params', () => {
  const args = buildGenerateArgs(PREFIX, FakeTensor);
  assert.ok(args.inputs instanceof FakeTensor);
  assert.ok(args.attention_mask instanceof FakeTensor);
  assert.equal(args.inputs.type, 'int64');
  assert.equal(args.attention_mask.type, 'int64');
  assert.deepEqual(args.inputs.dims, [1, 32]);
  assert.deepEqual(args.attention_mask.dims, [1, 32]);
  assert.deepEqual(Array.from(args.inputs.data, Number), PREFIX);
  assert.ok(Array.from(args.attention_mask.data).every((value) => value === 1n));
  assert.equal(args.do_sample, false);
  assert.equal(args.num_beams, 1);
  assert.equal(args.max_new_tokens, 32);
  assert.equal(args.eos_token_id, null);
});

test('generateFromIds passes tensors to the model and returns the last 32 ids', async () => {
  const seen = [];
  const model = {
    generate: async (args) => {
      seen.push(args);
      return { tolist: () => [[...PREFIX, ...GENERATED]] };
    },
  };
  const generated = await generateFromIds({ model }, PREFIX, fakeModule);
  assert.deepEqual(generated, GENERATED);
  assert.equal(seen.length, 1);
  assert.ok(seen[0].inputs instanceof FakeTensor);
  assert.deepEqual(seen[0].inputs.dims, [1, 32]);
});

test('generateFromIds rejects an output shorter than prefix + 32', async () => {
  const short = [...PREFIX, ...GENERATED.slice(0, 10)];
  await assert.rejects(
    generateFromIds({ model: fakeModel(short) }, PREFIX, fakeModule),
    /attesi 64/
  );
});

test('generateFromIds rejects an output that does not echo the prefix', async () => {
  const shifted = [...GENERATED, ...GENERATED];
  await assert.rejects(
    generateFromIds({ model: fakeModel(shifted) }, PREFIX, fakeModule),
    /prefisso/
  );
});

test('tokenizeText turns free text into plain id numbers', async () => {
  const fakeLoaded = {
    tokenizer: async (text) => ({ input_ids: { data: [5n, 6n, 7n] } }),
  };
  const ids = await tokenizeText(fakeLoaded, 'testo libero');
  assert.deepEqual(ids, [5, 6, 7]);
});

test('sampling params follow the mode C spec (UX 18)', () => {
  const params = samplingParams();
  assert.equal(params.do_sample, true);
  assert.equal(params.top_k, 40);
  assert.equal(params.temperature, 1);
  assert.equal(params.max_new_tokens, 64);
  assert.equal(params.eos_token_id, null);
});

test('buildSampleArgs starts from the document-boundary token 0', () => {
  const args = buildSampleArgs(FakeTensor);
  assert.deepEqual(Array.from(args.inputs.data), [0n]);
  assert.deepEqual(args.inputs.dims, [1, 1]);
  assert.deepEqual(Array.from(args.attention_mask.data), [1n]);
  assert.equal(args.do_sample, true);
});

test('generateSample returns the 64 sampled ids', async () => {
  const ids = Array.from({ length: 64 }, (_, index) => 900 + index);
  const calls = [];
  const model = {
    generate: async (args) => {
      calls.push(args);
      return { tolist: () => [[0, ...ids]] };
    },
  };
  const loaded = { model, tokenizer: { decode: (x) => String(x.length) } };
  const result = await generateSample(loaded, fakeModule);
  assert.deepEqual(result, ids);
  assert.equal(calls.length, 1);
});

test('generateSample rejects outputs that do not echo the start token', async () => {
  const ids = Array.from({ length: 64 }, () => 1);
  const model = { generate: async () => ({ tolist: () => [[5, ...ids]] }) };
  await assert.rejects(() => generateSample({ model }, fakeModule), /fine documento/);
});

test('sampleNll averages the negative log-likelihood of the 64 ids', async () => {
  const vocab = 8;
  const rows = 65;
  const data = new Float32Array(rows * vocab);
  const ids = Array.from({ length: 64 }, (_, index) => index % vocab);
  for (let row = 0; row < rows; row += 1) {
    const target = row < ids.length ? ids[row] : 0;
    data[row * vocab + target] = 20;
  }
  const model = async () => ({ logits: { data, dims: [1, rows, vocab] } });
  const value = await sampleNll({ model }, ids, fakeModule, meanNll);
  assert.ok(value >= 0 && value < 0.001);
});

test('sampleNll evaluates each target with the row that precedes it', async () => {
  const vocab = 8;
  const rows = 65;
  const ids = Array.from({ length: 64 }, (_, index) => index % vocab);
  const buildModel = (shift) => {
    const data = new Float32Array(rows * vocab);
    for (let row = 0; row < rows; row += 1) {
      const target = row - shift >= 0 && row - shift < ids.length ? ids[row - shift] : 0;
      data[row * vocab + target] = 20;
    }
    return async () => ({ logits: { data, dims: [1, rows, vocab] } });
  };
  const correct = await sampleNll({ model: buildModel(0) }, ids, fakeModule, meanNll);
  assert.ok(correct < 0.001);
  const shifted = await sampleNll({ model: buildModel(1) }, ids, fakeModule, meanNll);
  assert.ok(shifted > 10);
});

test('sampleNll rejects logits with too few positions', async () => {
  const data = new Float32Array(8);
  const model = async () => ({ logits: { data, dims: [1, 2, 8] } });
  const ids = Array.from({ length: 64 }, () => 1);
  await assert.rejects(() => sampleNll({ model }, ids, fakeModule, meanNll), /posizioni/);
});
