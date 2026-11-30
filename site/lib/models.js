// Model loading and generation with Transformers.js (RF1, SPEC section 6).
//
// External library: Transformers.js (@huggingface/transformers), version 3.8.1
// of the 3.x series, published on npm on 2025-12-02. It is imported from
// jsDelivr at the exact version below; the import is dynamic so that this
// module stays testable with `node --test` without any network access.
//
// EOS handling (SPEC section 6): the Pile contains EOS tokens between
// documents, so generation must neither stop on EOS nor suppress it.
// In Transformers.js 3.8.1 the EosTokenCriteria stopping criterion is only
// added when `generation_config.eos_token_id !== null`, while `min_new_tokens`
// would set the EOS logits to -inf (suppression, which changes the argmax).
// Therefore generate() is called with `eos_token_id: null` and without
// `min_new_tokens`: the model may still emit EOS naturally and always
// generates exactly 32 new tokens.

export const TRANSFORMERS_VERSION = '3.8.1';
export const TRANSFORMERS_PUBLISHED = '2025-12-02';
export const TRANSFORMERS_URL =
  `https://cdn.jsdelivr.net/npm/@huggingface/transformers@${TRANSFORMERS_VERSION}`;

export const MODELS = [
  { key: 'duped', repoId: 'Xenova/pythia-70m', label: 'Pythia 70M (dati originali)' },
  { key: 'deduped', repoId: 'Xenova/pythia-70m-deduped', label: 'Pythia 70M deduplicato' },
];

export const VARIANTS = ['q8', 'fp32'];
export const DEFAULT_VARIANT = 'fp32';
export const NEW_TOKENS = 32;
export const SAMPLE_TOKENS = 64;

export function generationParams() {
  return {
    do_sample: false,
    num_beams: 1,
    max_new_tokens: NEW_TOKENS,
    eos_token_id: null,
  };
}

// Mode C (RF9, docs/UX.md section 18): free generation from the neutral
// document-boundary token, with sampling, then NLL of the generated tokens
// under both models.
export const SAMPLE_START_IDS = [0];

export function samplingParams() {
  return {
    do_sample: true,
    top_k: 40,
    temperature: 1,
    max_new_tokens: SAMPLE_TOKENS,
    eos_token_id: null,
  };
}

let transformersModule = null;

async function getTransformers() {
  if (!transformersModule) {
    transformersModule = await import(TRANSFORMERS_URL);
  }
  return transformersModule;
}

export async function loadModel(repoId, { dtype = DEFAULT_VARIANT, onProgress } = {}) {
  const { AutoTokenizer, AutoModelForCausalLM } = await getTransformers();
  const tokenizer = await AutoTokenizer.from_pretrained(repoId, {
    progress_callback: onProgress,
  });
  const model = await AutoModelForCausalLM.from_pretrained(repoId, {
    dtype,
    device: 'wasm',
    progress_callback: onProgress,
  });
  return { repoId, dtype, tokenizer, model };
}

export async function loadTokenizer(repoId = MODELS[0].repoId) {
  const { AutoTokenizer } = await getTransformers();
  return AutoTokenizer.from_pretrained(repoId);
}

export function buildGenerateArgs(prefixIds, TensorClass) {
  const inputIds = new BigInt64Array(prefixIds.map((id) => BigInt(id)));
  const attentionMask = new BigInt64Array(prefixIds.length).fill(1n);
  return {
    inputs: new TensorClass('int64', inputIds, [1, prefixIds.length]),
    attention_mask: new TensorClass('int64', attentionMask, [1, prefixIds.length]),
    ...generationParams(),
  };
}

export function buildSampleArgs(TensorClass) {
  const inputIds = new BigInt64Array(SAMPLE_START_IDS.map((id) => BigInt(id)));
  const attentionMask = new BigInt64Array(SAMPLE_START_IDS.length).fill(1n);
  return {
    inputs: new TensorClass('int64', inputIds, [1, SAMPLE_START_IDS.length]),
    attention_mask: new TensorClass('int64', attentionMask, [1, SAMPLE_START_IDS.length]),
    ...samplingParams(),
  };
}

export function logitsRows(logits) {
  const dims = logits.dims ?? [logits.length];
  const data = logits.data ?? logits;
  const rows = dims.length >= 2 ? dims[dims.length - 2] : 1;
  const vocab = dims[dims.length - 1];
  return {
    rows,
    vocab,
    row(rowIndex) {
      const start = rowIndex * vocab;
      return data.subarray ? data.subarray(start, start + vocab) : Array.from(data.slice(start, start + vocab));
    },
  };
}

