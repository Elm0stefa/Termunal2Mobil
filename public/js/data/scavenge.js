// Scavenge run tiers (same district, different intensity).
export const RUNS = [
  { id: 'quick', name: 'Quick Sweep', desc: 'A fast loop through the alleys.', durationMs: 8000, fee: 0, rolls: [1, 2],
    table: [{ rarity: 'common', weight: 90 }, { rarity: 'uncommon', weight: 10 }] },
  { id: 'deep', name: 'Deep Sweep', desc: 'Dig through the scrapyards.', durationMs: 20000, fee: 30, rolls: [2, 3],
    table: [{ rarity: 'common', weight: 60 }, { rarity: 'uncommon', weight: 40 }] },
  { id: 'risky', name: 'Risky Dive', desc: 'Into the flooded sub-levels.', durationMs: 45000, fee: 90, rolls: [2, 4],
    table: [{ rarity: 'common', weight: 25 }, { rarity: 'uncommon', weight: 65 }, { rarity: 'rare', weight: 10 }] },
];
export const runById = (id) => RUNS.find((r) => r.id === id) || null;
