// The reconstruction as seven small experiments. Every experiment changes one thing; the wall, the meter and the fourteen lines pulled straight
// answer at once, and the way back to the reconstruction is always in sight. All numbers are computed here (sunpath.js) or come from
// data/story.json (pipeline/alternatives.py); none is written into the texts by hand.
import { Sunpath, LINES } from './sunpath.js';
import { Camera } from './scene.js';

const { min, max, abs, log, exp, round, floor, hypot, PI } = Math;
const WALL = { x0: -5.5, x1: 2.2, z0: -0.55, z1: 1.11 };                                    // the picture of the wall, up to the ceiling (pipeline/story_wall.py)
const INK = {
  A: [198, 148, 23], B: [63, 159, 224], off: [240, 96, 44],                                 // charts
  A2: [246, 200, 88], B2: [112, 198, 255], off2: [255, 112, 58],                            // on the photograph
};
const P_NOON = -.78;                                                                        // about where the light stands at noon, for the frame of the oblique view
const css = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const mix = (a, b, k) => a + (b - a) * k, blend = (a, b, k) => a.map((v, i) => round(mix(v, b[i], k)));
const clamp = (v, a, b) => min(max(v, a), b), ease = (k) => (k < .5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
export const mm = (v) => (v < 20 ? v.toFixed(1) : v < 1000 ? round(v).toString() : '> 1000');

export function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== false && v !== null && v !== undefined) e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat().filter((c) => c !== null && c !== undefined && c !== false)); return e;
}
export function s(tag, attrs = {}, ...kids) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== null && v !== undefined) e.setAttribute(k, v);
  e.append(...kids.flat()); return e;
}
export function surface(c, w, hh) {
  const d = window.devicePixelRatio || 1, W = round(w * d), H = round(hh * d);
  if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
  const x = c.getContext('2d'); x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, w, hh); x.lineJoin = x.lineCap = 'round'; return x;
}
export function halo(x, text, px, py, color, align = 'left', w = 4) {
  x.textAlign = align; x.lineWidth = w; x.strokeStyle = 'rgba(0,20,46,.82)'; x.setLineDash([]); x.strokeText(text, px, py); x.fillStyle = color; x.fillText(text, px, py);
}

export class Story {
  constructor(D, el, onHash) {
    Object.assign(this, { D, el, onHash }); this.P = new Sunpath(D); this.cam = new Camera(); this.cam.k = 1;
    const b = D.best; this.best = { M: [...b.M], days: this.P.days({ t: b.t }), t: b.t }; this.best.rms = this.P.misfit(b.M, this.best.days).rms;
    this.now = this.solve(b.M, this.best.days);
    this.stroke = this.P.S.reduce((a, q) => a + q.width, 0) / 14;
    this.campaign = LINES.map((j) => (this.P.B.has(j) ? 'B' : 'A')); this.dayNo = LINES.map((j) => { const c = D.campaigns[this.campaign[j - 1]], i = c.indexOf(j), p = D.pauses[this.campaign[j - 1] === 'A' ? 0 : 1]; return i < 4 ? 3 * i : 3 * (i - 1) + p; });
    this.pieces = this.P.S.map((q) => { const o = [[0]]; for (let i = 1; i < q.x.length; i++) if (q.x[i] - q.x[i - 1] > .05) o.push([i]); else o.at(-1)[1] = i; return o.filter((p) => p[1] !== undefined); });
    this.run = 0; this.token = 0; this.hover = null; this.film = null; this.adapt = {};
    this.v = { place: { x: b.M[0], d: -b.M[1] }, step: 3, pauses: [...D.pauses], phase: 12, reading: 'this', free: null };
    this.steps = steps(this); this.open = 'days'; this.buildPanel(); this.buildMeter(); this.wire();
  }

  // ---------------------------------------------------------------- motion
  tween(ms, f) {
    const id = ++this.run; if (calm.matches) ms = 0;
    return new Promise((ok) => {
      const t0 = performance.now(), go = (t) => { if (id !== this.run) return ok(false); const k = ms ? clamp((t - t0) / ms, 0, 1) : 1; f(ease(k), k); if (k < 1) requestAnimationFrame(go); else ok(true); };
      requestAnimationFrame(go);
    });
  }
  /** What a mirror and fourteen days do on the wall: the paths of the light and its distances from the paint. */
  solve(M, days) { return { M: [...M], days: [...days], q: this.P.misfit(M, days), paths: LINES.map((j) => this.P.path(M, days[j - 1], WALL.x0, WALL.x1, 64, this.P.S[j - 1].z[0])) }; }
  /** On the way from one state to another the light goes straight from place to place, and the numbers stay between those of the two states. */
  between(a, b, k) {
    const m = (u, v) => (Number.isFinite(u + v) ? mix(u, v, k) : v), e = (u, v) => (u > 0 && v > 0 ? exp(mix(log(u), log(v), k)) : v), at = (q) => round((q[0] - WALL.x0) * 1e4);
    const way = (p, q) => { const o = new Map(p.map((c) => [at(c), c])); return q.map((c) => { const d = o.get(at(c)); return d ? [c[0], mix(d[1], c[1], k), mix(d[2], c[2], k)] : c; }); };
    return { M: b.M.map((v, i) => mix(a.M[i], v, k)), days: b.days.map((v, i) => mix(a.days[i], v, k)), q: { r: b.q.r.map((r, i) => r.map((v, n) => m(a.q.r[i][n], v))), line: b.q.line.map((v, i) => e(a.q.line[i], v)), rms: e(a.q.rms, b.q.rms) }, paths: b.paths.map((p, i) => way(a.paths[i], p)), daily: this.open === 'phase' ? this.dailyOf(b).map((p, i) => way(this.dailyOf(a)[i], p)) : null };
  }
  /** The light glides to a new state; the view goes to the front with it. */
  go(goal, ms = 750) {
    const a = this.now, b = this.solve(goal.M, goal.days), k0 = this.cam.k, k1 = goal.k ?? 0; this.film = null;
    if (!ms) { ++this.run; this.now = b; if (k0 !== k1) { this.cam.set(k1); this.place(); } this.draw(); return Promise.resolve(true); }
    return this.tween(k0 === k1 ? ms : max(ms, 1300), (k) => { this.now = k < 1 ? this.between(a, b, k) : b; if (k0 !== k1) { this.cam.set(mix(k0, k1, k)); this.place(); } this.draw(); });
  }
  wait(ms, id) { return new Promise((ok) => setTimeout(() => ok(id === this.token), calm.matches ? min(ms, 500) : ms)); }

  // ---------------------------------------------------------------- the stage
  layout() {
    const st = this.el.stage, W = st.clientWidth, narrow = innerWidth < 860, hm = this.el.meter.offsetHeight, asp = (WALL.z1 - WALL.z0) / (WALL.x1 - WALL.x0);
    let H = st.clientHeight, wf = W, hf = W * asp;
    if (narrow) { H = round(hf) + hm + 14 * 14 + 42; st.style.height = `${H}px`; } else { st.style.height = ''; H = st.clientHeight; if (hf > (H - hm) * .5) { hf = (H - hm) * .5; wf = hf / asp; } }
    Object.assign(this, { W, H, wf, hf, hm, left: (W - wf) / 2, narrow }); this.el.steps.style.setProperty('--over', narrow ? `${H}px` : '0px'); const c = this.el.wall.style; c.width = `${wf}px`; c.height = `${hf}px`;
    const sc = wf / (WALL.x1 - WALL.x0), hs = H - hm;
    this.cam.views({ tx: (WALL.x0 + WALL.x1) / 2, ty: 0, tz: (WALL.z0 + WALL.z1) / 2, az: 0, el: 0, dist: 400, scale: sc, cx: W / 2, cy: hf / 2 },
      this.cam.fit({ tx: -.5, ty: -2.4, tz: -1.3, az: .33, el: .13, dist: 18 }, this.room(), { x: narrow ? 8 : 26, y: narrow ? 6 : 18, w: W - (narrow ? 16 : 52), h: hs - (narrow ? 22 : 54) }));
    this.place(); this.draw();
  }
  /** What the oblique view must show: the wall, the mirror and the last of the way from the Sun. */
  room() { const M = this.best.M, S = this.lightWay(M, [P_NOON, 0, .5], 1.9); return [[WALL.x0, 0, WALL.z0], [WALL.x1, 0, WALL.z0], [WALL.x1, 0, WALL.z1], [WALL.x0, 0, WALL.z1], M, S]; }
  /** The point `far` metres before the mirror on the way from the Sun to the wall's point Q. */
  lightWay(M, Q, far) { const d = [Q[0] - M[0], Q[1] - M[1], Q[2] - M[2]], n = hypot(...d); return [M[0] - d[0] / n * far, M[1] - d[1] / n * far, M[2] + d[2] / n * far]; }
  /** Wall, meter and strips at their places for the present view. */
  place() {
    const k = this.cam.k, { el, H, hf, hm } = this; el.wall.style.transform = k < 1e-4 ? `translate(${this.left}px, 0)` : this.cam.css(WALL.x0, WALL.z1, (WALL.x1 - WALL.x0) / this.wf);
    el.meter.style.top = `${mix(hf, H - hm, k)}px`; el.strips.style.opacity = max(0, 1 - 1.6 * k); el.strips.style.top = `${hf + hm}px`; el.strips.style.visibility = k > .7 ? 'hidden' : 'visible';
    el.caption.hidden = k < .5; el.play.hidden = k < .98 || !!this.film; this.steps.days.button.hidden = !el.play.hidden;      // one button for one action
  }
  draw() { if (this.asked) return; this.asked = true; requestAnimationFrame(() => { this.asked = false; if (!this.active) return; this.drawWall(); this.drawStrips(); this.drawMeter(); }); }

