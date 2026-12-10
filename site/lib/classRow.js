// Riga per il foglio della classe (D14, docs/UX.md §19). Modulo puro: niente
// DOM, niente modelli.
//
// Una sola riga TSV, senza intestazione e senza a capo finale, con sei campi:
// data locale (AAAA-MM-GG), variante (fp32 o q8), testi letti, testi trovati
// nelle impronte, verificati tra i 10 più sospetti, `sì`/`no` se l'esecuzione è
// arrivata in fondo. Numeri interi senza separatori: Google Fogli ed Excel con
// impostazioni italiane li leggono come numeri sommabili.
//
// Mai testi del Pile, mai id di campione: la riga contiene solo numeri.

export const CLASS_ROW_FIELDS = 6;
const VARIANTS = ['fp32', 'q8'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function pad(value) {
  return String(value).padStart(2, '0');
}

// Data locale, non UTC: `toISOString` sposterebbe il giorno per chi sta a est o
// a ovest di Greenwich.
export function localDate(date = new Date()) {
  if (typeof date === 'string') {
    if (!DATE.test(date)) {
      throw new Error(`data non valida: ${date}`);
    }
    return date;
  }
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    throw new Error('data non valida: serve una Date o AAAA-MM-GG');
  }
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function count(value, name) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 0) {
    throw new Error(`${name}: serve un numero intero non negativo`);
  }
  return String(number);
}

// Una corsa e completa solo se sono stati scritti tutti i testi attesi, i due
// modelli li hanno letti tutti e la verifica e stata fatta su tutti (`verified`
// vale `true` o `false`, mai `null`). `cAbort` da solo non basta: dopo la
// generazione torna `false` anche se lo Stop ha lasciato meno di `C_SAMPLES`
// testi, e con le impronte non disponibili tutti i `verified` restano `null`
// (#230, revisione).
export function isCompleteRun(samples, expected) {
  if (!Array.isArray(samples) || samples.length !== expected) {
    return false;
  }
  return samples.every((sample) => Number.isFinite(sample.nllOriginal)
    && Number.isFinite(sample.nllDeduped)
    && typeof sample.verified === 'boolean');
}

export function classRow({
  date = new Date(),
  variant,
  total,
  verified,
  verifiedTop10,
  complete,
}) {
  if (!VARIANTS.includes(variant)) {
    throw new Error(`variante non valida: ${variant} (fp32 o q8)`);
  }
  return [
    localDate(date),
    variant,
    count(total, 'testi'),
    count(verified, 'verificati'),
    count(verifiedTop10, 'nei primi 10'),
    complete === true ? 'sì' : 'no',
  ].join('\t');
}
