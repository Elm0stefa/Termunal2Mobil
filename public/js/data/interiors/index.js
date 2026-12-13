// Interior registry. Add a Spine interior: create data/interiors/<id>.js and register it here.
import { MARKET_SPINE } from './market_spine.js';
import { TERMINALS } from '../terminals.js';
export const INTERIORS = { market_spine: MARKET_SPINE };
export const interiorById = (id) => INTERIORS[id] || null;
export const toMacro = (interior, p) => ({ x: interior.origin.x + p.x / interior.scale, y: interior.origin.y + p.y / interior.scale });
export const nodeIn = (interior, id) =>
  interior.gates.find((g) => g.id === id) || interior.facilities.find((f) => f.id === id) ||
  TERMINALS.find((t) => t.area === interior.id && t.id === id) || null;
