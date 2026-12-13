// DATUM catalogue (data only, no lore): the kinds of subjects and events the persistent record knows about.
export const DATUM_MAX_EVENTS = 500;

export const SUBJECT_KINDS = Object.freeze({
  terminal: 'terminal',
  facility: 'facility',
  access: 'access',
  location: 'location',
  actor: 'actor',
});

// contributes: the event counts towards the acting player's contribution record.
// infra: the event modifies a recorded infrastructure property.
export const EVENT_KINDS = Object.freeze({
  'datum.genesis': { label: 'Record opened', contributes: false },
  'uplink.link': { label: 'Uplink established', contributes: true },
  'uplink.cut': { label: 'Uplink closed', contributes: true },
  'access.enter': { label: 'Entered through access point', contributes: true },
  'access.exit': { label: 'Left through access point', contributes: true },
  'scavenge.dispatch': { label: 'Scavenge run dispatched', contributes: true },
  'scavenge.return': { label: 'Scavenge run returned', contributes: true },
  'shop.sale': { label: 'Sale', contributes: true },
  'shop.purchase': { label: 'Purchase from offer', contributes: true },
  'infra.modify': { label: 'Infrastructure modified', contributes: true, infra: true },
});

export const subjectRef = (kind, id) => `${kind}:${id}`;
export function parseRef(ref) {
  const s = String(ref);
  const i = s.indexOf(':');
  return i < 0 ? { kind: s, id: '' } : { kind: s.slice(0, i), id: s.slice(i + 1) };
}
