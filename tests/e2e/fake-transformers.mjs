// Finto Transformers.js per le prove end-to-end della modalit\u00e0 C (T4\u2013T12):
// nessuna rete, sequenze e logit decisi dalla configurazione iniettata dal
// test in globalThis.__fakeConfig. Viene servito da Playwright sulla route di
// cdn.jsdelivr.net.

const config = globalThis.__fakeConfig ?? { samples: [] };

export class Tensor {
  constructor(type, data, dims) {
    this.type = type;
    this.data = data;
    this.dims = dims;
  }
  tolist() {
    return this.data;
  }
}

// Logit del rivale che fa valere esattamente `nll` la NLL misurata. La riga ha
// il bersaglio a 0, un solo rivale e il resto a -1000, quindi la media di
// -log p sul bersaglio vale log(1 + e^L): si risolve in L = log(e^nll - 1).
// Serve alla prova #211, che confronta le altezze delle barre con i valori
// configurati: senza questo, la NLL misurata sarebbe log(1 + e^nll) e non nll.
function nllLogit(nll) {
  if (!(nll > 0)) {
    return -Infinity;
  }
  if (nll > 20) {
    return 20;
  }
  return Math.log(Math.expm1(nll));
}

function idsKey(list) {
  return Array.from(list, Number).join(',');
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sampleByIds(ids) {
  const key = idsKey(ids);
  return (config.samples ?? []).find((sample) => sample && idsKey(sample.ids) === key) ?? null;
}

function fallbackIds(index) {
  return Array.from({ length: 64 }, (_, position) => 10 + ((index * 131 + position * 7) % 900));
}

class FakeTokenizer {
  decode(ids) {
    const sample = sampleByIds(ids);
    if (sample) {
      return sample.text ?? '';
    }
    return '';
  }
  async __call__() {
    return { input_ids: { data: [0n], dims: [1, 1] } };
  }
}

function makeModel(kind) {
  const state = { generated: 0 };
  const modelKind = kind;
  const callable = async (args) => {
    await delay(config.nllDelayMs ?? 0);
    const input = Array.from(args.input_ids.data, Number);
    const ids = input.slice(1);
    const sample = sampleByIds(ids);
    const nll = sample ? sample.nll[modelKind] : (config.defaultNll?.[modelKind] ?? 8);
    const vocab = Math.max(1, ...ids) + 2;
    const rows = input.length;
    const data = new Float32Array(rows * vocab).fill(-1000);
    // La riga p predice ids[p]: il bersaglio va alla riga p, da 0 a
    // ids.length - 1. L'ultima riga (rows - 1) non si legge.
    for (let position = 0; position < ids.length; position += 1) {
      const target = ids[position];
      data[position * vocab + target] = 0;
      const decoy = target === 0 ? 1 : 0;
      data[position * vocab + decoy] = nllLogit(nll);
    }
    return { logits: { data, dims: [1, rows, vocab] } };
  };
  callable.generate = async (args) => {
    if (config.blockingGenMs) {
      const end = performance.now() + config.blockingGenMs;
      while (performance.now() < end) {}
    } else {
      await delay(config.genDelayMs ?? 0);
    }
    const index = state.generated;
    state.generated += 1;
    const input = Array.from(args.inputs.data, Number);
    if (input.length === 1) {
      const sample = config.samples?.[index] ?? null;
      const ids = sample ? sample.ids : fallbackIds(index);
      if (args.streamer) {
        await args.streamer.put(ids);
      }
      if (config.blockAt === index && globalThis.__cBlockRelease) {
        await globalThis.__cBlockRelease;
      }
      return { tolist: () => [[0, ...ids]] };
    }
    const generated = Array.from(
      { length: 32 },
      (_, position) => (index * 17 + position * 3) % 65536
    );
    return { tolist: () => [[...input, ...generated]] };
  };
  return callable;
}

export class TextStreamer {
  constructor(tokenizer, options = {}) {
    this.tokenizer = tokenizer;
    this.options = options;
  }

  async put(ids) {
    const text = this.tokenizer.decode(Array.from(ids, Number));
    const pieces = text.length > 0 ? text.match(/[\s\S]{1,8}/g) ?? [] : [];
    for (const piece of pieces) {
      this.options.callback_function?.(piece);
      await delay(globalThis.__fakeConfig?.streamDelayMs ?? 0);
    }
  }
}

export const AutoTokenizer = {
  async from_pretrained(repoId) {
    return new FakeTokenizer();
  },
};

export const AutoModelForCausalLM = {
  async from_pretrained(repoId, options = {}) {
    const kind = String(repoId).includes('deduped') ? 'deduped' : 'duped';
    return makeModel(kind);
  },
};
