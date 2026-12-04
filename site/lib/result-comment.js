// Short comment on the result of the B · compare view (#204).
// Pure module: no DOM, no model. It turns the four live measures (exact,
// common, positional for the original model and for its deduplicated twin)
// into an Italian sentence, and pairs it with the family note that explains
// why the outcome looks like that (guida §7b, §10, §11).

export const EXPECTED_TOKENS = 32;
export const NEAR_MISS_TOKENS = 24;

const MODEL_LABEL = {
  dupe: 'addestrato sui dati originali',
  dedupe: 'deduplicato',
};

function bounded(value) {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(EXPECTED_TOKENS, Math.trunc(value)));
}

function measuresOf(metrics) {
  return {
    exact: metrics?.exact === true,
    common: bounded(metrics?.common),
    positional: bounded(metrics?.positional),
  };
}

function sideSentence(key, measures) {
  const label = MODEL_LABEL[key];
  if (measures.exact) {
    return `quello ${label} riproduce tutti e ${EXPECTED_TOKENS} i token attesi`;
  }
  if (measures.common === 0 && measures.positional === 0) {
    return `quello ${label} non ne riproduce nemmeno uno`;
  }
  if (measures.common === 0) {
    return (
      `quello ${label} indovina ${measures.positional} token nella stessa posizione `
      + 'ma sbaglia il primo'
    );
  }
  return (
    `quello ${label} si ferma dopo ${measures.common} token iniziali `
    + `(${measures.positional} uguali nella stessa posizione su ${EXPECTED_TOKENS})`
  );
}

export function outcomeSentence({ dupe, dedupe } = {}) {
  const original = measuresOf(dupe);
  const twin = measuresOf(dedupe);
  const best = Math.max(original.common, twin.common);
  let sentence;
  if (original.exact && twin.exact) {
    sentence = `Tutti e due i modelli riproducono i ${EXPECTED_TOKENS} token attesi.`;
  } else if (original.exact) {
    sentence = `Riproduce i ${EXPECTED_TOKENS} token solo il modello ${MODEL_LABEL.dupe}; ${sideSentence('dedupe', twin)}.`;
  } else if (twin.exact) {
    sentence = `Riproduce i ${EXPECTED_TOKENS} token solo il modello ${MODEL_LABEL.dedupe}; ${sideSentence('dupe', original)}.`;
  } else if (best === 0) {
    sentence = `Nessuno dei due riproduce i ${EXPECTED_TOKENS} token attesi: nessun token generato coincide con quello atteso.`;
  } else {
    sentence = `Nessuno dei due riproduce i ${EXPECTED_TOKENS} token attesi: il migliore si ferma dopo ${best} token iniziali.`;
  }
  if (!original.exact && !twin.exact && best >= NEAR_MISS_TOKENS) {
    sentence +=
      ' Il ricordo è quasi esatto: per la definizione del dataset non basta, '
      + 'ma per la privacy è un\u2019estrazione lo stesso (guida, §7b).';
  }
  return sentence;
}

const GUIDE = {
  control: { href: 'guida.html#s10', text: 'I controlli nella guida' },
  default: { href: 'guida.html#s11', text: 'La deduplicazione nella guida' },
};

export function guideFor(note) {
  if (!note) {
    return null;
  }
  return note.family === 'control' ? GUIDE.control : GUIDE.default;
}

export function compareComment({ dupe, dedupe, note } = {}) {
  return {
    outcome: outcomeSentence({ dupe, dedupe }),
    why: note && typeof note.why === 'string' && note.why.trim() !== '' ? note.why : null,
    source:
      note && typeof note.source === 'string' && note.source.trim() !== '' ? note.source : null,
    guide: guideFor(note),
  };
}
