// Provenance and explanation notes for the B · compare view (#204).
// Pure module: no DOM, no network, no storage. The notes live in
// site/prefix-notes.json, one family per group of prefixes plus a map from
// prefix id to family; entries without a note fall back to the alert text.

const NOTE_FIELDS = ['source', 'why'];

function isFilledString(value) {
  return typeof value === 'string' && value.trim() !== '';
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function validateNotes(json) {
  const errors = [];
  const families = {};
  const entries = {};
  if (!isPlainObject(json)) {
    return { families, entries, errors: ['il file non è un oggetto con famiglie e voci'] };
  }
  const rawFamilies = json.families ?? {};
  if (!isPlainObject(rawFamilies)) {
    errors.push('families deve essere un oggetto');
  } else {
    for (const [key, note] of Object.entries(rawFamilies)) {
      if (!isPlainObject(note)) {
        errors.push(`${key}: la famiglia non è un oggetto`);
        continue;
      }
      const missing = NOTE_FIELDS.filter((field) => !isFilledString(note[field]));
      if (missing.length > 0) {
        errors.push(`${key}: mancano i campi ${missing.join(', ')}`);
        continue;
      }
      families[key] = { family: key, source: note.source, why: note.why };
    }
  }
  const rawEntries = json.entries ?? {};
  if (!isPlainObject(rawEntries)) {
    errors.push('entries deve essere un oggetto');
  } else {
    for (const [id, family] of Object.entries(rawEntries)) {
      if (!isFilledString(family)) {
        errors.push(`${id}: la famiglia deve essere una stringa`);
        continue;
      }
      if (!(family in families)) {
        errors.push(`${id}: la famiglia "${family}" non è definita`);
        continue;
      }
      entries[id] = family;
    }
  }
  return { families, entries, errors };
}

export function noteFor(notes, id) {
  if (!notes || typeof id !== 'string') {
    return null;
  }
  const family = notes.entries?.[id];
  if (!family) {
    return null;
  }
  return notes.families?.[family] ?? null;
}
