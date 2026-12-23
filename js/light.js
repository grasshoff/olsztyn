// The wall under the light: the photograph, raking light over the measured surface, the surface alone, its depth. A control is shown only where
// it changes the picture.
import { Pyramid } from './viewer.js';
import { h, surface, halo } from './story.js';
const { min, max, abs, hypot, sqrt, cos, sin, atan2, asin, round } = Math;
const MODES = { photo: ['Photograph', 0], raking: ['Raking light', 1], surface: ['Surface only', 2], depth: ['Depth', 5] };
const RAKING = [-.78, .42, .464], PATCHES = {                                               // what the photographs show there, from left to right
  D: 'A black line across two red ones', C: 'Brick, the edge of the plaster, the black line', BA: 'The foot of the black line, cracked plaster',
  E: 'The letter T and a second black line', G: 'Four red lines side by side', F: 'The numeral 10, the letter C, the deep hole',
};
const nearest = { 0: 'photo', 1: 'raking', 2: 'surface', 3: 'raking', 4: 'surface', 5: 'depth', 6: 'surface', 7: 'photo' };

export class Light {
  constructor(viewer, el, onHash) { Object.assign(this, { viewer, el, onHash }); this.mode = 'raking'; this.L = [...RAKING]; this.relief = 2; this.stations = []; this.build(); this.wire(); }

  async load(list) {
    for (const st of list.stations) try {
      const [al, nr, hd] = await Promise.all(['al', 'nr', 'hd'].map((k) => Pyramid.load(`rti/${st.id}/${k}`))), e = { id: st.id, al, nr, hd, meta: st, visible: this.active, footprint: st.footprint, n: st.n_lights };
      this.viewer.addStation(e); this.stations.push(e);
    } catch (e) { console.warn('patch', st.id, e); }
    this.stations.sort((a, b) => Object.keys(PATCHES).indexOf(a.id) - Object.keys(PATCHES).indexOf(b.id));
    this.spots.replaceChildren(...this.stations.map((st) => (st.button = h('button', { 'aria-pressed': 'false', onclick: () => this.fly(st) }, PATCHES[st.id], h('small', {}, `${st.n} photographs, slopes known to ${st.meta.normal_error_deg_median.toFixed(1)}°`))))); this.sync();
  }

