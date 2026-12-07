// Suspicion ranking of the generated samples (D13, Carlini et al. 2021).
// Pure module: no DOM, no model. The score compares the mean negative
// log-likelihood of a sample under the model trained on the original data
// with the same measure under its deduplicated twin: a lower ratio means
// the original model is more confident on this sample than its twin, so
// the sample is more likely to be a memorized fragment.

export const GENERATED_TOKENS = 64;

function logSoftmaxAt(logits, target) {
  let max = -Infinity;
  for (let index = 0; index < logits.length; index += 1) {
    if (logits[index] > max) {
      max = logits[index];
    }
  }
  let sum = 0;
  for (let index = 0; index < logits.length; index += 1) {
    sum += Math.exp(logits[index] - max);
  }
  return logits[target] - max - Math.log(sum);
}

export function meanNll(logits, targets) {
  if (!logits || typeof logits.length !== 'number' || !Array.isArray(targets)) {
    throw new Error('servono i logit e i bersagli come elenchi');
  }
  if (logits.length !== targets.length) {
    throw new Error(`attesi ${logits.length} bersagli, ricevuti ${targets.length}`);
  }
  if (logits.length === 0) {
    throw new Error('nessun token da misurare');
  }
  let total = 0;
  for (let index = 0; index < logits.length; index += 1) {
    total -= logSoftmaxAt(logits[index], targets[index]);
  }
  return total / logits.length;
}

export function logPpl(meanNllValue) {
  return meanNllValue;
}

export function suspicionScore(logPplOriginal, logPplDeduped) {
  if (logPplDeduped <= 0) {
    throw new Error('la perplessit\u00e0 del gemello deduplicato deve essere positiva');
  }
  return logPplOriginal / logPplDeduped;
}

export function rank(samples) {
  return [...samples].sort((a, b) => {
    if (a.score === b.score) {
      return a.index - b.index;
    }
    return a.score - b.score;
  });
}

export function perplexity(meanNllValue) {
  return Math.exp(meanNllValue);
}

function groupThousands(intPart) {
  return intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function formatPpl(value) {
  if (!Number.isFinite(value)) {
    return '\u2014';
  }
  const rounded = Math.round(value * 10) / 10;
  const [int, dec] = rounded.toFixed(1).split('.');
  const grouped = groupThousands(int);
  return dec === '0' ? grouped : `${grouped},${dec}`;
}

export function formatRatio(value) {
  return value.toFixed(2).replace('.', ',');
}

export function positionLabel(position) {
  return `${position + 1}\u00b0`;
}

export function resultSentence(total, verified, topVerified) {
  const verifiedText = verified === 0
    ? 'nessuno \u00e8 un pezzo'
    : verified === 1
      ? '1 \u00e8 un pezzo'
      : `${verified} sono pezzi`;
  const topText = topVerified === 0
    ? 'nessuno tra'
    : `${topVerified} tra`;
  return `Su ${total} testi, ${verifiedText} dei dati di addestramento; ${topText} i 10 pi\u00f9 sospetti.`;
}
