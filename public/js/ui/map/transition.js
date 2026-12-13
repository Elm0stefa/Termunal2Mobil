// View animation helpers for the macro <-> interior transition (browser-side; viewport maths stays in viewport.js).
import { easeInOut, lerpView } from './viewport.js';

// Screen px kept clear around a Spine rect, used by BOTH the macro zoom-to-sector and the interior fit so the
// silhouette sits at the same screen position before and after the crossfade.
export const SPINE_FIT_PAD = 64;
// Insets used by BOTH the macro zoom-to-Spine and the interior home view (so the silhouettes line up across the
// crossfade). The right inset keeps the control column clear; the plan fills the rest of the stage.
export const SPINE_INSETS = { l: 10, r: 56, t: 10, b: 10 };
export const ZOOM_MS = 450;
export const FADE_MS = 150;

export const reducedMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Animate vp from its current view to `target` ({zoom,tx,ty,scale}). onFrame() after every step.
// Returns { promise, cancel }. The promise resolves true when finished, false when cancelled.
export function animateView(vp, target, ms, onFrame = () => {}) {
  let cancelled = false, raf = 0, done;
  const promise = new Promise((r) => { done = r; });
  const s0 = vp.state();
  const from = { zoom: s0.zoom, tx: s0.tx, ty: s0.ty, scale: s0.scale };
  const t0 = performance.now();
  const finish = (ok) => { if (raf) cancelAnimationFrame(raf); raf = 0; done(ok); };
  const step = (now) => {
    raf = 0;
    if (cancelled) return finish(false);
    const k = ms > 0 ? Math.min(1, (now - t0) / ms) : 1;
    vp.setState(lerpView(from, target, easeInOut(k), s0.screenW, s0.screenH));
    onFrame();
    if (k >= 1) return finish(true);
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  return { promise, cancel() { cancelled = true; if (raf) finish(false); } };
}
