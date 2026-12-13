// Buyer archetypes. weights sum to 1. tolerance = how far above base value they will pay.
export const ARCHETYPES = [
  { id: 'bargain', name: 'Bargain Hunter', weight: 0.30, tolerance: 0.9, affinity: {}, rarityAffinity: {} },
  { id: 'tinkerer', name: 'Tinkerer', weight: 0.22, tolerance: 1.15, affinity: { component: 1.25 }, rarityAffinity: {} },
  { id: 'collector', name: 'Collector', weight: 0.12, tolerance: 1.3, affinity: { junk: 0.6 }, rarityAffinity: { rare: 1.4 } },
  { id: 'broker', name: 'Data Broker', weight: 0.16, tolerance: 1.15, affinity: { data: 1.4 }, rarityAffinity: {} },
  { id: 'drifter', name: 'Drifter', weight: 0.20, tolerance: 1.05, affinity: {}, rarityAffinity: {} },
];
export const archetypeById = (id) => ARCHETYPES.find((a) => a.id === id) || null;
