// Scatter chart geometry for the mode C result (issue #181): pure module,
// no DOM. Each sample becomes a point: on the horizontal axis the perplexity
// of the deduplicated twin, on the vertical axis the perplexity of the model
// trained on the original data, both on a base-10 logarithmic scale. Both
// axes share the same range, so the "stessa sicurezza" diagonal is the
// main diagonal of the plot and the region below it is the suspicious zone.

export function logScale(value, min, max, from, to) {
  const clamped = Math.min(Math.max(value, min), max);
  const logMin = Math.log10(min);
  const logMax = Math.log10(max);
  const t = logMax === logMin ? 0 : (Math.log10(clamped) - logMin) / (logMax - logMin);
  return from + t * (to - from);
}

export function scatterLayout(samples, options = {}) {
  const width = options.width ?? 420;
  const height = options.height ?? 260;
  const pad = { top: 10, right: 12, bottom: 26, left: 26, ...(options.padding ?? {}) };
  const topCount = options.topCount ?? 10;
  const measured = samples.filter(
    (sample) => Number.isFinite(sample.perplexityOriginal)
      && Number.isFinite(sample.perplexityDeduped)
      && sample.perplexityOriginal > 0
      && sample.perplexityDeduped > 0
  );
  const values = [];
  for (const sample of measured) {
    values.push(sample.perplexityOriginal, sample.perplexityDeduped);
  }
  let min = values.length > 0 ? Math.min(...values) : 1;
  let max = values.length > 0 ? Math.max(...values) : 10;
  if (!(max > min)) {
    max = min * 10;
  }
  const x = (value) => logScale(value, min, max, pad.left, width - pad.right);
  const y = (value) => logScale(value, min, max, height - pad.bottom, pad.top);
  const points = measured.map((sample, measuredPosition) => ({
    ...sample,
    position: Number.isInteger(sample.position) ? sample.position : measuredPosition,
    cx: x(sample.perplexityDeduped),
    cy: y(sample.perplexityOriginal),
    top: (Number.isInteger(sample.position) ? sample.position : measuredPosition) < topCount,
  }));
  return {
    width,
    height,
    min,
    max,
    points,
    diagonal: { x1: x(min), y1: y(min), x2: x(max), y2: y(max) },
    region: {
      x1: x(min),
      y1: y(min),
      x2: x(max),
      y2: y(max),
    },
  };
}
