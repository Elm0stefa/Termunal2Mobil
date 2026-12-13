// DATUM: the megastructure's persistent record (DOM-free, pure, never touches state.rng or the wall clock).
// Sync-ready: events are immutable with globally unique ids (grow-only set), ordered by a Lamport clock;
// machine histories and contributions are per-origin counters (G-Counter); infrastructure is a
// last-writer-wins register on (lc, origin). Counters and the register survive event pruning.
import { DATUM_MAX_EVENTS, EVENT_KINDS, subjectRef } from '../data/datum.js';

const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
const num = (n) => typeof n === 'number' && Number.isFinite(n);

function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}

// Deterministic, does not consume state.rng.
export function deriveActorId(state) {
  const c = String((state && state.meta && state.meta.createdAt) || '0');
  return 'P-' + fnv1a(c + '|' + c).toString(36);
}

export function createDatum({ actor, origin } = {}) {
  const a = actor || 'P-0';
  return { v: 1, actor: a, origin: origin || a, lc: 0, seq: 0, events: [], machines: {}, contributions: {}, infra: {} };
}

const valid = (d) => isObj(d) && Array.isArray(d.events) && isObj(d.machines) && isObj(d.contributions) && isObj(d.infra)
  && num(d.lc) && num(d.seq) && typeof d.origin === 'string' && typeof d.actor === 'string';

// Repair the datum shape in place (or create it). Returns the datum.
export function ensureDatum(state) {
  if (!isObj(state)) return null;
  let d = state.datum;
  if (!isObj(d)) {
    d = state.datum = createDatum({ actor: deriveActorId(state) });
    return d;
  }
  if (typeof d.actor !== 'string' || !d.actor) d.actor = deriveActorId(state);
  if (typeof d.origin !== 'string' || !d.origin) d.origin = d.actor;
  if (d.v !== 1) d.v = 1;
  if (!num(d.lc)) d.lc = 0;
  if (!num(d.seq)) d.seq = 0;
  if (!Array.isArray(d.events)) d.events = [];
  for (const k of ['machines', 'contributions', 'infra']) if (!isObj(d[k])) d[k] = {};
  return d;
}

const cmp = (a, b) => a.lc - b.lc || (a.origin < b.origin ? -1 : a.origin > b.origin ? 1 : 0) || a.seq - b.seq;
const cmpReg = (a, b) => a.lc - b.lc || (a.origin < b.origin ? -1 : a.origin > b.origin ? 1 : 0);
const bump = (map, key, origin) => { const m = map[key] || (map[key] = {}); m[origin] = (m[origin] || 0) + 1; };
const stamp = (e) => ({ t: e.t, lc: e.lc, origin: e.origin });
const stampCmp = (a, b) => a.lc - b.lc || (a.origin < b.origin ? -1 : a.origin > b.origin ? 1 : 0) || a.t - b.t;

// Append one event. Returns it, or null (unknown kind, damaged datum). Never throws.
export function record(state, { kind, subject, data = {}, actor, contributes } = {}) {
  try {
    const def = EVENT_KINDS[kind];
    const d = state && state.datum;
    if (!def || !valid(d) || typeof subject !== 'string' || !subject) return null;
    d.lc += 1; d.seq += 1;
    const who = actor || d.actor;
    const ev = {
      id: d.origin + ':' + d.seq, lc: d.lc, origin: d.origin, seq: d.seq,
      t: (state.time && num(state.time.playTimeMs)) ? state.time.playTimeMs : 0,
      kind, actor: who, subject, data: { ...data },
    };
    d.events.push(ev);
    if (d.events.length > DATUM_MAX_EVENTS) d.events.splice(0, d.events.length - DATUM_MAX_EVENTS);
    const m = d.machines[subject] || (d.machines[subject] = { n: {}, byKind: {}, first: null, last: null });
    bump(m, 'n', d.origin);
    bump(m.byKind, kind, d.origin);
    const st = stamp(ev);
    if (!m.first || stampCmp(st, m.first) < 0) m.first = st;
    if (!m.last || stampCmp(st, m.last) > 0) m.last = st;
    if (contributes === undefined ? def.contributes : contributes) {
      const c = d.contributions[who] || (d.contributions[who] = { n: {}, byKind: {} });
      c.n[d.origin] = (c.n[d.origin] || 0) + 1;
      bump(c.byKind, kind, d.origin);
    }
    return ev;
  } catch { return null; }
}

