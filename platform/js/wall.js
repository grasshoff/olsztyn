// The wall before the restoration: 1903, 1955, the work of 1956, today. Drawn on the frame of the wall (X right, Z up, metres).
import { $, Film, fit2d, img, ramp, ease, clamp, mix } from './film.js';
const D = window.PLATFORM, L = D.wall_ledger, LOCAL = !!window.LOCAL;
const [PX0, PZ0, PX1, PZ1] = D.panel_rect;
const EL = { x0: -5.8, x1: 2.6, z0: -3.42, z1: 1.14 }, CH = { x0: -5.5, x1: 2.2, z0: -.38, z1: 1.12 };
const path = (P) => { const p = new Path2D(); P.forEach(([x, z], i) => (i ? p.lineTo(x, -z) : p.moveTo(x, -z))); p.closePath(); return p; };
const line = (c, P, w, col, a = 1) => { c.globalAlpha = a; c.strokeStyle = col; c.lineWidth = w; c.beginPath(); P.forEach(([x, z], i) => (i ? c.lineTo(x, -z) : c.moveTo(x, -z))); c.stroke(); c.globalAlpha = 1; };
const part = (P, u) => { if (u >= 1) return P; const [a, b] = [P[0], P[P.length - 1]]; return [a, [mix(a[0], b[0], u), mix(a[1], b[1], u)]]; };
const fields = new Path2D(); D.fields.forEach((f) => fields.addPath(path(f)));
const cells = D.cells.map((c) => { const n = c.P.length, cx = c.P.reduce((s, p) => s + p[0], 0) / n, cz = c.P.reduce((s, p) => s + p[1], 0) / n; return { p: path(c.P), o: c.o, cx, cz, s: ((cx * 97.13) % 1 + 1) % 1 }; });
const RED = '#a63a2c', INK = '#2a2622';

