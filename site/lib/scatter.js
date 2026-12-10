// Geometria del grafico del risultato della modalita C (issue #181, rifatta
// nell'issue #228): modulo puro, niente DOM.
//
// Ogni testo diventa un punto: sull'asse orizzontale la perplessita del gemello
// deduplicato, su quello verticale la perplessita del modello originale, tutte
// e due sulla scala unica di `nllScale.js` (logaritmo della NLL normalizzato) e
// con la **stessa** scala sui due assi. L'area del grafico e quadrata, quindi
// un rapporto costante fra i due modelli e una retta a 45 gradi: parallela alla
// diagonale \u00abstessa sicurezza\u00bb, che e il criterio con cui la striscia ordina.
//
// Le tacche sono calcolate in perplessita, che e l'unita che si legge nei
// numeri; le posizioni no, quelle sono logaritmiche.

import { logNllPosition, logNllRange } from './nllScale.js';

// Tacche per asse del grafico: quattro, cosi le scritte restano leggibili
// senza sovrapporsi (#228, revisione). Sotto le quattro tacche la distanza
// minima fra le scritte non si tocca.
const TICK_LIMIT = 4;

// Distanza minima fra due tacche, in unita del disegno: sotto questa misura le
// scritte di due tacche vicine si toccherebbero. Una scritta come \u00ab10.000\u00bb,
// con quindici unita' di carattere, e' larga quasi cinquanta unita'.
const TICK_MIN_GAP = 42;

// Valori di perplessita leggibili, da 1 in su.
const TICK_VALUES = [
  1, 1.5, 2, 3, 4, 5, 7, 10, 15, 20, 30, 50, 70, 100,
  150, 200, 300, 500, 700, 1000, 2000, 3000, 5000, 10000,
];

// Da 3 a `limit` tacche comprese fra `min` e `max`, in perplessita.
export function perplexityTicks(min, max, limit = 5) {
  const inside = TICK_VALUES.filter((value) => value >= min && value <= max);
  if (inside.length > limit) {
    const step = (inside.length - 1) / (limit - 1);
    const picked = [];
    for (let index = 0; index < limit; index += 1) {
      const value = inside[Math.round(index * step)];
      if (!picked.includes(value)) {
        picked.push(value);
      }
    }
    return picked;
  }
  if (inside.length >= 3) {
    return inside;
  }
  // Troppo pochi valori tondi nell'intervallo: estremi e media geometrica.
  const middle = Math.sqrt(min * max);
  return [...new Set([min, middle, max].map((value) => Number(value.toPrecision(3))))];
}

