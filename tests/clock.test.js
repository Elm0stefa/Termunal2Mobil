import test from 'node:test';
import assert from 'node:assert/strict';
import { createClock } from '../public/js/core/clock.js';

function make(opts = {}) {
  let ticks = 0;
  const clock = createClock({ tickMs: 100, now: () => 0, onTick: () => ticks++, ...opts });
  return { clock, ticks: () => ticks };
}

test('fixed-step: emits one tick per tickMs, carrying remainder', () => {
  const t = make();
  t.clock.start();
  t.clock.advance(1000); // first call sets baseline
  assert.equal(t.clock.advance(1100), 1);
  t.clock.advance(1150);
  assert.equal(t.ticks(), 1);
  t.clock.advance(1200);
  assert.equal(t.ticks(), 2);
});

test('frame delta is capped at maxFrameMs', () => {
  const t = make({ maxFrameMs: 250 });
  t.clock.start();
  t.clock.advance(0);
  t.clock.advance(60000);
  assert.equal(t.ticks(), 2); // 250ms -> 2 ticks, 50ms remainder
});

test('pause/resume does not catch up', () => {
  const t = make();
  t.clock.start();
  t.clock.advance(0);
  t.clock.advance(200);
  assert.equal(t.ticks(), 2);
  t.clock.pause();
  assert.equal(t.clock.isRunning(), false);
  assert.equal(t.clock.advance(100000), 0);
  t.clock.resume();
  assert.equal(t.clock.isRunning(), true);
  t.clock.advance(100000); // baseline only
  assert.equal(t.ticks(), 2);
  t.clock.advance(100100);
  assert.equal(t.ticks(), 3);
});

test('stopped clock ignores advance', () => {
  const t = make();
  t.clock.advance(0); t.clock.advance(1000);
  assert.equal(t.ticks(), 0);
});

test('scheduler drives loop and cancel stops it', () => {
  let cb = null, cancelled = 0, time = 0;
  const t = make({ now: () => time, scheduler: (f) => (cb = f, 1), cancel: () => { cancelled++; cb = null; } });
  t.clock.start();
  cb(0);
  time = 100; cb(100);
  assert.equal(t.ticks(), 1);
  t.clock.pause();
  assert.equal(cancelled, 1);
  assert.equal(cb, null);
});
