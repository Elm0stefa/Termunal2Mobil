// Fixed-step clock. DOM-free: scheduler and time source are injected.
// scheduler(cb) must arrange cb(now) to be called later (e.g. requestAnimationFrame) and return a cancel handle;
// cancel(handle) cancels it.
export function createClock({ tickMs = 100, now, onTick, maxFrameMs = 250, scheduler = null, cancel = null }) {
  let running = false;
  let last = null;
  let acc = 0;
  let handle = null;

  function advance(t) {
    if (!running) return 0;
    if (last === null) { last = t; return 0; }
    let delta = t - last;
    last = t;
    if (delta < 0) delta = 0;
    if (delta > maxFrameMs) delta = maxFrameMs;
    acc += delta;
    let n = 0;
    while (acc >= tickMs) {
      acc -= tickMs;
      n++;
      onTick(tickMs);
    }
    return n;
  }

  function loop(t) {
    handle = null;
    if (!running) return;
    advance(typeof t === 'number' ? t : now());
    if (running && scheduler) handle = scheduler(loop);
  }

  function schedule() {
    if (scheduler && handle === null) handle = scheduler(loop);
  }
  function unschedule() {
    if (handle !== null && cancel) cancel(handle);
    handle = null;
  }

  return {
    start() {
      if (running) return;
      running = true; last = null; acc = 0;
      schedule();
    },
    stop() {
      running = false; last = null; acc = 0;
      unschedule();
    },
    pause() {
      if (!running) return;
      running = false; last = null; acc = 0;
      unschedule();
    },
    resume() {
      if (running) return;
      running = true; last = null; // no catch-up of paused time
      schedule();
    },
    isRunning: () => running,
    advance,
  };
}