export function scatterLayout(samples, options = {}) {
  const width = options.width ?? 300;
  const height = options.height ?? 300;
  // Il margine sinistro tiene la scritta dell'asse verticale e i numeri delle
  // tacche, il margine in basso le tacche e il titolo dell'asse orizzontale.
  const pad = { top: 10, right: 12, bottom: 34, left: 50, ...(options.padding ?? {}) };
  const topCount = options.topCount ?? 10;
  const measured = samples.filter(
    (sample) => Number.isFinite(sample.perplexityOriginal)
      && Number.isFinite(sample.perplexityDeduped)
      && sample.perplexityOriginal > 0
      && sample.perplexityDeduped > 0
  );
  const range = logNllRange(
    measured.map((sample) => sample.nllOriginal ?? Math.log(sample.perplexityOriginal)),
    measured.map((sample) => sample.nllDeduped ?? Math.log(sample.perplexityDeduped))
  ) ?? { min: 0, max: 1 };

  // Area quadrata: cosi le due scale sono identiche in pixel e le rette a
  // rapporto costante hanno 45 gradi.
  const availableWidth = width - pad.left - pad.right;
  const availableHeight = height - pad.top - pad.bottom;
  const side = Math.min(availableWidth, availableHeight);
  const left = pad.left + (availableWidth - side) / 2;
  const top = pad.top + (availableHeight - side) / 2;
  const bottom = top + side;
  const right = left + side;

  const positionOf = (nll) => logNllPosition(nll, range);
  const x = (nll) => left + (positionOf(nll) ?? 0) * side;
  const y = (nll) => bottom - (positionOf(nll) ?? 0) * side;
  const nllOf = (sample, kind) => (
    kind === 'original'
      ? sample.nllOriginal ?? Math.log(sample.perplexityOriginal)
      : sample.nllDeduped ?? Math.log(sample.perplexityDeduped)
  );

  const points = measured.map((sample, measuredPosition) => {
    const position = Number.isInteger(sample.position) ? sample.position : measuredPosition;
    return {
      ...sample,
      position,
      cx: x(nllOf(sample, 'deduped')),
      cy: y(nllOf(sample, 'original')),
      top: position < topCount,
    };
  });

  // L'intervallo di `t` vale ln(NLL): la perplessita e exp(NLL) = exp(exp(t)).
  // Senza il secondo esponenziale si passerebbero alla scelta delle tacche due
  // NLL spacciate per perplessita, e le tacche basse finirebbero fuori area
  // schiacciate sul bordo (#228, revisione).
  const perplexityMin = Math.exp(Math.exp(range.min));
  const perplexityMax = Math.exp(Math.exp(range.max));
  const candidates = perplexityTicks(perplexityMin, perplexityMax, TICK_LIMIT).map((value) => ({
    value,
    cx: left + (logNllPosition(Math.log(value), range) ?? 0) * side,
    cy: bottom - (logNllPosition(Math.log(value), range) ?? 0) * side,
  }));
  // Con intervalli molto larghi due tacche possono cadere quasi sullo stesso
  // pixel: si tengono quelle abbastanza distanti, senza scendere sotto le tre.
  const ticks = [];
  for (const tick of candidates) {
    const previous = ticks[ticks.length - 1];
    if (!previous || tick.cx - previous.cx >= TICK_MIN_GAP) {
      ticks.push(tick);
    }
  }
  if (ticks.length < 3) {
    ticks.length = 0;
    ticks.push(...candidates);
  }

  // Soglia dei piu sospetti: retta parallela alla diagonale per il punto del
  // decimo testo ordinato. I primi dieci stanno sotto o su quella retta.
  const tenth = points.find((point) => point.position === topCount - 1) ?? null;
  const threshold = tenth ? clipLine(tenth.cx, tenth.cy, { left, right, top, bottom }) : null;

  return {
    width,
    height,
    min: perplexityMin,
    max: perplexityMax,
    plot: { left, right, top, bottom },
    points,
    ticks,
    diagonal: { x1: left, y1: bottom, x2: right, y2: top },
    threshold: threshold
      ? { ...threshold, x: tenth.cx, y: tenth.cy, ratio: tenth.score ?? null }
      : null,
    // Triangolo sotto la diagonale: la zona \u00abl'originale e piu sicuro\u00bb.
    region: {
      x1: left,
      y1: bottom,
      x2: right,
      y2: top,
    },
  };
}

// Segmento della retta a 45 gradi passante per (cx, cy), tagliato al riquadro.
export function clipLine(cx, cy, box) {
  const candidates = [];
  const push = (x, y) => {
    if (x >= box.left - 0.001 && x <= box.right + 0.001
      && y >= box.top - 0.001 && y <= box.bottom + 0.001) {
      candidates.push({ x, y });
    }
  };
  // y = cy - (x - cx)
  push(box.left, cy - (box.left - cx));
  push(box.right, cy - (box.right - cx));
  push(cx - (box.top - cy), box.top);
  push(cx - (box.bottom - cy), box.bottom);
  if (candidates.length < 2) {
    return null;
  }
  const first = candidates[0];
  const last = candidates[candidates.length - 1];
  return { x1: first.x, y1: first.y, x2: last.x, y2: last.y };
}