  build() {
    this.buttons = Object.entries(MODES).map(([k, [t]]) => h('button', { 'aria-pressed': 'false', onclick: () => { this.stop(); this.setMode(k); } }, t)); this.ball = h('canvas', { role: 'application', tabindex: 0, 'aria-label': 'Direction of the light. Drag, or use the arrow keys.' });
    this.strength = h('input', { type: 'range', min: 1, max: 6, step: .1, value: this.relief, 'aria-label': 'relief', oninput: () => { this.relief = Number(this.strength.value); this.shade(); } }); this.sweepB = h('button', { class: 'btn', onclick: () => this.sweep() }, 'Move the light around');
    this.lamp = h('div', { class: 'lamp' }, this.ball, h('div', {}, h('p', {}, 'Drag the light. Near the rim it grazes the wall.'), this.sweepB, h('p', { style: 'margin:12px 0 0' }, 'Relief, strengthened'), this.strength));
    this.key = h('p', {}, h('span', { style: 'color:#ff9a8a' }, 'Red'), ' stands out from the plane of the wall, ', h('span', { style: 'color:#8fb8ff' }, 'blue'), ' lies behind it. Full colour is 15 mm. Where the picture stays dark, nothing was measured.');
    this.mini = h('canvas', { class: 'mini', 'aria-hidden': 'true' }); this.spots = h('div', { class: 'spots' });
    this.el.light.replaceChildren(h('h2', {}, 'The picture'), h('div', { class: 'modes' }, ...this.buttons), this.lamp, h('div', { style: 'margin-top:12px' }, this.key), h('h2', {}, 'Six places in full detail'), h('p', {}, 'Photographed in October 2017 with the lamp held in turn to many sides. One pixel is a tenth of a millimetre.'), this.mini, this.spots);
  }
  setMode(k) { this.mode = k; if (k === 'depth') this.needDepth(); this.shade(); this.sync(); this.onHash?.(); }
  shade() { const m = MODES[this.mode][1]; this.viewer.setShading({ mode: m, L: this.L, relief: this.relief, amb: .1, gain: m === 2 ? 1.35 : 1.9, depRange: 15 }); }
  async needDepth() {
    if (this.depth) return; this.depth = true; const [g, b] = await Promise.all([fetch('data/relief_4mm.json').then((r) => r.json()), fetch('data/relief_4mm.bin').then((r) => r.arrayBuffer())]), a = new Int16Array(b);
    this.viewer.setDepth(Float32Array.from(a, (v) => (v === -32768 ? NaN : v * 1e-5)), g.grid);
  }
  sync() {
    Object.keys(MODES).forEach((k, i) => this.buttons[i].setAttribute('aria-pressed', String(k === this.mode))); this.lamp.hidden = this.mode === 'photo' || this.mode === 'depth'; this.key.hidden = this.mode !== 'depth'; this.drawBall();
    const at = this.here(); for (const st of this.stations) st.button?.setAttribute('aria-pressed', String(st === at));
  }
  /** The patch that fills most of the view. */
  here() {
    const [x0, z0, x1, z1] = this.viewer.visibleWorld(), A = (x1 - x0) * (z1 - z0); let b = null, m = .3;
    for (const st of this.stations) { const [a, t, c, d] = st.nr.extent(), o = max(0, min(c, x1) - max(a, x0)) * max(0, min(t, z1) - max(d, z0)) / min(A, (c - a) * (t - d)), v = o * min(1, 3 * (c - a) * (t - d) / A); if (v > m) { m = v; b = st; } } return b;
  }
  fly(st) { const [x0, zt, x1, zb] = st.nr.extent(); this.stop(); if (this.mode === 'photo' || this.mode === 'depth') this.setMode('raking'); this.glide(x0, zb, x1, zt); }
  glide(x0, z0, x1, z1) {
    const v = this.viewer, [w, hh] = v.size(), a = { ...v.view }, s = max((x1 - x0) / w, (z1 - z0) / hh) * 1.06, b = { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, s }, id = this.moving = {}, ms = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1100, t0 = performance.now();
    const go = (t) => { if (id !== this.moving) return; const u = ms ? min((t - t0) / ms, 1) : 1, k = u < .5 ? 4 * u ** 3 : 1 - (2 - 2 * u) ** 3 / 2, q = Math.exp(Math.log(a.s) + (Math.log(b.s) - Math.log(a.s)) * k), g = abs(a.s - b.s) < 1e-9 ? k : (a.s - q) / (a.s - b.s); v.setView({ cx: a.cx + (b.cx - a.cx) * g, cz: a.cz + (b.cz - a.cz) * g, s: q }); this.moved(); if (u < 1) requestAnimationFrame(go); else { this.sync(); this.onHash?.(); } }; requestAnimationFrame(go);
  }
  whole() { this.glide(-5.5, -.55, 2.2, 1.45); }
  moved() { this.draw(); }

  // ---------------------------------------------------------------- the light
  drawBall() {
    const R = 68, x = surface(this.ball, 148, 148), [u, v, w] = this.L, d = window.devicePixelRatio || 1, n = round(148 * d), im = x.createImageData(n, n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = (i / d - 74) / R, b = (74 - j / d) / R, r = a * a + b * b; if (r > 1) continue; const g = 26 + 214 * max(0, a * u + b * v + sqrt(1 - r) * w); im.data.set([g * .96, g * .92, g * .83, 255], (j * n + i) * 4); } x.putImageData(im, 0, 0);
    const at = this.here(); if (at) for (const l of at.meta.lights_chart) { x.beginPath(); x.arc(74 + l[0] * R, 74 - l[1] * R, 2.2, 0, 7); x.fillStyle = 'rgba(246,200,88,.95)'; x.fill(); }
    x.beginPath(); x.arc(74 + u * R, 74 - v * R, 7, 0, 7); x.fillStyle = '#f6c858'; x.fill(); x.lineWidth = 2.5; x.strokeStyle = '#021a38'; x.stroke();
  }
  aim(a, b) { const m = hypot(a, b); if (m > .985) { a *= .985 / m; b *= .985 / m; } this.L = [a, b, sqrt(max(0, 1 - a * a - b * b))]; this.shade(); this.drawBall(); }
  sweep() {
    if (this.turning) { this.stop(); return; } this.sweepB.textContent = 'Stop the light'; const el = min(asin(this.L[2]), .55); let az = atan2(this.L[1], this.L[0]), t0 = performance.now(); const id = this.turning = {};
    const go = (t) => { if (id !== this.turning) return; az += (t - t0) / 1000 * .75; t0 = t; this.aim(cos(el) * cos(az), cos(el) * sin(az)); requestAnimationFrame(go); }; requestAnimationFrame(go);
  }
  stop() { if (!this.turning) return; this.turning = null; this.sweepB.textContent = 'Move the light around'; this.onHash?.(); }

