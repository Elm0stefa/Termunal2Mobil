// Pure label declutter (DOM-free). Greedy: items are placed in priority order; a label whose box intersects an
// already-placed box is hidden. Each item may offer ALTERNATIVE boxes (e.g. full name, then short code); the first
// alternative that does not collide wins. A null alternative means "not available" (off-screen / does not fit).
//
// item: { id, prio (lower = more important), boxes: [box|null, ...] }   box: { x, y, w, h } (screen px, top-left)
// returns Map id -> index of the chosen alternative, or -1 when hidden.

export const intersects = (a, b, pad = 0) =>
  a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;

// Approximate text box (monospace): width = chars x advance, height = 1.2 x font size.
// anchor: 'start' | 'middle' | 'end' (x is the SVG text anchor point; y is the baseline).
export function textBox(text, x, y, { fs = 10, ls = 0.08, adv = 0.6, anchor = 'start' } = {}) {
  const w = String(text).length * (fs * adv + fs * ls);
  const h = fs * 1.2;
  const x0 = anchor === 'middle' ? x - w / 2 : anchor === 'end' ? x - w : x;
  return { x: x0, y: y - fs, w, h };
}

export function declutter(items, { pad = 2 } = {}) {
  const order = items.map((it, i) => ({ it, i })).sort((a, b) => (a.it.prio - b.it.prio) || (a.i - b.i));
  const placed = [];
  const out = new Map();
  for (const { it } of order) {
    let chosen = -1;
    for (let k = 0; k < it.boxes.length; k++) {
      const b = it.boxes[k];
      if (!b) continue;
      let hit = false;
      for (let j = 0; j < placed.length; j++) if (intersects(b, placed[j], pad)) { hit = true; break; }
      if (!hit) { chosen = k; placed.push(b); break; }
    }
    out.set(it.id, chosen);
  }
  return out;
}

// Box fully outside the screen rectangle -> null (so it neither shows nor blocks).
export const onScreen = (b, sw, sh) => (b.x + b.w < 0 || b.y + b.h < 0 || b.x > sw || b.y > sh ? null : b);