  /** Colour of the light beside a painted line: that of its campaign on the stroke, orange beyond it. */
  tint(j, r, bright) { const c = (this.single() ? 'A' : this.campaign[j - 1]) + (bright ? '2' : ''), w = this.P.S[j - 1].width; return blend(INK[c], INK[bright ? 'off2' : 'off'], clamp((abs(r) - w) / w, 0, 1)); }

  single() { return this.open === 'readings' && this.v.reading !== 'this'; }                    // the other readings know no two campaigns
  drawWall() {
    const { cam, W, H, hf, hm } = this, k = cam.k, hh = k > 0 ? H : hf, x = surface(this.el.ov, W, H), P = this.P, film = this.film, z = max(.75, min(1.25, this.wf / 1250));
    const at = (a, b) => cam.project(a, 0, b), line = (pts) => { x.beginPath(); let pen = 0; for (const q of pts) { if (!q || !Number.isFinite(q[1])) { pen = 0; continue; } const u = at(q[0], q[1]); if (pen) x.lineTo(u[0], u[1]); else x.moveTo(u[0], u[1]); pen = 1; } };
    const stroke = (w, c, dash = []) => { x.setLineDash(dash); x.lineWidth = w * z; x.strokeStyle = c; x.stroke(); x.setLineDash([]); };
    const frame = () => { x.beginPath(); [[WALL.x0, WALL.z0], [WALL.x1, WALL.z0], [WALL.x1, WALL.z1], [WALL.x0, WALL.z1]].forEach((q, i) => { const u = at(...q); if (i) x.lineTo(u[0], u[1]); else x.moveTo(u[0], u[1]); }); x.closePath(); };
    if (k > .02) this.drawRoom(x, k);
    x.save(); frame(); x.fillStyle = 'rgba(0,24,54,.34)'; x.fill(); x.clip();
    const noon = P.noonX(this.now.M); line([[noon, WALL.z0], [noon, WALL.z1]]); stroke(1.4, 'rgba(255,255,255,.62)', [6, 6]);
    if (this.open === 'phase' && !film) { for (const p of this.dailyOf(this.now)) { line(p); stroke(.9, css(INK.A2, .36)); } }
    const shown = (j) => !film || film.ruled.has(j);
    this.now.paths.forEach((p, i) => { if (shown(i + 1) && !film) { line(p); stroke(1, css(INK[(this.single() ? 'A' : this.campaign[i]) + '2'], this.open === 'phase' ? .16 : .34)); } });
    LINES.forEach((j) => {
      if (!shown(j)) return; const q = P.S[j - 1], r = this.now.q.r[j - 1], part = film ? film.ruled.get(j) : 1, wide = this.hover === j ? 2 : 1, faint = film?.only && film.only !== j, xe = mix(q.x[0], q.x.at(-1), part);
      for (const [a, b] of this.pieces[j - 1]) {
        const n = []; for (let i = a; i <= b && q.x[i] <= xe; i++) n.push(i); if (n.length < 2) continue;
        if (!film) for (let i = 1; i < n.length; i++) {                                         // the gap between paint and light
          const u = n[i - 1], v = n[i], o = clamp((abs(r[v]) - q.width) / q.width, 0, 1); if (o <= 0 || !Number.isFinite(r[u] + r[v])) continue;
          const g = (m) => at(q.x[m] + q.n[0] * r[m] / 1000, q.z[m] + q.n[1] * r[m] / 1000), A = at(q.x[u], q.z[u]), B = at(q.x[v], q.z[v]), C = g(v), E = g(u);
          x.beginPath(); x.moveTo(A[0], A[1]); x.lineTo(B[0], B[1]); x.lineTo(C[0], C[1]); x.lineTo(E[0], E[1]); x.closePath(); x.fillStyle = css(INK.off2, .5 * o); x.fill();
        }
        const red = film || (k > .5 && !film); line(n.map((i) => [q.x[i], q.z[i]])); if (!faint) stroke((red ? 6.4 : 5.4) * wide, 'rgba(0,16,40,.55)'); stroke((red ? 3.6 : 2.9) * wide, faint ? 'rgba(226,80,58,.4)' : film ? '#e2503a' : '#fff8ea');
        if (!film) { let i = 1; while (i < n.length) {                                          // the light, in runs of one colour
          const c = css(this.tint(j, r[n[i]], true)), t = [n[i - 1], n[i]]; while (i + 1 < n.length && css(this.tint(j, r[n[i + 1]], true)) === c) t.push(n[++i]); i++;
          line(t.map((m) => [q.x[m] + q.n[0] * r[m] / 1000, q.z[m] + q.n[1] * r[m] / 1000])); stroke(1.7 * wide, c);
        } }
      }
    });
    if (film) this.drawFilm(x, line, stroke, at, z);
    x.restore();
    const o = at(noon, WALL.z0); x.font = `${this.narrow ? 10 : 12}px system-ui, sans-serif`; if (noon > WALL.x0 + .1 && noon < WALL.x1 - .1) halo(x, 'noon', o[0] + 5, o[1] - 7, '#fff');
    if (this.hover && !film) { const j = this.hover, q = P.S[j - 1], c = this.campaign[j - 1], m = round(this.now.days[j - 1] - this.now.days[this.D.campaigns[c][0] - 1]), u = at(q.x.at(-1), q.z.at(-1)); x.font = '600 13px system-ui, sans-serif'; halo(x, `h${j} · ${this.single() ? '' : `campaign ${c}, day ${m} · `}${mm(this.now.q.line[j - 1])} mm`, min(u[0] + 8, W - 214), clamp(u[1] - 6, 16, hh - 8), '#fff'); }
    if (k > .5) this.drawRays(x, z);
  }
  /** The paths of the light on every day of campaign A, those without a line as well. */
  dailyOf(s) { return s.daily ??= Array.from({ length: 51 }, (_, i) => this.P.path(s.M, s.days[0] + i - 4, WALL.x0, WALL.x1, 40, -.64 + i * .06)); }