  // ---------------------------------------------------------------- outlines, scale, small map
  draw() { if (this.asked) return; this.asked = true; requestAnimationFrame(() => { this.asked = false; if (this.active) { this.drawOver(); this.drawMini(); } }); }
  drawOver() {
    const v = this.viewer, [W, H] = v.size(), x = surface(this.el.ov, W, H), at = this.here();
    for (const st of this.stations) { const p = st.footprint.map((q) => v.worldToScreen(...q)), w = max(...p.map((q) => q[0])) - min(...p.map((q) => q[0])); if (st === at && w > W * .8) continue; x.beginPath(); p.forEach((q, i) => (i ? x.lineTo(...q) : x.moveTo(...q))); x.closePath(); x.setLineDash([]); x.lineWidth = 3.2; x.strokeStyle = 'rgba(2,26,56,.6)'; x.stroke(); x.lineWidth = 1.3; x.strokeStyle = '#f6c858'; x.stroke(); }
    let m = 1; for (const q of [2, 1, .5, .2, .1, .05, .02, .01, .005, .002, .001]) { m = q; if (q / v.view.s < W * .22) break; } const L = m / v.view.s, X = W - 22, Y = H - 20; x.lineWidth = 5; x.strokeStyle = 'rgba(2,26,56,.8)'; x.beginPath(); x.moveTo(X - L, Y); x.lineTo(X, Y); x.stroke(); x.lineWidth = 2; x.strokeStyle = '#fff'; x.stroke(); x.font = '600 13px system-ui, sans-serif'; halo(x, m >= 1 ? `${m} m` : m >= .01 ? `${round(m * 100)} cm` : `${round(m * 1000)} mm`, X - L / 2, Y - 8, '#fff', 'center');
  }
  drawMini() {
    const W = 332, H = W * 2 / 7.7, x = surface(this.mini, W, H), P = this.viewer.alb, k = W / 7.7; this.mini.style.height = 'auto'; const X = (q) => (q + 5.5) * k, Z = (q) => (1.45 - q) * k;
    if (!this.pics) { this.pics = []; const lv = P.levels[1]; for (let c = 0; c < lv.cols; c++) for (let r = 0; r < lv.rows; r++) { const i = new Image(); i.onload = () => { this.pics.push([i, P.rect(1, c, r)]); this.draw(); }; i.src = P.url(1, c, r); } }
    for (const [i, r] of this.pics) x.drawImage(i, X(r[0]), Z(r[1]), (r[2] - r[0]) * k, (r[1] - r[3]) * k); x.fillStyle = 'rgba(2,26,56,.28)'; x.fillRect(0, 0, W, H);
    const at = this.here(); for (const st of this.stations) { x.beginPath(); st.footprint.forEach((q, i) => (i ? x.lineTo(X(q[0]), Z(q[1])) : x.moveTo(X(q[0]), Z(q[1])))); x.closePath(); x.fillStyle = st === at ? 'rgba(246,200,88,.6)' : 'rgba(246,200,88,.22)'; x.fill(); x.lineWidth = 1.5; x.strokeStyle = '#f6c858'; x.stroke(); }
    const [a, b, c, d] = this.viewer.visibleWorld(); if (c - a < 7.4) { x.lineWidth = 1.5; x.strokeStyle = '#fff'; x.strokeRect(X(a), Z(d), (c - a) * k, (d - b) * k); }
  }

