import { BALANCE } from '../data/balance.js';
export function pushLog(state, type, text) {
  state.log.push({ t: state.time.playTimeMs, type, text });
  if (state.log.length > BALANCE.LOG_MAX) state.log.splice(0, state.log.length - BALANCE.LOG_MAX);
}