  /** What stands before the wall: the wall below the panel, today's floor up to the window side, the mirror and its distances. */
  drawRoom(x, a) {
    const { cam } = this, g = this.D.gallery, M = this.now.M, zf = g.floor_z, y1 = g.window_side_y, X0 = -6.2, X1 = 3.6; x.globalAlpha = clamp((a - .02) * 1.5, 0, 1);
    const poly = (pts, fill, line, w = 1, dash = []) => { x.beginPath(); pts.forEach((q, i) => { const u = cam.project(...q); if (i) x.lineTo(u[0], u[1]); else x.moveTo(u[0], u[1]); }); if (fill) { x.closePath(); x.fillStyle = fill; x.fill(); } if (line) { x.setLineDash(dash); x.lineWidth = w; x.strokeStyle = line; x.stroke(); x.setLineDash([]); } };
    poly([[X0, 0, zf], [X1, 0, zf], [X1, 0, WALL.z1], [X0, 0, WALL.z1]], 'rgba(214,226,243,.075)');
    poly([[X0, 0, zf], [X1, 0, zf], [X1, y1, zf], [X0, y1, zf]], 'rgba(214,226,243,.12)');
    for (let i = -6; i <= 3; i++) poly([[i, 0, zf], [i, y1, zf]], null, 'rgba(214,226,243,.16)');
    for (let i = 1; i <= 3; i++) poly([[X0, -i, zf], [X1, -i, zf]], null, 'rgba(214,226,243,.16)');
    poly([[X0, 0, zf], [X1, 0, zf]], null, 'rgba(214,226,243,.4)'); poly([[X0, y1, zf], [X1, y1, zf]], null, 'rgba(214,226,243,.55)', 1.5);
    x.font = `${this.narrow ? 10 : 12.5}px system-ui, sans-serif`; let u = cam.project(.2, y1 + .3, zf); halo(x, "floor of today's gallery", u[0], u[1], 'rgba(233,238,245,.85)', 'left', 3);
    // the mirror: its distance from the wall and its height under the panel
    const dim = 'rgba(255,255,255,.55)'; poly([M, [M[0], 0, M[2]]], null, dim, 1.2, [3, 5]); poly([[M[0], 0, M[2]], [M[0], 0, 0]], null, dim, 1.2, [3, 5]);
    u = cam.project(M[0], M[1] / 2, M[2]); halo(x, `${(-M[1]).toFixed(1)} m`, u[0] + 6, u[1] + 16, '#fff', 'left', 3); u = cam.project(M[0], 0, M[2] / 2); halo(x, `${(-M[2]).toFixed(1)} m`, u[0] + 6, u[1], '#fff', 'left', 3);
    x.beginPath(); for (let i = 0; i <= 40; i++) { const t = i / 20 * PI, q = cam.project(M[0] + .16 * Math.cos(t), M[1] + .16 * Math.sin(t), M[2]); if (i) x.lineTo(q[0], q[1]); else x.moveTo(q[0], q[1]); } x.closePath(); x.fillStyle = '#fff3cf'; x.fill(); x.lineWidth = 2; x.strokeStyle = css(INK.A2); x.stroke();
    u = cam.project(...M); x.font = `600 ${this.narrow ? 12 : 15}px system-ui, sans-serif`; halo(x, 'mirror', u[0], u[1] + (this.narrow ? 20 : 27), css(INK.A2), 'center'); x.globalAlpha = 1;
  }
  /** The ray of the moment: from the Sun to the mirror, from the mirror to the wall, and the disc of the Sun on it. */
  drawRays(x, z) {
    const f = this.film, l = f ? f.light : this.idle ??= this.lightAt(this.now.paths[8], .62); if (!l) return; const { cam } = this, M = this.now.M, Q = [l.x, this.P.depth(l.x, l.z), l.z];
    const S = this.lightWay(M, Q, 3.4), m = cam.project(...M), q = cam.project(...Q), sun = cam.project(...S), a = f?.quiet ? .3 : .95;
    const ray = (p, r, c0, c1, w) => { const g = x.createLinearGradient(p[0], p[1], r[0], r[1]); g.addColorStop(0, c0); g.addColorStop(1, c1); x.beginPath(); x.moveTo(p[0], p[1]); x.lineTo(r[0], r[1]); x.lineWidth = w * z; x.strokeStyle = g; x.stroke(); };
    ray(sun, m, 'rgba(255,214,102,0)', `rgba(255,222,130,${a})`, 9 * a); ray(sun, m, 'rgba(255,240,190,0)', `rgba(255,246,214,${a})`, 2.4); ray(m, q, `rgba(255,222,130,${.55 * a})`, `rgba(255,222,130,${.4 * a})`, 9 * a); ray(m, q, `rgba(255,246,214,${a})`, `rgba(255,246,214,${a})`, 2.2);
    const R = cam.f / q[2] * .045, g = x.createRadialGradient(q[0], q[1], 0, q[0], q[1], R * 3.4); g.addColorStop(0, `rgba(255,250,226,${a})`); g.addColorStop(.28, `rgba(255,238,176,${a})`); g.addColorStop(.42, `rgba(255,214,102,${.45 * a})`); g.addColorStop(1, 'rgba(255,214,102,0)'); x.fillStyle = g; x.beginPath(); x.arc(q[0], q[1], R * 3.4, 0, 7); x.fill();
    if (!f?.quiet) { x.font = `${this.narrow ? 10 : 12.5}px system-ui, sans-serif`; const c = 12 + l.hour, t = `${floor(c)}:${String(floor(c % 1 * 60)).padStart(2, '0')}`; halo(x, t, q[0], q[1] - R * 2.6, '#fff', 'center'); const u = cam.project(...[0, 1, 2].map((i) => mix(M[i], S[i], .5))); const w = x.measureText('sunlight').width; halo(x, 'sunlight', min(u[0] + 10, this.W - w - 14), u[1] + (u[0] + 10 > this.W - w - 14 ? 26 : 0), 'rgba(255,240,200,.9)', 'left', 3); }
  }
  /** The part of a path that lies on the wall, below the ceiling. */
  onWall(p) { return p.filter((q) => Number.isFinite(q[1]) && q[1] <= WALL.z1); }
  lightAt(p, u) { if (!p?.length) return null; const i = clamp(u, 0, 1) * (p.length - 1), a = p[floor(i)], b = p[min(floor(i) + 1, p.length - 1)], k = i % 1; return { x: mix(a[0], b[0], k), z: mix(a[1], b[1], k), hour: mix(a[2], b[2], k) }; }

  // ---------------------------------------------------------------- the days, played
  drawFilm(x, line, stroke, at, z) {
    const f = this.film; for (const t of f.trace) { line(t.path); stroke(1.2, css(INK[t.c + '2'], t.a)); }
    if (f.path) { line(f.path.filter((q) => q[0] <= f.light.x)); stroke(2, css(INK[f.c + '2'], .95)); }
    for (const [j, n] of f.marks) { const q = this.P.S[j - 1]; [0, .5, 1].slice(0, n).forEach((u) => { const i = round(u * (q.x.length - 1)), p = at(q.x[i], q.z[i]); x.beginPath(); x.arc(p[0], p[1], 3.6 * z, 0, 7); x.fillStyle = '#e2503a'; x.fill(); x.lineWidth = 1.2; x.strokeStyle = '#fff'; x.stroke(); }); }
  }
  say(big, small = '') { const c = this.el.caption; if (this.said === big + small) return; this.said = big + small; c.replaceChildren(h('b', {}, big), small ? h('span', {}, small) : ''); }
  async play() {
    const id = ++this.token, b = this.best; if (this.open !== 'days') this.setOpen('days', false); this.idle = null; this.playing(true);
    if (this.cam.k < 1) { if (!await this.go({ ...b, k: 1 }, 1200) || id !== this.token) return; } else await this.go({ ...b, k: 1 }, 0);
    const f = this.film = { ruled: new Map(), marks: new Map(), trace: [], path: null, light: null, c: 'A', done: [] }; this.place();
    const secs = calm.matches ? .02 : 1;
    const sweep = (ms, fn) => this.tween(ms * secs, (_, u) => { fn(u); f.trace = f.trace.map((t) => ({ ...t, a: t.a * .965 })).filter((t) => t.a > .04); this.draw(); });
    for (const c of ['A', 'B']) {
      f.c = c; const js = this.D.campaigns[c], start = b.t[c === 'A' ? 0 : 1], last = this.dayNo[js.at(-1) - 1];
      this.say(c === 'A' ? 'Campaign A' : 'Campaign B', c === 'A' ? 'A mark every third day.' : 'Another season or year: its noons fall half a day beside those of campaign A. Which of the two came first is unknown.');
      f.path = f.light = null; this.draw(); if (!await this.wait((c === 'A' ? 1300 : 4200) * secs, id)) return;
      for (let n = 0; n <= last; n++) {
        const j = js.find((q) => this.dayNo[q - 1] === n), p = this.onWall(j ? this.now.paths[j - 1] : this.P.path(b.M, start + n, WALL.x0, WALL.x1, 40, this.now.paths[js[0] - 1][0][1] + .062 * n)); this.mark = { c, n }; this.syncDays();
        f.path = p; f.quiet = !j; const q = j && this.P.S[j - 1], pause = !j && n > 9 && n < this.dayNo[js[4] - 1];
        this.say(`Campaign ${c} · day ${n}`, j ? `line h${j}` : pause ? `a pause of ${this.D.pauses[c === 'A' ? 0 : 1]} days` : 'no mark');
        if (!await sweep(j ? 1000 : pause ? 90 : 120, (u) => {
          f.light = this.lightAt(p, u); if (!j) return; const k = (f.light.x - q.x[0]) / (q.x.at(-1) - q.x[0]); f.marks.set(j, k >= 1 ? 3 : k >= .5 ? 2 : k >= 0 ? 1 : 0);
          if (k >= 1) f.ruled.set(j, clamp((u - this.when(p, q.x.at(-1))) / .12, 0, 1));
        }) || id !== this.token) return;
        if (j) { f.ruled.set(j, 1); f.marks.delete(j); f.done.push(j); } else f.trace.push({ path: p, c, a: .5 });
      }
    }
    f.path = f.light = null; f.trace = []; this.mark = null; this.syncDays(); this.say('Fourteen lines', 'Now the light of each day beside its painted line.'); this.draw(); if (!await this.wait(1500 * secs, id)) return;
    this.playing(false); this.film = null; this.finish('days'); await this.go({ ...b, k: 0 }, 1700);
  }
  when(p, x) { return p.findIndex((q) => q[0] >= x) / (p.length - 1); }
  /** One day by itself: its light crosses the wall slowly. */
  async oneDay(j) {
    const id = ++this.token, b = this.best; this.playing(false); this.idle = null; if (this.cam.k < 1) { if (!await this.go({ ...b, k: 1 }, 1100) || id !== this.token) return; }
    const c = this.campaign[j - 1], n = this.dayNo[j - 1], p = this.onWall(this.now.paths[j - 1]); this.mark = { c, n }; this.syncDays(); this.say(`Campaign ${c} · day ${n}`, `line h${j}: ${mm(this.now.q.line[j - 1])} mm from the path of this day`); this.film = { ruled: new Map(LINES.map((q) => [q, 1])), marks: new Map(), trace: [], path: p, light: null, c, done: [j], only: j }; this.place();
    await this.tween(2800, (_, u) => { if (id !== this.token || !this.film) return; this.film.light = this.lightAt(p, u * .985); this.draw(); });
  }
  /** The words of the first view, before a day is played. */
  begin() { this.mark = null; this.syncDays(); this.idle = null; this.say('One mirror', 'It throws the image of the Sun onto the wall.'); }
  playing(on) { this.el.play.classList.toggle('on', on); this.steps.days.button?.replaceChildren(on ? 'Stop' : 'Play the days'); this.isPlaying = on; if (!on && this.film) { this.film = null; this.place(); } }