// Record a change to an infrastructure property and update the LWW register.
export function recordModification(state, { subject, field, from, to, cause, actor } = {}) {
  const ev = record(state, { kind: 'infra.modify', subject, data: { field, from, to, cause }, actor });
  if (ev) {
    const d = state.datum;
    const reg = d.infra[subject] || (d.infra[subject] = {});
    reg[field] = { value: to, lc: ev.lc, origin: ev.origin };
  }
  return ev;
}

const sumOrigins = (o) => Object.values(o || {}).reduce((a, b) => a + b, 0);
const sumKinds = (bk) => { const out = {}; for (const k of Object.keys(bk || {})) out[k] = sumOrigins(bk[k]); return out; };

export function machineHistory(state, ref) {
  const d = state && state.datum;
  const m = valid(d) && d.machines[ref];
  return {
    ref, count: m ? sumOrigins(m.n) : 0, byKind: m ? sumKinds(m.byKind) : {},
    first: m ? m.first : null, last: m ? m.last : null,
    events: valid(d) ? d.events.filter((e) => e.subject === ref) : [],
  };
}

export function contributionsOf(state, actor) {
  const d = state && state.datum;
  const who = actor || (d && d.actor);
  const c = valid(d) && d.contributions[who];
  return { actor: who, count: c ? sumOrigins(c.n) : 0, byKind: c ? sumKinds(c.byKind) : {} };
}

export function eventsWhere(state, { kind, subject, actor, sinceLc } = {}) {
  const d = state && state.datum;
  if (!valid(d)) return [];
  return d.events.filter((e) => (kind === undefined || e.kind === kind) && (subject === undefined || e.subject === subject)
    && (actor === undefined || e.actor === actor) && (sinceLc === undefined || e.lc > sinceLc));
}

export function infraValue(state, ref, field, fallback) {
  const d = state && state.datum;
  const r = valid(d) && d.infra[ref] && d.infra[ref][field];
  return r ? r.value : fallback;
}

const maxMap = (a = {}, b = {}) => {
  const out = { ...a };
  for (const k of Object.keys(b)) out[k] = Math.max(out[k] || 0, b[k]);
  return out;
};
const maxNested = (a = {}, b = {}) => {
  const out = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) out[k] = maxMap(a[k], b[k]);
  return out;
};
const clone = (x) => JSON.parse(JSON.stringify(x));

// Merge two datums into a NEW one (inputs untouched). Idempotent, commutative and associative for
// events, counters and infra; seq/actor/origin stay local.
export function mergeDatum(local, remote) {
  const out = clone(local);
  if (!valid(remote)) return out;
  const byId = new Map(out.events.map((e) => [e.id, e]));
  for (const e of remote.events) if (!byId.has(e.id)) byId.set(e.id, clone(e));
  out.events = [...byId.values()].sort(cmp);
  if (out.events.length > DATUM_MAX_EVENTS) out.events.splice(0, out.events.length - DATUM_MAX_EVENTS);
  out.lc = Math.max(local.lc, remote.lc);
  for (const ref of new Set([...Object.keys(local.machines), ...Object.keys(remote.machines)])) {
    const a = local.machines[ref], b = remote.machines[ref];
    if (!a || !b) { out.machines[ref] = clone(a || b); continue; }
    out.machines[ref] = {
      n: maxMap(a.n, b.n), byKind: maxNested(a.byKind, b.byKind),
      first: [a.first, b.first].filter(Boolean).sort(stampCmp)[0] || null,
      last: [a.last, b.last].filter(Boolean).sort(stampCmp).pop() || null,
    };
    out.machines[ref] = clone(out.machines[ref]);
  }
  for (const who of new Set([...Object.keys(local.contributions), ...Object.keys(remote.contributions)])) {
    const a = local.contributions[who], b = remote.contributions[who];
    out.contributions[who] = (!a || !b) ? clone(a || b) : { n: maxMap(a.n, b.n), byKind: maxNested(a.byKind, b.byKind) };
  }
  for (const ref of new Set([...Object.keys(local.infra), ...Object.keys(remote.infra)])) {
    const a = local.infra[ref] || {}, b = remote.infra[ref] || {};
    const reg = {};
    for (const f of new Set([...Object.keys(a), ...Object.keys(b)])) {
      reg[f] = clone(!a[f] ? b[f] : !b[f] ? a[f] : (cmpReg(b[f], a[f]) > 0 ? b[f] : a[f]));
    }
    out.infra[ref] = reg;
  }
  return out;
}

export function exportDatum(state) {
  const d = state && state.datum;
  if (!valid(d)) return null;
  return clone({ v: d.v, origin: d.origin, lc: d.lc, events: d.events, machines: d.machines, contributions: d.contributions, infra: d.infra });
}

export { subjectRef };
