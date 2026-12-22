// Vector overlay on the wall chart (Canvas 2D): grid, control, the plaster fields and the lines measured on them,
// the 2017 points (as transferred and re-registered), Miałdun's lines, the model's day and hour lines, residuals, the
// user's own points and the outlines of the lamp stations.

export const COLORS = {
  day: '#f2c14e',
  equinox: '#ffd84a',
  hour: '#79c7ff',
  meridian: '#ffffff',
  campaignA: '#f2c14e',
  campaignB: '#6fd3ff',
  p2017day: '#ff5bd3',
  p2017hour: '#b8ff5c',
  measuredDay: '#ff4f6d',
  measuredHour: '#c38bff',
  trace: '#ffffff',
  rejected: 'rgba(210,210,210,0.75)',
  field: '#c9a227',
  mialdun: '#5fe0c8',
  target: '#ffffff',
  resid: '#ff7a45',
  mine: '#ffffff',
  station: '#e8c25a',
  grid: 'rgba(255,255,255,0.16)',
  gridText: 'rgba(255,255,255,0.78)',
  halo: 'rgba(0,18,46,0.65)',
};

function haloStroke(ctx, color, width, dash = []) {
  ctx.setLineDash(dash);
  ctx.strokeStyle = COLORS.halo;
  ctx.lineWidth = width + 2.2;
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.setLineDash([]);
}