  // ---------------------------------------------------------------- the fourteen lines, pulled straight
  /** Title and legend of the lines: long or short, in one line or two, as the width allows. */
  legend(x, W) {
    const f = this.narrow ? 10 : 13, bold = `600 ${f}px system-ui, sans-serif`, font = `${this.narrow ? 9.5 : 12.5}px system-ui, sans-serif`, bar = this.narrow ? 14 : 20, light = (c) => (this.narrow ? c : `light, campaign ${c}`), wide = (font_, t) => { x.font = font_; return x.measureText(t).width; };
    const items = [['paint', 'rgba(255,248,234,.35)', 8], ...(this.single() ? [['light', css(INK.A), 2.4]] : [[light('A'), css(INK.A), 2.4], [light('B'), css(INK.B), 2.4]]), ['off the stroke', css(INK.off), 2.4]]; if (this.narrow && !this.single()) { items[1][0] = 'light, campaign A'; items[2][0] = 'B'; }
    const all = items.reduce((a, q) => a + bar + 20 + wide(font, q[0]), 0); for (const long of [true, false]) { const w = wide(bold, long ? 'The fourteen lines pulled straight, heights 10 times enlarged' : 'The lines pulled straight'); if (26 + w + all < W) return { f, bold, font, bar, items, long, two: false, w }; }
    return { f, bold, font, bar, items, long: 24 + wide(bold, 'The fourteen lines pulled straight, heights 10 times enlarged') < W, two: true };
  }
  drawStrips() {
    if (this.cam.k > .7) return; const c = this.el.strips, W = this.W, H = this.H - this.hf - this.hm; if (H < 60) return; c.style.width = `${W}px`; c.style.height = `${H}px`;
    const x = surface(c, W, H), key = this.legend(x, W), top = key.two ? 2 * key.f + 18 : 40, row = (H - top - 12) / 14, k = row / 30, sx = (v) => this.left + (v - WALL.x0) / (WALL.x1 - WALL.x0) * this.wf, fs = clamp(row * .42, 9, 13); this.rowAt = { top, row };
    x.save(); x.beginPath(); x.rect(0, top - 6, W, H - top + 6); x.clip();
    LINES.forEach((j) => {
      const q = this.P.S[j - 1], y = top + (14 - j + .5) * row, w = q.width * k / 2; if (this.hover === j) { x.fillStyle = 'rgba(255,255,255,.06)'; x.fillRect(0, y - row / 2, W, row); }
      for (const [a, b] of this.pieces[j - 1]) { x.fillStyle = 'rgba(255,248,234,.2)'; x.fillRect(sx(q.x[a]), y - w, sx(q.x[b]) - sx(q.x[a]), 2 * w); x.fillStyle = 'rgba(255,248,234,.8)'; x.fillRect(sx(q.x[a]), y - .5, sx(q.x[b]) - sx(q.x[a]), 1); }
    });
    LINES.forEach((j) => {
      const q = this.P.S[j - 1], r = this.now.q.r[j - 1], y = top + (14 - j + .5) * row; x.lineWidth = this.hover === j ? 3 : 2;
      for (const [a, b] of this.pieces[j - 1]) for (let i = a + 1; i <= b; i++) {
        if (!Number.isFinite(r[i] + r[i - 1])) continue; const c2 = css(this.tint(j, r[i], false)); x.beginPath(); x.moveTo(sx(q.x[i - 1]), y - r[i - 1] * k); x.strokeStyle = c2; x.lineTo(sx(q.x[i]), y - r[i] * k);
        while (i < b && css(this.tint(j, r[i + 1], false)) === c2) { i++; x.lineTo(sx(q.x[i]), y - r[i] * k); } x.stroke();
      }
    });
    x.restore();
    LINES.forEach((j) => {
      const q = this.P.S[j - 1], y = top + (14 - j + .5) * row + fs * .36, e = this.now.q.line[j - 1], bad = clamp((e - q.width) / q.width, 0, 1); x.font = `${fs}px system-ui, sans-serif`;
      halo(x, `h${j}`, sx(q.x[0]) - 8, y, 'rgba(233,238,245,.9)', 'right', 3); x.font = `${bad > .5 ? 600 : 400} ${fs}px system-ui, sans-serif`; halo(x, `${mm(e)} mm`, sx(q.x.at(-1)) + 8, y, css(blend([233, 238, 245], INK.off2, bad)), 'left', 3);
    });
    // title, legend and scales in the empty corners
    let u = key.two ? 12 : 26 + key.w; const v = key.two ? 2 * key.f + 11 : key.f + 8; x.textAlign = 'left'; x.fillStyle = '#fff'; x.font = key.bold; x.fillText(key.long ? `The fourteen lines pulled straight, heights ${round(k * 1000 / (this.wf / 7.7))} times enlarged` : 'The lines pulled straight', 12, key.f + 8); x.font = key.font;
    for (const [t, col, thick] of key.items) { x.fillStyle = col; x.fillRect(u, v - 4 - thick / 2, key.bar, thick); x.fillStyle = 'rgba(233,238,245,.92)'; x.fillText(t, u + key.bar + 6, v); u += key.bar + 20 + x.measureText(t).width; }
    if (row > 11 && !this.narrow) { const X = W - 60, Y = H - 26, L = 20 * k, m = this.wf / 7.7; x.fillStyle = 'rgba(233,238,245,.8)'; x.fillRect(X, Y - L, 1.5, L); x.fillRect(X - m, Y, m, 1.5); x.textAlign = 'left'; x.fillText('20 mm', X + 7, Y - L / 2 + 4); x.textAlign = 'center'; x.fillText('1 m', X - m / 2, Y + 15); }
  }

  // ---------------------------------------------------------------- the meter
  buildMeter() {
    const m = this.el.meter; this.m = { big: h('b'), what: h('span', {}, 'the light misses the paint by'), times: h('b'), back: h('button', { class: 'btn back', onclick: () => this.home() }, 'Back to the reconstruction'), svg: s('svg', { role: 'img' }) };
    m.append(h('div', { class: 'big' }, this.m.what, h('div', {}, this.m.big, h('i', {}, 'mm'))), this.m.svg, h('div', { class: 'far' }, this.m.times, this.m.back));
  }
  drawMeter() {
    const e = this.m, f = this.film, js = f ? f.done : LINES, v = f && !js.length ? null : f && js.length < 14 ? Math.sqrt(js.reduce((a, j) => a + this.now.q.line[j - 1] ** 2, 0) / js.length) : this.now.q.rms, b = this.best.rms, t = v / b, W = e.svg.clientWidth, lo = this.D.floor, hi = 620, X = (q) => 6 + (W - 18) * clamp(log(q / lo) / log(hi / lo), 0, 1);
    const off = v === null || f ? 0 : clamp((t - 1.02) / .7, 0, 1), col = css(blend(INK.A, INK.off, off)), away = !f && t > 1.004;
    e.big.textContent = v === null ? '–' : mm(v); e.big.style.color = css(blend(INK.A2, INK.off2, off)); e.what.textContent = `${f?.only ? `line h${f.only}: ` : f && js.length < 14 ? `${js.length} of 14 lines: ` : ''}the light misses the paint by`;
    e.times.textContent = away ? `${t < 10 ? t.toFixed(1) : t < 200 ? round(t) : '> 200'} × ${this.narrow ? 'as far' : 'the reconstruction'}` : 'the reconstruction'; e.back.disabled = !away; e.back.classList.toggle('on', away);
    const y = 34, k = [s('rect', { x: X(lo), y: y - 9, width: max(0, X(this.stroke) - X(lo)), height: 18, rx: 3, fill: 'rgba(255,248,234,.17)' }), s('line', { x1: X(lo), x2: X(hi), y1: y, y2: y, stroke: 'rgba(233,238,245,.35)', 'stroke-width': 1 })];
    for (const q of W > 420 ? [20, 50, 100, 200, 500] : [10, 50, 500]) k.push(s('line', { x1: X(q), x2: X(q), y1: y + 9, y2: y + 14, stroke: 'rgba(233,238,245,.5)' }), s('text', { x: X(q), y: y + 27, 'text-anchor': 'middle', class: 'tick' }, q === 500 ? '500 mm' : String(q)));
    if (W > 420) k.push(s('text', { x: X(this.stroke), y: y + 27, 'text-anchor': 'end', class: 'tick' }, `stroke ${this.stroke.toFixed(1)}`));
    if (v !== null) k.push(s('rect', { x: X(lo), y: y - 4, width: max(2, X(v) - X(lo)), height: 8, rx: 4, fill: col }), s('circle', { cx: X(v), cy: y, r: 7, fill: col, stroke: '#04254b', 'stroke-width': 2 }));
    const g = X(b); k.push(s('path', { d: `M${g} ${y - 13}l5 -6h-10z`, fill: css(INK.A2) }), s('text', { x: max(g - 6, 0), y: y - 22, class: 'gold' }, `${W > 260 ? 'the reconstruction: ' : ''}${mm(b)} mm`));
    e.svg.replaceChildren(...k); e.svg.setAttribute('aria-label', `The light misses the paint by ${v === null ? 'no line yet' : mm(v) + ' mm'}; the reconstruction by ${mm(b)} mm.`);
  }