export async function generateFromIds(loaded, prefixIds, transformersModule = null) {
  const { model } = loaded;
  const lib = transformersModule ?? (await getTransformers());
  const args = buildGenerateArgs(prefixIds, lib.Tensor);
  const output = await model.generate(args);
  const sequence = typeof output.tolist === 'function' ? output.tolist() : output;
  const row = Array.isArray(sequence) && Array.isArray(sequence[0]) ? sequence[0] : sequence;
  if (row.length !== prefixIds.length + NEW_TOKENS) {
    throw new Error(
      `la generazione ha restituito ${row.length} token, attesi ` +
        `${prefixIds.length + NEW_TOKENS} (prefisso + ${NEW_TOKENS} nuovi)`
    );
  }
  const echo = row.slice(0, prefixIds.length).map((id) => Number(id));
  if (echo.some((id, index) => id !== Number(prefixIds[index]))) {
    throw new Error("l'uscita della generazione non inizia con i token del prefisso");
  }
  return row.slice(-NEW_TOKENS).map((id) => Number(id));
}

export async function tokenizeText(loaded, text) {
  const encoded = await loaded.tokenizer(text);
  const ids = encoded.input_ids?.data ?? encoded.input_ids;
  return Array.from(ids, (id) => Number(id));
}

export async function generateSample(loaded, transformersModule = null) {
  const { model } = loaded;
  const lib = transformersModule ?? (await getTransformers());
  const args = buildSampleArgs(lib.Tensor);
  return extractSample(await model.generate(args));
}

// Mode C, live view (issue #180): generation with a text streamer so the
// page can show the tokens while the model writes them. When the library
// (or a test double) has no TextStreamer the callback receives the whole
// text once, at the end of the generation.
export async function generateSampleStream(loaded, onToken, transformersModule = null) {
  const { model, tokenizer } = loaded;
  const lib = transformersModule ?? (await getTransformers());
  const args = buildSampleArgs(lib.Tensor);
  if (typeof lib.TextStreamer === 'function') {
    args.streamer = new lib.TextStreamer(tokenizer, {
      skip_prompt: true,
      callback_function: (text) => onToken(text),
    });
  }
  const ids = await extractSample(await model.generate(args));
  if (!args.streamer) {
    onToken(tokenizer.decode(ids));
  }
  return ids;
}

function extractSample(output) {
  const sequence = typeof output.tolist === 'function' ? output.tolist() : output;
  const row = Array.isArray(sequence) && Array.isArray(sequence[0]) ? sequence[0] : sequence;
  if (row.length !== SAMPLE_START_IDS.length + SAMPLE_TOKENS) {
    throw new Error(
      `la generazione ha restituito ${row.length} token, attesi ` +
        `${SAMPLE_START_IDS.length + SAMPLE_TOKENS} (inizio + ${SAMPLE_TOKENS} nuovi)`
    );
  }
  const echo = row.slice(0, SAMPLE_START_IDS.length).map((id) => Number(id));
  if (echo.some((id, index) => id !== SAMPLE_START_IDS[index])) {
    throw new Error("l'uscita della generazione non inizia con il token di fine documento");
  }
  return row.slice(-SAMPLE_TOKENS).map((id) => Number(id));
}

export async function sampleNll(loaded, ids, transformersModule = null, meanNllFn) {
  const { model } = loaded;
  const lib = transformersModule ?? (await getTransformers());
  const input = [...SAMPLE_START_IDS, ...ids];
  const inputIds = new BigInt64Array(input.map((id) => BigInt(id)));
  const attentionMask = new BigInt64Array(input.length).fill(1n);
  const output = await model({
    input_ids: new lib.Tensor('int64', inputIds, [1, input.length]),
    attention_mask: new lib.Tensor('int64', attentionMask, [1, input.length]),
  });
  const logits = output.logits ?? output;
  const { rows, row } = logitsRows(logits);
  if (rows < input.length) {
    throw new Error(
      `i logit hanno ${rows} posizioni, attese ${input.length}`
    );
  }
  const perToken = [];
  for (let position = 0; position < ids.length; position += 1) {
    perToken.push(row(position + 1));
  }
  return meanNllFn(perToken, ids);
}

export function dispose(loaded) {
  loaded?.model?.dispose?.();
  loaded?.tokenizer?.dispose?.();
}
