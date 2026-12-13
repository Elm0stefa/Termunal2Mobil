// Seeded mulberry32. The state lives in a plain object ({ s: uint32 }) so it survives save/load.
export function createRng(box) {
  function next() {
    let t = (box.s = (box.s + 0x6D2B79F5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  return {
    next,
    float: (a, b) => a + next() * (b - a),
    int: (a, b) => a + Math.floor(next() * (b - a + 1)),
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    weighted(arr, w) {
      let total = 0;
      for (const x of arr) total += w(x);
      let r = next() * total;
      for (const x of arr) { r -= w(x); if (r < 0) return x; }
      return arr[arr.length - 1];
    },
    state: () => box.s,
  };
}