  // ---------------------------------------------------------------- the panel
  buildPanel() {
    const box = this.el.steps; let n = 0;
    for (const [id, st] of Object.entries(this.steps)) {
      n++; st.id = id; st.head = h('button', { class: 'head', 'aria-expanded': 'false', onclick: () => this.setOpen(this.open === id && !st.card.hidden ? null : id) }, h('i', {}, String(n)), h('span', {}, st.title));
      st.result = h('p', { class: 'result', 'aria-live': 'polite', hidden: !st.says }); st.claimEl = h('p', { class: 'claim', hidden: true });
      const others = Object.entries(this.steps), next = others[n]; st.button = h('button', { class: 'btn main', onclick: () => this.demo(id) }, id === 'days' ? 'Play the days' : 'Show me');
      st.card = h('div', { class: 'card', hidden: true }, h('p', {}, st.text), st.build(), st.adapts ? this.buildSwitch(st) : null, st.result, h('div', { class: 'acts' }, st.button, st.extra?.() ?? null, next ? h('button', { class: 'btn next', onclick: () => this.setOpen(next[0]) }, 'Next') : null), st.claimEl, st.note ? h('p', { class: 'note' }, st.note) : null);
      box.append(h('section', { class: 'step', id: `step-${id}` }, st.head, st.card));
    }
    this.showCard();
  }
  buildSwitch(st) {
    const set = (on) => { this.token++; this.adapt[st.id] = on; this.apply(st.id); };
    st.sw = [h('button', { 'aria-pressed': 'true', onclick: () => set(false) }, 'only this changes'), h('button', { 'aria-pressed': 'false', onclick: () => set(true) }, `${st.adapts} adapt${st.one ? 's' : ''}`)]; return h('div', { class: 'switch' }, ...st.sw);
  }
  showCard() { for (const st of Object.values(this.steps)) { const on = st.id === this.open; st.card.hidden = !on; st.head.setAttribute('aria-expanded', on); st.head.parentNode.classList.toggle('open', on); } }
  /** Opens a step at the reconstruction. */
  setOpen(id, move = true) {
    this.token++; this.playing(false); this.film = null; this.mark = null; this.said = ''; this.open = id; this.showCard(); if (!id) return this.go({ ...this.best, k: 0 });
    const st = this.steps[id]; st.reset?.(); this.adapt[id] = false; this.idle = null; if (id === 'days') this.begin(); if (!move) return undefined;
    st.sync?.(); this.tell(st); const g = this.go({ ...(id === 'free' ? st.goal() : this.best), k: id === 'days' ? 1 : 0 }, 900); this.onHash?.(); st.head.scrollIntoView({ block: this.narrow ? 'start' : 'nearest', behavior: calm.matches ? 'auto' : 'smooth' }); return g;
  }
  /** Carries out the present choice of a step. */
  apply(id, ms) { const st = this.steps[id]; st.sync?.(); this.tell(st); this.onHash?.(); return this.go(st.goal(), ms); }
  tell(st) {
    if (st.sw) st.sw.forEach((b, i) => b.setAttribute('aria-pressed', String(!!this.adapt[st.id] === !!i)));
    if (!st.says) return; const g = st.goal(), v = this.P.misfit(g.M, g.days).rms, t = v / this.best.rms; st.result.replaceChildren(...(t < 1.004 ? [`${st.says(g)}: ${mm(v)} mm.`] : [`${st.says(g)}: `, h('b', {}, `${mm(v)} mm`), `, ${t < 10 ? t.toFixed(1) : round(t)} times as far off.`]));
  }
  home() { this.token++; const st = this.steps[this.open]; if (!st) return this.go({ ...this.best, k: 0 }); st.home ? st.home() : st.reset?.(); this.adapt[this.open] = false; st.sync?.(); this.tell(st); this.finish(this.open); this.onHash?.(); return this.go({ ...this.best, k: 0 }, 900); }
  finish(id) { const st = this.steps[id]; if (!st) return; st.claimEl.textContent = st.claim(); st.claimEl.hidden = false; st.head.parentNode.classList.add('done'); }
  async demo(id) {
    if (id === 'days') { if (this.isPlaying) { this.token++; this.playing(false); this.begin(); return this.go({ ...this.best, k: 1 }, 0); } return this.play(); }
    const st = this.steps[id], me = ++this.token, ok = () => me === this.token; if (await st.show(ok, (ms) => this.wait(ms, me)) !== false && ok()) { this.finish(id); }
  }

  // ---------------------------------------------------------------- pointer
  wire() {
    const hit = (e) => {
      const r = this.el.stage.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top; if (this.film || this.cam.k > 0) return null;
      if (py > this.hf + this.hm && this.rowAt) { const i = 14 - floor((py - this.hf - this.hm - this.rowAt.top) / this.rowAt.row); return i >= 1 && i <= 14 ? i : null; }
      if (py > this.hf) return null; let b = null, d = 14; LINES.forEach((j) => { const q = this.P.S[j - 1]; for (let i = 0; i < q.x.length; i += 2) { const u = this.cam.project(q.x[i], 0, q.z[i]), g = hypot(u[0] - px, u[1] - py); if (g < d) { d = g; b = j; } } }); return b;
    };
    this.el.stage.addEventListener('pointermove', (e) => { if (!this.active) return; const j = hit(e); if (j !== this.hover) { this.hover = j; this.draw(); } });
    this.el.stage.addEventListener('pointerleave', () => { if (this.hover) { this.hover = null; this.draw(); } });
    this.el.play.addEventListener('click', () => this.demo('days'));
  }
  syncDays() { this.steps.days.sync(); }
  enter() { this.active = true; this.layout(); }
  leave() { this.active = false; this.token++; this.run++; this.playing(false); this.film = null; this.el.stage.style.height = ''; }

  // ---------------------------------------------------------------- the address
  state() { const st = this.steps[this.open]; return st ? { step: this.open, ...(st.save?.() ?? {}), ...(this.adapt[this.open] ? { rest: 'adapts' } : {}) } : {}; }
  restore(q) { const id = q.get('step'); if (!this.steps[id]) return; this.setOpen(id, false); const st = this.steps[id]; st.load?.(q); this.adapt[id] = q.get('rest') === 'adapts'; this.cam.k = id === 'days' ? 1 : 0; if (id !== 'days') { st.sync?.(); this.tell(st); const g = st.goal(); this.now = this.solve(g.M, g.days); } }
}

// ------------------------------------------------------------------ colour of a misfit: gold where the light meets the paint, dark where it does not
const RAMP = [[0, [255, 217, 120]], [.24, [198, 148, 23]], [.5, [104, 84, 48]], [1, [10, 40, 78]]];
function heat(v, best) { const t = clamp(log(v / best) / log(110 / best), 0, 1); for (let i = 1; i < RAMP.length; i++) if (t <= RAMP[i][0]) { const [a, c] = RAMP[i - 1], [b, d] = RAMP[i]; return blend(c, d, (t - a) / (b - a)); } return RAMP.at(-1)[1]; }

