// Runs the fit of the heliograph model off the main thread.
import * as M from './helio-model.js';

self.onmessage = (e) => {
  const m = e.data;
  if (m.cmd !== 'fit') return;
  try {
    const surf = M.makeSurface(m.plane, m.useRelief ? m.relief : null);
    const t0 = performance.now();
    let last = 0;
    const res = M.fitHelio(m.params, m.free, m.lines, surf, null, m.rounds || 4, (it) => {
      const t = performance.now();
      if (t - last > 120) { last = t; self.postMessage({ type: 'progress', round: it.round, iter: it.iter }); }
    });
    self.postMessage({ type: 'done', result: res, ms: performance.now() - t0 });
  } catch (err) {
    self.postMessage({ type: 'error', message: String(err && err.message || err) });
  }
};
