// Destination registry. A destination is the interactive body shown in RADIO while connected to a location.
// New destination = entry in data/locations.js (destination: '<id>') + registerDestination({ id, render }).
const registry = new Map();
export function registerDestination(dest) {
  if (!dest || !dest.id || typeof dest.render !== 'function') throw new Error('Invalid destination');
  registry.set(dest.id, dest);
  return dest;
}
export const getDestination = (id) => registry.get(id) || null;
export const listDestinations = () => [...registry.keys()];