// ------------------------------------------------------------------ the seven steps
function steps(S) {
  const D = S.D, P = S.P, best = S.best, V = S.v, bm = D.best.M, x0 = bm[0], d0 = -bm[1], factor = (v) => v / best.rms, stored = (c, i, o = {}) => ({ M: c.M[i], days: P.days({ ...o, t: c.t[i] }) });
  const least = (a) => min(...a), where = (v, one, other) => (abs(v) < .005 ? null : `${abs(v) < 1 ? round(abs(v) * 100) + ' cm' : abs(v).toFixed(1) + ' m'} ${v < 0 ? one : other}`);
  return {
    // ---- 1
    days: {
      title: 'One mirror, fourteen days',
      text: 'A level mirror throws the image of the Sun onto the wall. Every day the image takes another path. On fourteen days its centre was marked, and a line was ruled through the marks.',
      claim: () => `Each painted line lies on the path of its own day. The light misses the paint by ${mm(best.rms)} mm, half the width of a stroke.`,
      goal: () => best,
      build() {
        const W = 332, X = (t) => 12 + (t + 29.6) / 41 * (W - 24), k = []; this.dots = {};
        for (const [c, y] of [['A', 30], ['B', 84]]) {
          const js = D.campaigns[c], t0 = D.best.t[c === 'A' ? 0 : 1], last = S.dayNo[js.at(-1) - 1]; k.push(s('text', { x: 4, y: y - 16, class: 'cap' }, `campaign ${c}`));
          for (let n = 0; n <= last; n++) { const j = js.find((q) => S.dayNo[q - 1] === n), e = s('circle', { cx: X(t0 + n), cy: y, r: j ? 5.5 : 1.7, fill: j ? css(INK[c]) : 'rgba(233,238,245,.5)' }); this.dots[c + n] = e; k.push(e); if (j) k.push(s('text', { x: X(t0 + n), y: y + 19, 'text-anchor': 'middle', class: 'tick' }, `h${j}`), s('circle', { cx: X(t0 + n), cy: y + 5, r: 12, fill: 'transparent', class: 'hit', tabindex: 0, role: 'button', 'aria-label': `line h${j}, campaign ${c}, day ${n}`, onclick: () => S.oneDay(j), onkeydown: (e2) => { if (e2.key === 'Enter' || e2.key === ' ') { e2.preventDefault(); S.oneDay(j); } } })); }
          const a = X(t0 + 9), b = X(t0 + S.dayNo[js[4] - 1]); k.push(s('text', { x: (a + b) / 2, y: y - 9, 'text-anchor': 'middle', class: 'tick' }, `pause of ${D.pauses[c === 'A' ? 0 : 1]} days`));
        }
        return s('svg', { viewBox: `0 0 ${W} 110`, class: 'calendar' }, ...k);
      },
      sync() { for (const [k, e] of Object.entries(this.dots)) e.classList.toggle('now', !!S.mark && k === S.mark.c + S.mark.n); },
      says: null,
      note: 'One dot is one day. Choose a line to see the light of its day.',
    },
    // ---- 2
    place: {
      title: 'The mirror stood in one place',
      text: 'The plan from above, bright where the light meets the paint. Drag the mirror.',
      claim() { const a = D.map.best.flat(), n = a.filter((v) => v < S.stroke).length; return `Of ${a.length.toLocaleString('en')} places, 10 cm apart, only ${n} keep the light within a stroke of the paint, even with the best height and the best days. They form one narrow strip.`; },
      adapts: 'height and days', reset: () => { V.place = { x: x0, d: d0 }; },
      goal() {
        const { x, d } = V.place, m = D.map; if (!S.adapt.place || hypot(x - x0, d - d0) < .004) return { M: [x, -d, bm[2]], days: best.days };
        const i = clamp(round((d - m.distance[0]) * 10), 0, m.distance.length - 1), j = clamp(round((x - m.x[0]) * 10), 0, m.x.length - 1), f = P.fit((p) => ({ M: [x, -d, p[0]], days: P.days({ t: p.slice(1) }) }), [m.z[i][j], m.tA[i][j], m.tB[i][j]], [.1, .3, .3], { thin: 6, rounds: 8 }); return { M: f.M, days: f.days };
      },
      says() { const { x, d } = V.place, w = [where(x - x0, 'to the left', 'to the right'), where(d - d0, 'nearer to the wall', 'farther from the wall')].filter(Boolean); return w.length ? `The mirror ${w.join(', ')}` : `Here, ${d0.toFixed(1)} m from the wall`; },
      build() {
        const c = this.c = h('canvas', { class: 'plan', tabindex: 0, role: 'application', 'aria-label': 'Plan from above. Drag the mirror, or move it with the arrow keys.' }); const set = (x, d) => { S.token++; V.place = { x: clamp(x, -.5, 6.5), d: clamp(d, 3, 8) }; S.apply('place', 0); };
        const at = (e) => { const r = c.getBoundingClientRect(); set((e.clientX - r.left) / r.width * 7.4 - .7, (e.clientY - r.top) / r.height * 5.8 + 2.4); }; let down = false;
        c.addEventListener('pointerdown', (e) => { down = true; c.setPointerCapture(e.pointerId); at(e); }); c.addEventListener('pointermove', (e) => { if (down) at(e); }); for (const t of ['pointerup', 'pointercancel']) c.addEventListener(t, () => { down = false; });
        c.addEventListener('keydown', (e) => { const g = { ArrowLeft: [-.05, 0], ArrowRight: [.05, 0], ArrowUp: [0, -.05], ArrowDown: [0, .05] }[e.key]; if (g) { e.preventDefault(); set(V.place.x + g[0], V.place.d + g[1]); } }); return c;
      },
      sync() {
        const c = this.c, W = 332, H = W * 5.8 / 7.4, x = surface(c, W, H), k = W / 7.4, X = (v) => (v + .7) * k, Y = (v) => (v - 2.4) * k, m = D.map, g = S.adapt.place ? m.best : m.held, key = S.adapt.place ? 'best' : 'held'; this.pic ??= {};
        if (!this.pic[key]) {
          const n = 3, w = (m.x.length - 1) * n + 1, hh = (m.distance.length - 1) * n + 1, o = this.pic[key] = document.createElement('canvas'), t = o.getContext('2d'); o.width = w; o.height = hh; const im = t.createImageData(w, hh);
          for (let b = 0; b < hh; b++) for (let a = 0; a < w; a++) { const i = min(floor(b / n), g.length - 2), j = min(floor(a / n), g[0].length - 2), u = a / n - j, v = b / n - i, q = (p, r) => log(g[p][r]); const e = exp((q(i, j) * (1 - u) + q(i, j + 1) * u) * (1 - v) + (q(i + 1, j) * (1 - u) + q(i + 1, j + 1) * u) * v), l = heat(e, best.rms); im.data.set([...l, 255], (b * w + a) * 4); }
          t.putImageData(im, 0, 0);
        }
        x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; x.drawImage(this.pic[key], X(-.5), Y(3), 7 * k, 5 * k); x.strokeStyle = 'rgba(233,238,245,.25)'; x.lineWidth = 1; x.strokeRect(X(-.5), Y(3), 7 * k, 5 * k);
        const ys = Y(-D.gallery.window_side_y); x.setLineDash([5, 4]); x.strokeStyle = 'rgba(233,238,245,.75)'; x.beginPath(); x.moveTo(X(-.5), ys); x.lineTo(X(6.5), ys); x.stroke(); x.setLineDash([]); x.font = '11.5px system-ui, sans-serif'; halo(x, "window side of today's gallery", X(6.4), ys + 14, 'rgba(233,238,245,.95)', 'right', 3);
        x.fillStyle = 'rgba(233,238,245,.85)'; x.textAlign = 'left'; x.fillText('↑ the wall', X(-.5), Y(2.8)); for (const v of [4, 5, 6, 7]) halo(x, `${v} m`, X(-.42), Y(v) + 4, 'rgba(233,238,245,.8)', 'left', 3);
        const b = [X(x0), Y(d0)]; x.lineWidth = 2; x.strokeStyle = '#fff'; x.beginPath(); x.arc(b[0], b[1], 9, 0, 7); x.stroke(); const p = [X(V.place.x), Y(V.place.d)], far = hypot(p[0] - b[0], p[1] - b[1]);
        if (far > 3) { x.beginPath(); x.moveTo(...b); x.lineTo(...p); x.strokeStyle = 'rgba(255,255,255,.55)'; x.lineWidth = 1.2; x.setLineDash([3, 4]); x.stroke(); x.setLineDash([]); }
        x.beginPath(); x.arc(p[0], p[1], 7, 0, 7); x.fillStyle = far > 3 ? css(INK.off2) : '#fff3cf'; x.fill(); x.lineWidth = 2; x.strokeStyle = '#04254b'; x.stroke(); if (far > 40 || far <= 3) halo(x, far > 3 ? 'reconstruction' : 'mirror', b[0], b[1] + (b[1] > H - 40 ? -15 : 24), '#fff', 'center', 3);
      },
      async show(ok, wait) {
        const move = async (x, d, ms) => { const a = { ...V.place }, t0 = performance.now(); while (ok()) { const k = calm.matches ? 1 : clamp((performance.now() - t0) / ms, 0, 1), e = ease(k); V.place = { x: mix(a.x, x, e), d: mix(a.d, d, e) }; S.apply('place', 0); if (k >= 1) return true; await new Promise(requestAnimationFrame); } return false; };
        S.adapt.place = false; this.reset(); await S.apply('place', 500); if (!ok()) return false; if (!await move(x0 - .3, d0, 900) || !await wait(900)) return false; S.adapt.place = true; for (const [x, d] of [[x0 - 1, d0], [x0 - 1, d0 + 1], [x0 + 1, d0 + .4], [x0 + .6, d0 - 1]]) if (!await move(x, d, 1100) || !await wait(700)) return false;
        if (!await move(x0, d0, 1300)) return false; S.adapt.place = false; return S.apply('place', 300);
      },
      save: () => ({ x: V.place.x.toFixed(2), d: V.place.d.toFixed(2) }), load(q) { const x = parseFloat(q.get('x')), d = parseFloat(q.get('d')); if (Number.isFinite(x + d)) V.place = abs(x - x0) + abs(d - d0) < .012 ? { x: x0, d: d0 } : { x: clamp(x, -.5, 6.5), d: clamp(d, 3, 8) }; },
      note: "The place lies outside today's gallery and half a metre below its floor. That conflict is open.",
    },
    // ---- 3
    step: {
      title: 'A line every third day',
      text: 'What if the lines lay two days apart, or four? Choose the days from line to line.',
      claim: () => `Only three days fit. Every other step is at least ${factor(least(D.curves.step.best.filter((v, i) => D.curves.step.v[i] !== 3))).toFixed(1)} times as far off, even with the best mirror and the best pauses.`,
      adapts: 'mirror and pauses', reset: () => { V.step = 3; },
      goal() { const c = D.curves.step, i = c.v.indexOf(V.step); return V.step === 3 ? best : S.adapt.step ? stored(c, i, { step: V.step, pauses: c.pauses[i] }) : { M: best.M, days: P.days({ step: V.step, t: best.t }) }; },
      says() { const i = D.curves.step.v.indexOf(V.step), p = D.curves.step.pauses[i]; return `A line ${V.step === 1 ? 'every day' : `every ${V.step} days`}${S.adapt.step && V.step !== 3 ? `, pauses of ${p[0]} and ${p[1]} days, the best mirror` : ''}`; },
      build() { this.bars = D.curves.step.v.map((v) => h('button', { onclick: () => { S.token++; V.step = v; S.apply('step'); } }, h('em'), h('i'), h('span', {}, String(v)))); return h('div', { class: 'cols' }, h('div', { class: 'bars' }, ...this.bars), h('p', { class: 'axis' }, 'days from line to line')); },
      sync() { const g = D.curves.step[S.adapt.step ? 'best' : 'held'], m = max(...g); this.bars.forEach((b, i) => { b.setAttribute('aria-pressed', String(D.curves.step.v[i] === V.step)); b.classList.toggle('gold', D.curves.step.v[i] === 3); b.children[0].textContent = `${mm(g[i])}`; b.children[1].style.height = `${max(3, 108 * g[i] / m)}px`; }); },
      async show(ok, wait) { S.adapt.step = false; for (const v of [2, 1, 4, 5, 6]) { V.step = v; await S.apply('step'); if (!ok() || !await wait(650)) return false; } S.adapt.step = true; for (const v of [2, 4]) { V.step = v; await S.apply('step'); if (!ok() || !await wait(1300)) return false; } V.step = 3; S.adapt.step = false; return S.apply('step'); },
      save: () => ({ days: V.step }), load(q) { const v = Number(q.get('days')); if (D.curves.step.v.includes(v)) V.step = v; },
    },
    // ---- 4
    pauses: {
      title: 'Pauses of 15 and 13 days',
      text: 'Each campaign paused once. Every cell is another pair of pauses, the number its distance from the paint in mm.',
      claim: () => `Every other pair is at least ${factor(least(D.pauses_grid.best.flatMap((r, i) => r.filter((_, j) => i !== 2 || j !== 4)))).toFixed(1)} times as far off, even with the best mirror.`,
      adapts: 'mirror', one: true, reset: () => { V.pauses = [...D.pauses]; },
      goal() { const [a, b] = V.pauses, g = D.pauses_grid, i = g.v.indexOf(b), j = g.v.indexOf(a); return a === 15 && b === 13 ? best : S.adapt.pauses ? { M: g.M[i][j], days: P.days({ pauses: [a, b], t: g.t[i][j] }) } : { M: best.M, days: P.days({ pauses: [a, b], t: best.t }) }; },
      says: () => `Pauses of ${V.pauses[0]} days in campaign A and ${V.pauses[1]} in B${S.adapt.pauses && (V.pauses[0] !== 15 || V.pauses[1] !== 13) ? ', the best mirror' : ''}`,
      build() {
        const v = D.pauses_grid.v; this.cells = v.map((b) => v.map((a) => h('button', { 'aria-label': `campaign A ${a} days, campaign B ${b} days`, onclick: () => { S.token++; V.pauses = [a, b]; S.apply('pauses'); } })));
        return h('div', { class: 'cells' }, h('span', { class: 'corner' }, 'A →', h('br'), 'B ↓'), ...v.map((a) => h('span', {}, String(a))), ...v.flatMap((b, i) => [h('span', {}, String(b)), ...this.cells[i]]));
      },
      sync() { const g = D.pauses_grid[S.adapt.pauses ? 'best' : 'held']; this.cells.forEach((r, i) => r.forEach((c, j) => { const v = g[i][j], k = heat(v, best.rms); c.textContent = v < 10 ? v.toFixed(1) : String(round(v)); c.style.background = css(k); c.style.color = k[0] * .3 + k[1] * .59 + k[2] * .11 > 118 ? '#04254b' : '#eef3fa'; c.setAttribute('aria-pressed', String(D.pauses_grid.v[j] === V.pauses[0] && D.pauses_grid.v[i] === V.pauses[1])); })); },
      async show(ok, wait) { S.adapt.pauses = false; for (const p of [[14, 13], [16, 13], [15, 12], [15, 14], [12, 16]]) { V.pauses = p; await S.apply('pauses'); if (!ok() || !await wait(650)) return false; } S.adapt.pauses = true; for (const p of [[16, 14], [14, 12], [15, 14]]) { V.pauses = p; await S.apply('pauses'); if (!ok() || !await wait(1200)) return false; } this.reset(); S.adapt.pauses = false; return S.apply('pauses'); },
      save: () => ({ a: V.pauses[0], b: V.pauses[1] }), load(q) { const p = [Number(q.get('a')), Number(q.get('b'))]; if (p.every((v) => D.pauses_grid.v.includes(v))) V.pauses = p; },
    },
    // ---- 5
    phase: {
      title: 'Two campaigns, half a day apart',
      text: 'The thin gold paths are the days of campaign A. The lines of campaign B lie midway between them. Slide campaign B against campaign A.',
      claim: () => `On the same noons the light misses the paint by ${mm(least([D.curves.phase.best[0], D.curves.phase.best[24]]))} mm at best; half a day apart it meets it. Within one season no noon falls there: campaign B belongs to another season or year.`,
      adapts: 'mirror and pauses', reset: () => { V.phase = 12; },
      goal() { const c = D.curves.phase, i = V.phase; if (i === 12) return best; if (!S.adapt.phase) return { M: best.M, days: P.days({ t: [best.t[0], best.t[0] + floor(best.t[1] - best.t[0]) + i / 24] }) }; return stored(c, i, { pauses: c.pauses[i] }); },
      says: () => `The noons of B ${V.phase === 0 || V.phase === 24 ? 'on those of A' : `${V.phase} hours after those of A`}${S.adapt.phase && V.phase !== 12 ? `, pauses of ${D.curves.phase.pauses[V.phase].join(' and ')} days, the best mirror` : ''}`,
      build() { this.c = h('canvas', { class: 'curve' }); this.i = h('input', { type: 'range', min: 0, max: 24, step: 1, value: 12, 'aria-label': 'hours from the noons of campaign A to those of campaign B', oninput: () => { S.token++; V.phase = Number(this.i.value); S.apply('phase', 260); } }); return h('div', { class: 'slide' }, this.c, this.i, h('p', { class: 'axis' }, 'hours from the noons of A to those of B')); },
      sync() {
        this.i.value = V.phase; const g = D.curves.phase, y = g[S.adapt.phase ? 'best' : 'held'], W = 332, H = 112, x = surface(this.c, W, H), X = (v) => 9 + v / 24 * (W - 18), Y = (v) => H - 20 - v / 24 * (H - 34); x.font = '11px system-ui, sans-serif'; x.textAlign = 'center'; x.fillStyle = 'rgba(233,238,245,.8)'; for (const v of [0, 6, 12, 18, 24]) { x.fillText(String(v), clamp(X(v), 8, W - 10), H - 4); x.fillStyle = 'rgba(233,238,245,.18)'; x.fillRect(X(v), 8, 1, H - 28); x.fillStyle = 'rgba(233,238,245,.8)'; } x.fillRect(X(0), Y(0), X(24) - X(0), 1);
        x.lineWidth = 2; for (let i = 1; i < 25; i++) { x.beginPath(); x.moveTo(X(i - 1), Y(y[i - 1])); x.lineTo(X(i), Y(y[i])); x.strokeStyle = css(blend(INK.B, INK.off, clamp((y[i] / best.rms - 1) / .8, 0, 1))); x.stroke(); }
        const v = y[V.phase], px = X(V.phase), py = Y(v); x.beginPath(); x.arc(px, py, 5.5, 0, 7); x.fillStyle = V.phase === 12 ? '#fff3cf' : css(INK.off2); x.fill(); x.lineWidth = 2; x.strokeStyle = '#04254b'; x.stroke(); x.font = '600 12px system-ui, sans-serif'; halo(x, `${mm(v)} mm`, clamp(px, 26, W - 30), py - 11 < 12 ? py + 20 : py - 11, '#fff', 'center', 3);
      },
      async show(ok, wait) { const run = async (a, b) => { for (let i = a; i !== b + Math.sign(b - a); i += Math.sign(b - a)) { V.phase = i; await S.apply('phase', 110); if (!ok()) return false; } return true; }; S.adapt.phase = false; if (!await run(12, 0) || !await wait(1100) || !await run(0, 24) || !await wait(1100)) return false; S.adapt.phase = true; await S.apply('phase'); if (!ok() || !await wait(1500)) return false; return run(24, 12).then(async (k) => { if (!k) return false; S.adapt.phase = false; return S.apply('phase', 200); }); },
      save: () => ({ h: V.phase }), load(q) { const v = Number(q.get('h')); if (q.has('h') && v >= 0 && v <= 24) V.phase = round(v); },
    },
    // ---- 6
    readings: (() => {
      const R = D.readings, list = [['this', 'This reconstruction', 'two campaigns, a line every third day', best.rms], ['whole_days', 'One campaign on whole days', 'steps of 3 and 4 days', R.whole_days.rms], ['third_day', 'One campaign', 'a line every third day, no pause', R.third_day.rms], ['mirror_opposite_hole', 'Mirror opposite the deep hole', 'after J. P. Szubiakowski 2013; every line on its best day', R.mirror_opposite_hole.rms], ['count_of_numerals', 'The numerals as degrees', "after J. P. Szubiakowski 2013; a line every 5° of the Sun's longitude", R.count_of_numerals.rms], ['reading_2017', 'The longitudes of 2017', 'after G. Graßhoff and G. Fischer; steps of 6° and 5°', R.reading_2017.rms]];
      return {
        title: 'Other readings of the wall', text: 'Each reading gets the mirror that suits it best. Choose one.', reset: () => { V.reading = 'this'; },
        claim: () => `The nearest of them is ${factor(least(list.slice(1).map((r) => r[3]))).toFixed(1)} times as far off as the reconstruction.`,
        goal: () => (V.reading === 'this' ? best : { M: R[V.reading].M, days: R[V.reading].days }), says: () => list.find((r) => r[0] === V.reading)[1],
        build() { this.rows = list.map((r) => h('button', { class: r[0] === 'this' ? 'gold' : '', onclick: () => { S.token++; V.reading = r[0]; S.apply('readings', 1000); } }, h('span', {}, r[1]), h('em', {}, `${mm(r[3])} mm`), h('i', { style: `width:${100 * r[3] / 26}%` }), h('small', {}, r[2]))); return h('div', { class: 'rows' }, ...this.rows); },
        sync() { this.rows.forEach((b, i) => b.setAttribute('aria-pressed', String(list[i][0] === V.reading))); },
        async show(ok, wait) { for (const r of [...list.slice(1), list[0]]) { V.reading = r[0]; await S.apply('readings', 1000); if (!ok() || !await wait(r[0] === 'this' ? 0 : 1300)) return false; } return true; },
        save: () => ({ reading: V.reading }), load(q) { if (list.some((r) => r[0] === q.get('reading'))) V.reading = q.get('reading'); },
      };
    })(),
    // ---- 7
    free: (() => {
      const F = [['x', 'mirror along the wall', -.5, 6.5, .01, x0, (v) => `${v.toFixed(2)} m`], ['d', 'mirror from the wall', 3, 8, .01, d0, (v) => `${v.toFixed(2)} m`], ['z', 'mirror below the deep hole', 2, 5.5, .01, -bm[2], (v) => `${v.toFixed(2)} m`], ['s', 'days from line to line', 1, 6, 1, 3, (v) => `${v}`], ['a', 'pause of campaign A', 10, 20, 1, 15, (v) => `${v} days`], ['b', 'pause of campaign B', 10, 20, 1, 13, (v) => `${v} days`], ['h', 'hours from A to B', 0, 24, 1, 12, (v) => `${v} h`]], start = { x: 1.7, d: 4.6, z: 3.1, s: 3, a: 14, b: 14, h: 8, t: D.best.t[0] }, top = Object.fromEntries(F.map((f) => [f[0], f[5]])); top.t = D.best.t[0];
      const tie = (w) => floor(D.best.t[1] - D.best.t[0]) + (w.h === 12 ? D.best.t[1] - D.best.t[0] - floor(D.best.t[1] - D.best.t[0]) : w.h / 24), days = (w, t = w.t) => P.days({ step: w.s, pauses: [w.a, w.b], t: [t, t + tie(w)] });
      return {
        title: 'Can you do better?', text: 'Set everything yourself. The gold marks are the values of the reconstruction.', claim: () => 'Whatever you change, the light leaves the paint.',
        reset: () => { V.free = { ...start }; }, home: () => { V.free = { ...top }; }, goal: () => { const w = V.free ??= { ...start }; return { M: [w.x, -w.d, -w.z], days: days(w) }; },
        says: () => 'Your choice', build() {
          this.in = {}; return h('div', { class: 'sliders' }, ...F.map(([k, t, lo, hi, st, b, f]) => { const i = h('input', { type: 'range', min: lo, max: hi, step: st, 'aria-label': t, oninput: () => { S.token++; V.free[k] = Number(i.value); S.apply('free', 0); } }), o = h('output'); this.in[k] = [i, o, f]; return h('label', {}, h('span', {}, t), o, h('div', { class: 'track' }, h('u', { style: `left:calc(8px + (100% - 16px) * ${(b - lo) / (hi - lo)})` }), i)); }));
        },
        extra: () => h('button', { class: 'btn', onclick: () => { S.token++; const w = V.free, f = P.fit((p) => ({ M: p.slice(0, 3), days: days(w, p[3]) }), [w.x, -w.d, -w.z, w.t], [.1, .1, .1, .3], { thin: 4, rounds: 40 }), g = P.fit((p) => ({ M: p.slice(0, 3), days: days(w, p[3]) }), [...bm, D.best.t[0]], [.1, .1, .1, .3], { thin: 4, rounds: 40 }), q = f.rms < g.rms ? f : g; if (q.M[1] < -1 && abs(q.M[0]) < 25) Object.assign(w, { x: q.M[0], d: -q.M[1], z: -q.M[2], t: q.p[3] }); S.apply('free', 900); } }, 'Best mirror for it'),
        sync() { const w = V.free ??= { ...start }; for (const [k, [i, o, f]] of Object.entries(this.in)) { i.value = w[k]; o.textContent = f(w[k]); } },
        async show(ok, wait) { for (const k of ['s', 'a', 'b', 'h', 'x', 'd', 'z']) { const a = V.free[k], z = top[k], a0 = V.free.t; if (a === z) continue; const t0 = performance.now(); let u = 0; while (u < 1) { if (!ok()) return false; u = calm.matches ? 1 : clamp((performance.now() - t0) / 700, 0, 1); const e = ease(u); V.free[k] = 'sabh'.includes(k) ? round(mix(a, z, e)) : mix(a, z, e); if (k === 'x') V.free.t = mix(a0, top.t, e); S.apply('free', 0); await new Promise(requestAnimationFrame); } if (!await wait(260)) return false; } return true; },
        save: () => Object.fromEntries(Object.entries(V.free ?? start).map(([k, v]) => [k, +v.toFixed(3)])), load(q) { V.free = { ...start }; for (const k of Object.keys(start)) if (q.has(k) && Number.isFinite(Number(q.get(k)))) V.free[k] = Number(q.get(k)); },
      };
    })(),
  };
}
