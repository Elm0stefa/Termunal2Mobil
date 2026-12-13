// Facility types (data only). Monochrome: types differ by SHAPE + ABBREVIATION, never by colour.
// interaction: id of a facility interaction handler (ui/facilities/*). Add new types here.
export const FACILITY_TYPES = {
  shop:       { abbr: 'SH', shape: 'square',   label: 'Shop',       interaction: 'shop' },
  recycling:  { abbr: 'RC', shape: 'circle',   label: 'Recycling',  interaction: 'recycling' },
  smelter:    { abbr: 'SM', shape: 'diamond',  label: 'Smelter',    interaction: 'smelter' },
  scavenging: { abbr: 'SC', shape: 'triangle', label: 'Scavenging', interaction: 'scavenging' },
  storage:    { abbr: 'ST', shape: 'hexagon',  label: 'Storage',    interaction: 'storage' },
};
export const facilityType = (type) => FACILITY_TYPES[type] || null;