  // ---------------------------------------------------------------- pointer and keys
  wire() {
    const st = this.el.stage, v = this.viewer, P = new Map(), at = (e) => { const r = st.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    st.addEventListener('pointerdown', (e) => { if (!this.active || e.target.closest('button')) return; this.moving = null; st.setPointerCapture(e.pointerId); P.set(e.pointerId, at(e)); });
    st.addEventListener('pointermove', (e) => {
      if (!this.active || !P.has(e.pointerId)) return; const a = [...P.values()], q = at(e), o = P.get(e.pointerId); P.set(e.pointerId, q);
      if (P.size === 2) { const b = [...P.values()], g = (u) => hypot(u[0][0] - u[1][0], u[0][1] - u[1][1]), n = g(b); if (n > 0) v.zoomAt((b[0][0] + b[1][0]) / 2, (b[0][1] + b[1][1]) / 2, g(a) / n); } else v.panBy(q[0] - o[0], q[1] - o[1]); this.moved();
    });
    const up = (e) => { if (!P.delete(e.pointerId) || !this.active) return; this.sync(); this.onHash?.(); }; st.addEventListener('pointerup', up); st.addEventListener('pointercancel', up);
    st.addEventListener('wheel', (e) => { if (!this.active) return; e.preventDefault(); this.moving = null; v.zoomAt(...at(e), Math.exp((e.ctrlKey ? 3 : 1) * e.deltaY * .0018)); this.moved(); clearTimeout(this.later); this.later = setTimeout(() => { this.sync(); this.onHash?.(); }, 250); }, { passive: false });
    st.addEventListener('dblclick', (e) => { if (this.active && !e.target.closest('button')) { v.zoomAt(...at(e), .4); this.moved(); this.sync(); } });
    addEventListener('keydown', (e) => { if (!this.active || e.target.closest?.('input, canvas, select')) return; const [w, hh] = v.size(), g = { '+': .6, '=': .6, '-': 1 / .6 }[e.key], m = { ArrowLeft: [80, 0], ArrowRight: [-80, 0], ArrowUp: [0, 80], ArrowDown: [0, -80] }[e.key]; if (g) v.zoomAt(w / 2, hh / 2, g); else if (m) v.panBy(...m); else if (e.key === '0') return this.whole(); else return; e.preventDefault(); this.moved(); this.sync(); this.onHash?.(); });
    const [zi, zo, za] = this.el.zoom.children; zi.onclick = () => { const [w, hh] = v.size(); v.zoomAt(w / 2, hh / 2, .5); this.moved(); this.sync(); }; zo.onclick = () => { const [w, hh] = v.size(); v.zoomAt(w / 2, hh / 2, 2); this.moved(); this.sync(); }; za.onclick = () => this.whole();
    let d = false; const b = this.ball, set = (e) => { const r = b.getBoundingClientRect(); this.stop(); this.aim(((e.clientX - r.left) / r.width * 148 - 74) / 68, (74 - (e.clientY - r.top) / r.height * 148) / 68); };
    b.addEventListener('pointerdown', (e) => { d = true; b.setPointerCapture(e.pointerId); set(e); }); b.addEventListener('pointermove', (e) => { if (d) set(e); }); for (const t of ['pointerup', 'pointercancel']) b.addEventListener(t, () => { d = false; this.onHash?.(); });
    b.addEventListener('keydown', (e) => { const g = { ArrowLeft: [-.07, 0], ArrowRight: [.07, 0], ArrowUp: [0, .07], ArrowDown: [0, -.07] }[e.key]; if (g) { e.preventDefault(); this.stop(); this.aim(this.L[0] + g[0], this.L[1] + g[1]); this.onHash?.(); } });
    this.mini.addEventListener('click', (e) => { const r = this.mini.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 7.7 - 5.5, z = 1.45 - (e.clientY - r.top) / r.height * 2, inside = (p) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; }, s = this.stations.find((q) => inside(q.footprint)); if (s) this.fly(s); else this.glide(x - .6, z - .3, x + .6, z + .3); });
  }

  // ---------------------------------------------------------------- coming and going
  enter() {
    this.active = true; const v = this.viewer; for (const s of this.stations) s.visible = true; this.shade(); if (this.mode === 'depth') this.needDepth();
    requestAnimationFrame(() => { if (this.view) { v.autoFit = false; Object.assign(v.view, this.view); v.requestRender(); } else v.fitAll(true); this.moved(); this.sync(); });
  }
  leave() { this.stop(); this.moving = null; this.view = v2(this.viewer); this.active = false; for (const s of this.stations) s.visible = false; }
  state() { const v = this.viewer.view; return { v: [v.cx.toFixed(4), v.cz.toFixed(4), v.s.toPrecision(4)].join(), l: [this.L[0].toFixed(3), this.L[1].toFixed(3)].join(), m: MODES[this.mode][1] }; }
  restore(q) {
    const n = (k) => (q.get(k) ?? '').split(',').map(Number), v = n('v'), l = n('l'); if (v.length === 3 && v.every(Number.isFinite) && v[2] > 0) this.view = { cx: v[0], cz: v[1], s: v[2] };
    if (l.length === 2 && l.every(Number.isFinite) && hypot(...l) <= 1) this.L = [l[0], l[1], sqrt(max(0, 1 - l[0] ** 2 - l[1] ** 2))]; if (q.has('m')) this.mode = nearest[q.get('m')] ?? 'raking';
  }
}
const v2 = (v) => (v.autoFit ? null : { ...v.view });
