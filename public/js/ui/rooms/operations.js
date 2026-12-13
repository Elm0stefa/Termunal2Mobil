// Room operations registry (Mod0007). Future systems (power, repair, upgrade, ...) register an operation that
// shows up as a button in the room's terminal panel when `available` is true. None are registered today.
//   registerRoomOperation({ id, label, available(state, room, terminal) -> bool, run(ctx, room, terminal) })
const OPS = new Map();

export function registerRoomOperation(op) {
  if (!op || !op.id || typeof op.label !== 'string' || typeof op.run !== 'function') throw new Error('invalid room operation');
  OPS.set(op.id, op);
  return op;
}
export const unregisterRoomOperation = (id) => OPS.delete(id);
export const allRoomOperations = () => [...OPS.values()];
// Operations currently available for a room + its terminal.
export function roomOperations(state, room, terminal) {
  return [...OPS.values()].filter((op) => { try { return typeof op.available !== 'function' || !!op.available(state, room, terminal); } catch { return false; } });
}