function drawing1955(w = 3850) {      // the panel of 1955 from the measurements alone: lines, letters, plaster; no photograph
  const k = w / (CH.x1 - CH.x0), cv = document.createElement('canvas'); cv.width = w; cv.height = Math.round((CH.z1 - CH.z0) * k); const c = cv.getContext('2d');
  c.setTransform(k, 0, 0, k, -CH.x0 * k, CH.z1 * k); c.save(); c.beginPath(); c.rect(PX0, -PZ1, PX1 - PX0, PZ1 - PZ0); c.clip(); c.fillStyle = '#cfc8b8'; c.fillRect(PX0, -PZ1, PX1 - PX0, PZ1 - PZ0);
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 900; i++) { c.globalAlpha = .05; c.fillStyle = rnd() > .5 ? '#fff8e6' : '#8f8674'; c.beginPath(); c.ellipse(mix(PX0, PX1, rnd()), -mix(PZ0, PZ1, rnd()), .04 + .16 * rnd(), .02 + .07 * rnd(), rnd() * 3, 0, 7); c.fill(); }
  c.globalAlpha = 1; D.red_1955.forEach((l) => line(c, l.P, .012, RED)); D.black_1955.forEach((l) => line(c, l.P, .013, INK));
  line(c, [[PX0, -.095], [PX1, -.107]], .013, INK); line(c, [[PX0, -.292], [PX1, -.292]], .011, INK); signs(c, 1); c.restore(); return cv;
}
function signs(c, a, stay) {
  for (const s of D.signs) { if (s.uncovered && stay === undefined) continue; if (stay !== undefined && s.stays !== stay) continue; const big = s.c === 'k' && s.z < 0;
    c.save(); c.globalAlpha = a; c.translate(s.x, -s.z); c.fillStyle = s.c === 'k' ? INK : RED; c.font = `${big ? 18 : 13}px Georgia, serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.scale(.01, .01); if (s.t === 'ALIS' || (!big && s.x > -.6 && s.z > 0)) c.rotate(.33); c.fillText(s.t, 0, 0); c.restore(); }
}
const VIEW = { all: [-1.6, -1.12, 8.4, 4.5], panel: [-1.68, .37, 7.75, 1.6], left: [-3.45, .37, 4.1, 1.6], right: [-.1, .37, 4.2, 1.6] };   // centre x, z, width, height that must be seen

export async function wallFilm(root) {
  const today = await img('assets/wall_today.jpg'), elev = await img('assets/wall_elevation.jpg'), d1903 = await img('assets/wall_1903.jpg');
  const photo = LOCAL ? await img('assets/wall_1955.webp') : null, drawn = drawing1955(); let use = photo || drawn;
  const cv = $('canvas', root), M = $('.meters', root);
  const scenes = [
    { d: 6, title: 'The wall today', text: 'The wall of the gallery in Olsztyn castle, joined from photographs of October 2016. High on it stand four fields of old plaster between bare brick. They carry fourteen red lines in 26 pieces and four black strokes.', src: 'Rectified from the photographs of 2016, 253 of them adjusted to J. Miałdun’s survey targets.' },
    { d: 7, title: '1903: the panel after the first repair', text: 'H. Bonk published a drawing to scale. It shows fifteen red lines, five black ones and the letters. The plaster had broken away again at the ceiling and beside the stairs.', src: 'H. Bonk, Geschichte der Stadt Allenstein 1 (1903), drawing at p. 6, scale 1:40, laid on the wall by one linear map. The first repair, of 1865–66, had covered the panel with new plaster and rebuilt the whole on it (conservators’ sheets, p. 3).' },
    { d: 8, title: 'November 1955: the wall before the restoration', text: () => `A second repair, in 1909–11, had closed the gaps again. The panel was one unbroken surface, 7.1 m long and 1.4 m high. ${use === photo ? 'T.&nbsp;Przypkowski photographed it in this state.' : 'It is drawn here from the measurements of 1955; the photographs may not be shown in public.'} The wall around it is shown as it stood in 2016.`, src: 'T. Przypkowski, typescript with photographs, November 1955 (Archiwum 59); the prints are registered to the wall of today.' },
    { d: 9, title: 'What was painted on it', text: `Sixteen red lines, ${L.red.then.toFixed(0)} m of red paint in all. Five black lines with the letters A, XI, V, III and II. Eighteen signs. All of it was overpainted, in stronger colour than what lay beneath.`, src: 'Lines and lengths: Przypkowski, pp. 11–14. Overpainting: conservators’ sheets, p. 3. Signs counted in the prints.' },
    { d: 8, title: 'Old plaster and new', text: `The white outlines are the plaster that stands today. Everything outside them was new plaster in 1955. For ten red lines Przypkowski gives full figures: of ${L.red.described} m only ${L.red.on_old} m ran on plaster he took for old. The conservators judged that about three quarters of the panel was reconstruction.`, src: 'Przypkowski judged by eye, without scraping (p. 11). In the conservators’ “3/4” the 3 is typed over or under a 2 (p. 3); measured by area the part taken down is about one half.' },
    { d: 12, title: '1956: the new plaster comes off', text: 'The conservators traced the panel at full size with crayons. Then they took down the later putties and the plaster that filled the gaps. The lines on it went with it.', src: 'Conservators’ sheets, p. 10. The sheets do not say in which order the pieces came down; the order in the film is free. The two tracings, from before and after the work, were not at hand.' },
    { d: 11, title: 'The whitewash comes off', text: 'On the old plaster they removed the coats of whitewash with the paint of the repairs. Older strokes came to light beneath. They lie 2 mm beside the lines of 1955 in the median and up to 19 mm at most.', src: `Conservators’ sheets, p. 10; distances from the prints of 1955 and the photographs of 2016. At ${D.paint.places} places on six lines the stroke of today stands apart from the line of 1955: redness ${D.paint.redness_of_todays_stroke.toFixed(1)} at the stroke of today, ${D.paint.at_the_line_of_1955.toFixed(1)} where the line of 1955 ran.` },
    { d: 6, title: 'The edges are secured', text: 'The edges of the old plaster were fixed with mortar and injected. No line was painted anew: the sheets record no painting.', src: 'Conservators’ sheets, p. 10.' },
    { d: 10, title: 'What is gone', text: `Drawn over the wall of today: what stood on it in 1955 and is not there now. Two red lines, the black line A, ten signs, and ${(L.red.then - L.red.now).toFixed(0)} m of the ${L.red.then.toFixed(0)} m of red paint. One sign came to light, the 10 below h1.`, src: 'Lines of 1955 from Przypkowski’s distances, set on the strokes of today where these exist.' },
  ];
  const view = (t) => { const S = scenes, keys = [[0, 'all'], [S[0].t1 - 2, 'all'], [S[1].t0 + 1.5, 'panel'], [S[2].t0 + 3.5, 'panel'], [S[2].t0 + 5, 'left'], [S[2].t1 - .5, 'right'], [S[3].t0 + 1.5, 'panel'], [S[5].t0 + 1, 'panel'], [S[8].t1, 'panel']];
    let i = keys.findIndex((k) => t < k[0]); if (i < 0) i = keys.length - 1; if (i === 0) i = 1; const [ta, a] = keys[i - 1], [tb, b] = keys[i], u = ease((t - ta) / Math.max(.01, tb - ta)); return VIEW[a].map((v, j) => mix(v, VIEW[b][j], u)); };
  const meter = (k, v, then, unit, digits) => { const e = $(`[data-m=${k}]`, M); $('b', e).textContent = k === 'signs' && v === L.signs.now ? `${L.signs.stay} + 1` : v.toFixed(digits) + unit; $('i', e).style.width = 100 * v / then + '%'; };
  const film = new Film(root, { id: 'wall', scenes, ratio: 3.05, minH: 230, draw(t, i) {
    const [c, w, h] = fit2d(cv), S = scenes, [vx, vz0, vw, vh] = view(t), k = Math.min(w / vw, h / vh), vz = Math.min(vz0, 1.16 - h / 2 / k);   // nothing was photographed above the ceiling
    c.save(); c.fillStyle = '#e9e2d2'; c.fillRect(0, 0, w, h); c.translate(w / 2 - vx * k, h / 2 + vz * k); c.scale(k, k);
    const pic = (im, r) => c.drawImage(im, r.x0, -r.z1, r.x1 - r.x0, r.z1 - r.z0);
    pic(elev, EL);
    const old = ramp(t, S[1].t0, S[1].t0 + 1.5) * (1 - ramp(t, S[7].t0, S[7].t0 + 3));
    pic(today, CH);
    const a03 = ramp(t, S[1].t0 + .5, S[1].t0 + 2.5) * (1 - ramp(t, S[2].t0, S[2].t0 + 2)), a55 = ramp(t, S[2].t0, S[2].t0 + 2);
    if (a03 > 0) { c.globalAlpha = a03; pic(d1903, CH); c.globalAlpha = 1; }
    const drop = clamp((t - S[5].t0 - 1.5) / (S[5].d - 3)), wash = clamp((t - S[6].t0 - .8) / (S[6].d - 2.5));
    if (a55 > 0 && wash < 1) {
      const outside = new Path2D(); outside.rect(PX0 - .3, -PZ1 - .1, PX1 - PX0 + .6, PZ1 - PZ0 + .2); outside.addPath(fields);
      const layer = (clip, rule, prog, fall) => {
        const rest = new Path2D(), loose = []; for (const q of cells) { const u = clamp((prog * 1.12 - q.o) / .12); if (u <= 0) rest.addPath(q.p); else if (u < 1) loose.push([q, u]); }
        c.save(); c.clip(clip, rule); c.save(); c.clip(rest); c.globalAlpha = a55; pic(use, CH); c.restore();
        if (!fall) for (const [q, u] of loose) { c.save(); c.clip(q.p); c.globalAlpha = 1 - u; pic(use, CH); c.restore(); } c.restore();
        if (fall) for (const [q, u] of loose) { c.save(); c.translate(q.cx, -q.cz + u * u * 1.6); c.rotate((q.s - .5) * u * 1.6); c.translate(-q.cx, q.cz); c.clip(q.p); c.globalAlpha = 1 - u * u; pic(use, CH); c.restore(); }
      };
      layer(fields, 'nonzero', wash, false); layer(outside, 'evenodd', drop, true);
    }
    if (old > 0) { const dim = new Path2D(); dim.rect(EL.x0, -EL.z1, EL.x1 - EL.x0, EL.z1 - EL.z0); dim.rect(PX0, -PZ1, PX1 - PX0, PZ1 - PZ0); c.save(); c.globalAlpha = .55 * old; c.fillStyle = '#efe8d8'; c.fill(dim, 'evenodd'); c.restore(); }
    const hi = clamp((t - S[3].t0 - .5) / 5.5), off = 1 - ramp(t, S[4].t0, S[4].t0 + 1);
    if (i >= 3 && off > 0 && t < S[5].t0) { D.red_1955.forEach((l, j) => { const u = clamp(hi * 1.9 - j / 16); if (u > 0) line(c, part(l.P, u), .016, '#d8412c', off); }); D.black_1955.forEach((l, j) => { const u = clamp((hi - .55) * 5 - j * .3); if (u > 0) line(c, part(l.P, u), .017, '#0f2f6b', off); }); if (hi > .8) { c.save(); for (const s of D.signs) if (!s.uncovered) { c.globalAlpha = off * ramp(hi, .8, 1); c.strokeStyle = '#c9a227'; c.lineWidth = .012; c.beginPath(); c.arc(s.x, -s.z, .1, 0, 7); c.stroke(); } c.restore(); } }
    const out = i === 4 ? ramp(t, S[4].t0 + .6, S[4].t0 + 2) : i >= 5 && i <= 6 ? 1 - ramp(t, S[6].t0 + 1, S[6].t0 + 3) : i === 7 ? ramp(t, S[7].t0 + .5, S[7].t0 + 2) * (1 - ramp(t, S[7].t1 - 1, S[7].t1)) : 0;
    if (out > 0) { c.save(); c.globalAlpha = out; c.strokeStyle = i === 7 ? '#c9a227' : '#fff'; c.lineWidth = .017; c.stroke(fields); if (i === 4) { const o2 = new Path2D(); o2.rect(PX0, -PZ1, PX1 - PX0, PZ1 - PZ0); o2.addPath(fields); c.globalAlpha = .42 * out; c.fillStyle = '#6d86a6'; c.fill(o2, 'evenodd'); } c.restore(); }
    if (i === 8) { const g = ramp(t, S[8].t0 + .5, S[8].t0 + 3); c.save(); const gap = new Path2D(); gap.rect(PX0, -PZ1, PX1 - PX0, PZ1 - PZ0); gap.addPath(fields); c.save(); c.clip(gap, 'evenodd'); c.setLineDash([.05, .035]); D.red_1955.forEach((l) => line(c, l.P, .014, '#ff8a70', g)); D.black_1955.forEach((l) => line(c, l.P, .014, '#dfe7f2', g)); c.restore(); c.setLineDash([.05, .035]); for (const l of D.red_1955) if (!l.h) line(c, l.P, .02, '#e0301b', g); line(c, D.black_1955[0].P, .02, '#0f2f6b', g); c.setLineDash([]); 
      for (const s of D.signs) if (!s.stays || s.uncovered) { c.globalAlpha = g; c.fillStyle = s.uncovered ? '#c9a227' : '#fffdf5'; c.beginPath(); c.arc(s.x, -s.z, s.t.length > 2 ? .15 : .105, 0, 7); c.fill(); c.save(); c.translate(s.x, -s.z); c.scale(.01, .01); c.fillStyle = s.uncovered ? '#fff' : '#7a1d12'; c.font = '13px Georgia,serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(s.t, 0, .5); c.restore(); } c.restore(); }
    c.restore();
    // the ledger under the picture, in step with the film
    const back = i < 2 ? 0 : a55, now = i >= 8 || i === 0 ? 0 : 1, p = i < 2 ? 0 : 1, f = p * (1 - .55 * drop - .45 * wash);
    const go = (a, b, e) => b + (a - b) * (i < 2 ? 0 : e);
    meter('plaster', go(L.plaster.then, L.plaster.now, 1 - drop), L.plaster.then, ' m²', 1); meter('red', go(L.red.then, L.red.now, 1 - drop), L.red.then, ' m', 0); meter('black', go(L.black.then, L.black.now, 1 - drop), L.black.then, ' m', 1); meter('signs', Math.round(go(L.signs.then, L.signs.now, 1 - .6 * drop - .4 * wash)), L.signs.then, '', 0);
    if (i === 1) for (const b of M.querySelectorAll('b')) b.textContent = 'not measured'; if (i === 1) for (const b of M.querySelectorAll('i')) b.style.width = 0;
    $('.when', root).textContent = i === 1 ? '1903, drawing' : i >= 2 && i <= 4 ? 'November 1955' : i === 5 || i === 6 ? '1956' : '2016';
  } });
  const ch = $('.choices', root); if (LOCAL && ch) { ch.innerHTML = '<span class="g">The panel of 1955 as <button type="button" aria-pressed="true">photograph</button><button type="button" aria-pressed="false">drawing</button></span>'; const [a, b] = ch.querySelectorAll('button'); const set = (ph) => { use = ph ? photo : drawn; a.setAttribute('aria-pressed', ph); b.setAttribute('aria-pressed', !ph); film.recaption(); }; a.onclick = () => set(true); b.onclick = () => set(false); }
  return { today, use, photo, drawn };
}
// The same place then and now: a curtain between 1955 and today, with zoom
export function curtain(root, pics) {
  const cv = $('canvas', root); let s = .5, v = { x: -1.68, z: .37, k: 1 }, drag = null;
  const im = pics.photo || pics.drawn;
  const draw = () => { const w = root.clientWidth, h = Math.max(200, Math.min(w / 4.2, innerHeight * .6)); cv.style.height = h + 'px'; const [c, W, H] = fit2d(cv), k = W / 7.7 * v.k; c.fillStyle = '#3b3b39'; c.fillRect(0, 0, W, H);
    for (const [p, a, b] of [[im, 0, s], [pics.today, s, 1]]) { c.save(); c.beginPath(); c.rect(a * W, 0, (b - a) * W, H); c.clip(); c.translate(W / 2 - v.x * k, H / 2 + v.z * k); c.scale(k, k); c.drawImage(p, CH.x0, -CH.z1, CH.x1 - CH.x0, CH.z1 - CH.z0); c.restore(); }
    c.fillStyle = '#c9a227'; c.fillRect(s * W - 1.5, 0, 3, H); c.beginPath(); c.arc(s * W, H / 2, 13, 0, 7); c.fill(); c.fillStyle = '#fff'; c.font = '600 13px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('‹ ›', s * W, H / 2); c.font = '600 14px system-ui'; c.shadowColor = '#000'; c.shadowBlur = 4; c.textAlign = 'left'; if (s > .1) c.fillText('1955', 12, 18); c.textAlign = 'right'; if (s < .9) c.fillText('today', W - 12, 18); };
  const P = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, r]; };
  root.onpointerdown = (e) => { const [x, , r] = P(e); drag = { on: Math.abs(x - s) * r.width < 26 ? 'c' : 'p', x: e.clientX, y: e.clientY }; root.setPointerCapture(e.pointerId); };
  root.onpointermove = (e) => { if (!drag) return; const [x, , r] = P(e); if (drag.on === 'c') s = clamp(x, .01, .99); else { const k = r.width / 7.7 * v.k; v.x = clamp(v.x - (e.clientX - drag.x) / k, -5.4, 2.1); v.z = clamp(v.z + (e.clientY - drag.y) / k, -.3, 1.05); drag.x = e.clientX; drag.y = e.clientY; } draw(); };
  root.onpointerup = root.onpointercancel = () => (drag = null);
  const go = (x, z, k) => { const a = { ...v }, t0 = performance.now(); const f = (n) => { const u = ease((n - t0) / 700); v = { x: mix(a.x, x, u), z: mix(a.z, z, u), k: Math.exp(mix(Math.log(a.k), Math.log(k), u)) }; draw(); if (u < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); };
  document.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => go(...b.dataset.go.split(',').map(Number))));
  new ResizeObserver(draw).observe(root); draw(); window.CURTAIN = { set: (q) => { s = q; draw(); }, go };
}
// Each red line: painted in 1955, on old plaster by Przypkowski's figures, measured today
export function lineChart(svg) {
  const NS = 'http://www.w3.org/2000/svg', el = (n, a, tx) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); if (tx !== undefined) e.textContent = tx; svg.append(e); return e; };
  const len = (P) => P.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - P[i][0], p[1] - P[i][1]), 0), today = {}; D.red_today.forEach((r) => (today['h' + r.line] = (today['h' + r.line] || 0) + len(r.P)));
  const slim = innerWidth < 700, rows = [...D.red_1955].reverse(), W = slim ? 420 : 1100, M = slim ? 58 : 200, X0 = slim ? 100 : 150, x = (m) => X0 + m * M, rh = 25; svg.setAttribute('viewBox', `0 0 ${W} ${rows.length * rh + 46}`);
  for (let m = 0; m <= 4; m++) { el('line', { x1: x(m), x2: x(m), y1: 8, y2: rows.length * rh + 12, stroke: '#e2dac6' }); el('text', { x: x(m), y: rows.length * rh + 30, 'text-anchor': 'middle', class: 'ax' }, m + ' m'); }
  rows.forEach((r, i) => { const y = 14 + i * rh, L5 = (r.given_cm || r.tape_cm) / 100, td = r.h ? today[r.h] : 0; el('text', { x: X0 - 10, y: y + 13, 'text-anchor': 'end', class: 'ax' }, r.h || (r.n === 1 ? 'top right, lost' : 'below h1, lost'));
    el('rect', { x: x(0), y, width: M * L5, height: 17, fill: '#eddcd8' }); if (td) el('rect', { x: x(0), y: y + 10, width: M * td, height: 7, fill: '#b0291c' }); if (r.old_cm != null) el('rect', { x: x(0), y, width: Math.max(1, M * r.old_cm / 100), height: 7, fill: '#002147' }); el('text', { x: x(L5) + 8, y: y + 13, class: 'ax' }, `${L5.toFixed(1)} → ${td.toFixed(1)}${slim ? '' : ' m'}`); });
}
