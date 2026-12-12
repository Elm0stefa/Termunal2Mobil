// Versioned save manager. DOM-free: storage is injected (localStorage-like: getItem/setItem/removeItem).
const FORMAT = 't2m-save';

export function createSaveManager({ storage, key = 't2m.save', schema, gameVersion, migrations = {}, now = () => new Date() }) {
  function fail(msg) { throw new Error(msg); }

  function envelope(state) {
    return { format: FORMAT, schema, gameVersion, savedAt: now().toISOString(), state };
  }

  function migrate(env) {
    let s = env.schema;
    let state = env.state;
    while (s < schema) {
      const fn = migrations[s];
      if (typeof fn !== 'function') fail(`Save is from an old version (schema ${s}) and cannot be upgraded.`);
      state = fn(state);
      s++;
    }
    return state;
  }

  function validate(parsed) {
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) fail('Not a valid save file.');
    if (parsed.format !== FORMAT) fail('Wrong file format: this is not a Terminal 2 Mobil save.');
    if (!Number.isInteger(parsed.schema) || parsed.schema < 1) fail('Save file is missing a valid schema version.');
    if (parsed.schema > schema) fail('This save was made by a newer version of the game. Update the app and try again.');
    if (!parsed.state || typeof parsed.state !== 'object' || Array.isArray(parsed.state)) fail('Save file is missing its game state.');
    const state = migrate(parsed);
    if (!state || typeof state !== 'object') fail('Save migration failed.');
    return state;
  }

  function parse(str) {
    let parsed;
    try { parsed = JSON.parse(str); } catch { fail('Save data is not valid JSON (file may be damaged or incomplete).'); }
    return validate(parsed);
  }

  return {
    key,
    save(state) {
      storage.setItem(key, JSON.stringify(envelope(state)));
    },
    load() {
      const raw = storage.getItem(key);
      if (raw === null || raw === undefined) return null;
      try {
        return parse(raw);
      } catch (e) {
        try { storage.setItem(key + '.corrupt', raw); } catch { /* ignore */ }
        return null;
      }
    },
    clear() {
      storage.removeItem(key);
    },
    hasSave: () => storage.getItem(key) != null,
    exportString(state) {
      return JSON.stringify(envelope(state), null, 2);
    },
    // Validates + migrates; does not write. Use commitImport to apply.
    importString(str) {
      if (typeof str !== 'string' || !str.trim()) fail('Nothing to import: the save text is empty.');
      return parse(str);
    },
    // Backs up current save to key+'.backup' then writes the imported state.
    commitImport(state) {
      const cur = storage.getItem(key);
      if (cur != null) storage.setItem(key + '.backup', cur);
      this.save(state);
    },
    hasBackup: () => storage.getItem(key + '.backup') != null,
  };
}