function haloText(ctx, text, x, y, color, align = 'left') {
  ctx.textAlign = align;
  ctx.lineWidth = 3;
  ctx.strokeStyle = COLORS.halo;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

function polyline(ctx, v, pts) {
  let pen = false;
  ctx.beginPath();
  for (const q of pts) {
    if (!q) { pen = false; continue; }
    const [x, y] = v.worldToScreen(q[0], q[1]);
    if (!pen) { ctx.moveTo(x, y); pen = true; } else ctx.lineTo(x, y);
  }
}

/** Point of a polyline nearest to the left (or right) edge of the screen, for its label. */
function labelPoint(v, pts, w, h, right = false, ext = null) {
  let best = null;
  for (const q of pts) {
    if (ext && (q[0] < ext[0] - 0.3 || q[0] > ext[2] + 0.3 || q[1] > ext[1] + 0.3 || q[1] < ext[3] - 0.3)) continue;
    const [x, y] = v.worldToScreen(q[0], q[1]);
    if (x < 6 || y < 14 || x > w - 6 || y > h - 6) continue;
    if (!best || (right ? x > best[0] : x < best[0])) best = [x, y];
  }
  return best;
}

function niceStep(metresPerPx) {
  const target = metresPerPx * 90;
  const steps = [0.0005, 0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2];
  return steps.find((s) => s >= target) || 2;
}

function fmtM(v, step) {
  const d = step >= 1 ? 0 : step >= 0.1 ? 1 : step >= 0.01 ? 2 : step >= 0.001 ? 3 : 4;
  return v.toFixed(d) + ' m';
}

/** Plaster fields (outline and a light tint) and the rejected candidates: drawn below the model lines. */
function drawMeasuredBelow(ctx, v, D, S, w, h) {
  const L = S.layers, M = D.measured;
  if (!M) return;
  if (L.fields) {
    for (const f of M.fields) {
      ctx.beginPath();
      for (const ring of f.rings) {
        ring.forEach((q, i) => { const [x, y] = v.worldToScreen(q[0], q[1]); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
        ctx.closePath();
      }
      ctx.fillStyle = 'rgba(201,162,39,0.10)';
      ctx.fill('evenodd');
      haloStroke(ctx, COLORS.field, 1.2);
      const [x, y] = v.worldToScreen(0.5 * (f.x[0] + f.x[1]), f.z[1]);
      haloText(ctx, `${f.field} · ${f.area_m2.toFixed(2)} m²`, x, y - 9, COLORS.field, 'center');
    }
  }
  if (L.rejected) {
    for (const l of M.lines) {
      if (l.cls !== 'rejected') continue;
      polyline(ctx, v, l.points);
      haloStroke(ctx, COLORS.rejected, 1, [2, 3]);
    }
  }
}

/** The lines measured on the plaster: centreline, and the edges of the band (measured width) when zoomed in. */
function drawMeasuredLines(ctx, v, D, S, w, h) {
  const L = S.layers, M = D.measured;
  if (!M) return;
  const close = v.view.s < 0.0009;           // under 0.9 mm per screen pixel the band edges are drawn
  for (const l of M.lines) {
    if (l.cls === 'rejected' || (l.cls === 'painted' && !L.measured) || (l.cls === 'trace' && !L.traces)) continue;
    const col = l.cls === 'trace' ? COLORS.trace : l.kind === 'day' ? COLORS.measuredDay : COLORS.measuredHour;
    polyline(ctx, v, l.points);
    haloStroke(ctx, col, l.cls === 'trace' ? 1.2 : 1.6, l.cls === 'trace' ? [6, 4] : []);
    if (close && l.width_mm) {
      const hw = l.width_mm / 2000;
      for (const sgn of [-1, 1]) {
        const pts = [];
        for (let i = 0; i < l.points.length; i++) {
          const a = l.points[Math.max(0, i - 1)], b = l.points[Math.min(l.points.length - 1, i + 1)];
          const dx = b[0] - a[0], dz = b[1] - a[1], n = Math.hypot(dx, dz) || 1;
          pts.push([l.points[i][0] - sgn * hw * dz / n, l.points[i][1] + sgn * hw * dx / n]);
        }
        polyline(ctx, v, pts);
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = col;
        ctx.lineWidth = 0.9;
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    if (v.view.s < 0.004) {
      const pts = l.points;
      const q0 = l.kind === 'day' ? pts.reduce((a, b) => (b[0] < a[0] ? b : a)) : pts.reduce((a, b) => (b[1] > a[1] ? b : a));
      const [x, y] = v.worldToScreen(q0[0], q0[1]);
      const lab = l.id + (l.numeral ? ' ' + l.numeral : '') + (l.line_2017 ? ' · ' + l.line_2017 : '');
      if (x > -50 && y > -20 && x < w + 50 && y < h + 20) haloText(ctx, lab, x + (l.kind === 'day' ? -6 : 0), y + (l.kind === 'day' ? 0 : -10), col, l.kind === 'day' ? 'right' : 'center');
    }
  }
}

/** The 2017 points: where the 2017 transfer put them, and where the re-registration (similarity) puts them. */
function draw2017(ctx, v, D, S, w, h) {
  const L = S.layers, M = D.measured;
  if (L.p2017reg && M) {
    for (const q of M.points_2017) {
      const col = q.kind === 'day' ? COLORS.p2017day : COLORS.p2017hour;
      const [x, y] = v.worldToScreen(q.reg[0], q.reg[1]);
      if (x < -10 || y < -10 || x > w + 10 || y > h + 10) continue;
      if (q.kind === 'day' ? L.p2017day : L.p2017hour) {
        const [x0, y0] = v.worldToScreen(q.p[0], q.p[1]);
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x, y);
        haloStroke(ctx, col, 1);
      }
      ctx.beginPath();
      ctx.arc(x, y, 3.2, 0, 2 * Math.PI);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = col;
      ctx.stroke();
    }
  }
}

export function drawOverlay(ctx, v, D, S) {
  const [w, h] = v.size();
  const dpr = window.devicePixelRatio || 1;
  if (ctx.canvas.width !== Math.round(w * dpr) || ctx.canvas.height !== Math.round(h * dpr)) {
    ctx.canvas.width = Math.round(w * dpr);
    ctx.canvas.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.font = '11px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.textBaseline = 'middle';
  const L = S.layers;
  const [vx0, vz0, vx1, vz1] = v.visibleWorld();

  if (L.grid) {
    const st = niceStep(v.view.s);
    ctx.beginPath();
    for (let x = Math.ceil(vx0 / st) * st; x <= vx1; x += st) {
      const [sx] = v.worldToScreen(x, 0);
      ctx.moveTo(sx, 0); ctx.lineTo(sx, h);
    }
    for (let z = Math.ceil(vz0 / st) * st; z <= vz1; z += st) {
      const [, sy] = v.worldToScreen(0, z);
      ctx.moveTo(0, sy); ctx.lineTo(w, sy);
    }
    ctx.strokeStyle = COLORS.grid;
    ctx.lineWidth = 1;
    ctx.stroke();
    for (let x = Math.ceil(vx0 / st) * st; x <= vx1; x += st) {
      const [sx] = v.worldToScreen(x, 0);
      haloText(ctx, 'X ' + fmtM(Math.abs(x) < 1e-9 ? 0 : x, st), sx + 3, 10, COLORS.gridText);
    }
    for (let z = Math.ceil(vz0 / st) * st; z <= vz1; z += st) {
      const [, sy] = v.worldToScreen(0, z);
      haloText(ctx, 'Z ' + fmtM(Math.abs(z) < 1e-9 ? 0 : z, st), 4, sy - 7, COLORS.gridText);
    }
  }

  // model and reference lines are drawn only over the chart and a margin around it
  const clipRect = (fn) => {
    const ext = S.extent;
    if (!ext) { fn(); return; }
    const [ax, ay] = v.worldToScreen(ext[0] - 0.3, ext[1] + 0.3);
    const [bx, by] = v.worldToScreen(ext[2] + 0.3, ext[3] - 0.3);
    ctx.save();
    ctx.beginPath();
    ctx.rect(ax, ay, bx - ax, by - ay);
    ctx.clip();
    fn();
    ctx.restore();
  };

  clipRect(() => {
  drawMeasuredBelow(ctx, v, D, S, w, h);
  if (L.mialdun && D.mialdun) {
    for (const [days, a, b] of D.mialdun.also_printed.day_lines_Z_aX_b) {
      const pts = [[-5.6, a * -5.6 + b], [2.3, a * 2.3 + b]];
      polyline(ctx, v, pts);
      haloStroke(ctx, COLORS.mialdun, 1, [6, 4]);
      const lp = labelPoint(v, [[-5.4, a * -5.4 + b], [-4, a * -4 + b], [-2, a * -2 + b], [0, b], [1.5, a * 1.5 + b]], w, h, true);
      if (lp) haloText(ctx, `${days > 0 ? '+' : ''}${days} d`, lp[0] - 4, lp[1] - 8, COLORS.mialdun, 'right');
    }
  }

  if (S.model) {
    if (L.modelDay) {
      for (const dl of S.model.day) {
        polyline(ctx, v, dl.pts);
        haloStroke(ctx, dl.color || (dl.equinox ? COLORS.equinox : COLORS.day), dl.equinox ? 2.2 : 1.4);
        const lp = labelPoint(v, dl.pts, w, h, false, S.extent);
        if (lp && (!dl.small || v.view.s < 0.003)) haloText(ctx, dl.label, lp[0] + 4, lp[1] - 8, dl.color || (dl.equinox ? COLORS.equinox : COLORS.day));
      }
    }
    if (L.meridian && S.model.meridian) {
      polyline(ctx, v, S.model.meridian.pts);
      haloStroke(ctx, COLORS.meridian, 2.4);
      const vis = S.model.meridian.pts.map((q) => v.worldToScreen(q[0], q[1])).filter(([x, y]) => x > 4 && x < w - 4 && y > 60 && y < h - 20);
      if (vis.length) {
        const t = vis.reduce((a, b) => (b[1] < a[1] ? b : a));
        const right = t[0] > w - 220;
        haloText(ctx, S.model.meridian.label, t[0] + (right ? -8 : 8), t[1] + 14, COLORS.meridian, right ? 'right' : 'left');
      }
    }
    if (L.modelHour) {
      for (const hl of S.model.hour) {
        polyline(ctx, v, hl.pts);
        haloStroke(ctx, COLORS.hour, 1.4, [8, 3]);
        let top = null;
        for (const q of hl.pts) {
          const e = S.extent;
          if (e && (q[0] < e[0] - 0.3 || q[0] > e[2] + 0.3 || q[1] > e[1] + 0.3 || q[1] < e[3] - 0.3)) continue;
          const [x, y] = v.worldToScreen(q[0], q[1]);
          if (x > 4 && x < w - 4 && y > 16 && y < h - 4 && (!top || y < top[1])) top = [x, y];
        }
        if (top) haloText(ctx, hl.label, top[0], top[1] - 8, COLORS.hour, 'center');
      }
    }
  }
  drawMeasuredLines(ctx, v, D, S, w, h);
  });
  draw2017(ctx, v, D, S, w, h);

  if (L.points2017 && D.lines) {
    for (const l of D.lines.lines) {
      const col = l.kind === 'day' ? COLORS.p2017day : COLORS.p2017hour;
      if ((l.kind === 'day' && !L.p2017day) || (l.kind === 'hour' && !L.p2017hour)) continue;
      ctx.fillStyle = col;
      for (const q of l.points) {
        const [x, y] = v.worldToScreen(q[0], q[1]);
        if (x < -10 || y < -10 || x > w + 10 || y > h + 10) continue;
        ctx.beginPath();
        ctx.arc(x, y, 3, 0, 2 * Math.PI);
        ctx.strokeStyle = COLORS.halo;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fill();
      }
      const q0 = l.kind === 'day' ? l.points.reduce((a, b) => (b[0] < a[0] ? b : a)) : l.points.reduce((a, b) => (b[1] > a[1] ? b : a));
      const [x, y] = v.worldToScreen(q0[0], q0[1]);
      haloText(ctx, l.id, x + (l.kind === 'day' ? -6 : 0), y + (l.kind === 'day' ? 0 : -10), col, l.kind === 'day' ? 'right' : 'center');
    }
  }

  if (L.residuals && S.residuals) {
    const k = S.residualScale;
    ctx.beginPath();
    for (const r of S.residuals) {
      const [x, y] = v.worldToScreen(r.q[0], r.q[1]);
      const fx = r.q[0] + (r.foot[0] - r.q[0]) * k, fz = r.q[1] + (r.foot[1] - r.q[1]) * k;
      const [x2, y2] = v.worldToScreen(fx, fz);
      ctx.moveTo(x, y); ctx.lineTo(x2, y2);
    }
    haloStroke(ctx, COLORS.resid, 1.3);
  }

  if (L.targets && D.panel) {
    for (const t of D.panel.points) {
      const [x, y] = v.worldToScreen(t.p[0], t.p[2]);
      const rpx = Math.max(5, 0.012 / v.view.s);
      ctx.beginPath();
      ctx.arc(x, y, rpx, 0, 2 * Math.PI);
      haloStroke(ctx, COLORS.target, 1.5);
      ctx.beginPath();
      ctx.moveTo(x - rpx * 1.5, y); ctx.lineTo(x + rpx * 1.5, y);
      ctx.moveTo(x, y - rpx * 1.5); ctx.lineTo(x, y + rpx * 1.5);
      haloStroke(ctx, COLORS.target, 1);
      haloText(ctx, `target ${t.id}`, x + rpx + 4, y - rpx - 4, COLORS.target);
    }
  }

  if (L.origin) {
    const [x, y] = v.worldToScreen(0, 0);
    ctx.beginPath();
    ctx.moveTo(x - 12, y); ctx.lineTo(x + 12, y);
    ctx.moveTo(x, y - 12); ctx.lineTo(x, y + 12);
    haloStroke(ctx, COLORS.equinox, 1.4);
    haloText(ctx, 'deep hole: origin (0, 0)', x + 10, y + 12, COLORS.equinox);
  }

  if (L.stations && S.stations) {
    for (const st of S.stations) {
      if (!st.footprint) continue;
      polyline(ctx, v, [...st.footprint, st.footprint[0]]);
      haloStroke(ctx, COLORS.station, 1.3, [4, 3]);
      const c = st.footprint.reduce((a, q) => (q[1] > a[1] ? q : a));
      const [x, y] = v.worldToScreen(c[0], c[1]);
      haloText(ctx, `RTI ${st.id} (${st.n} lights)`, x, y - 9, COLORS.station, 'center');
    }
  }

  if (L.mine && S.mine) {
    for (const l of S.mine.lines) {
      ctx.fillStyle = COLORS.mine;
      polyline(ctx, v, l.points);
      haloStroke(ctx, 'rgba(255,255,255,0.7)', 1);
      for (const q of l.points) {
        const [x, y] = v.worldToScreen(q[0], q[1]);
        ctx.beginPath();
        ctx.arc(x, y, 3.2, 0, 2 * Math.PI);
        ctx.strokeStyle = COLORS.halo;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fill();
      }
      if (l.points.length) {
        const [x, y] = v.worldToScreen(l.points[0][0], l.points[0][1]);
        haloText(ctx, 'my ' + l.id, x + 6, y - 9, COLORS.mine);
      }
    }
  }

  // scale bar
  const st = niceStep(v.view.s);
  const len = st / v.view.s;
  const sy = 78;
  ctx.beginPath();
  ctx.moveTo(w - 20 - len, sy); ctx.lineTo(w - 20, sy);
  ctx.moveTo(w - 20 - len, sy - 4); ctx.lineTo(w - 20 - len, sy + 4);
  ctx.moveTo(w - 20, sy - 4); ctx.lineTo(w - 20, sy + 4);
  haloStroke(ctx, '#ffffff', 1.5);
  haloText(ctx, st >= 0.01 ? `${Math.round(st * 100)} cm` : `${+(st * 1000).toFixed(1)} mm`, w - 20 - len / 2, sy + 12, '#ffffff', 'center');
}
