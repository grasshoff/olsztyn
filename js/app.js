// Olsztyn heliograph: inquiry tool. Wires the wall viewer, the overlay, the heliograph model and the fit.
import * as M from './helio-model.js';
import { WallViewer, Pyramid } from './viewer.js';
import { drawOverlay, COLORS } from './overlay.js';

const $ = (s, root = document) => root.querySelector(s);
function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v !== null && v !== undefined) e.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) e.append(c.nodeType ? c : document.createTextNode(c));
  return e;
}
const fmt = (v, d = 1) => (v === null || v === undefined || !Number.isFinite(v) ? '–' : v.toFixed(d));
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const ROMAN = { '-5': 'VII', '-4': 'VIII', '-3': 'IX', '-2': 'X', '-1': 'XI', 0: 'XII', 1: 'I', 2: 'II', 3: 'III', 4: 'IV', 5: 'V' };
const PARAM_UI = [
  // name, label, min, max, step, unit
  ['mirror_x', 'mirror X (along the wall)', -6, 6, 0.001, 'm'],
  ['mirror_y', 'mirror Y (in front of the wall)', -7, -1, 0.001, 'm'],
  ['mirror_z', 'mirror Z (height)', -5, 1, 0.001, 'm'],
  ['tilt_x', 'mirror tilt toward +X', -0.2, 0.2, 0.0001, ''],
  ['tilt_y', 'mirror tilt toward the wall', -0.2, 0.2, 0.0001, ''],
  ['dh_deg', 'ΔH, hour of line XII', -30, 30, 0.01, '°'],
  ['lon0_deg', 'λ0, longitude of line i = 0', -30, 30, 0.01, '°'],
  ['step', 'step between day lines', 1, 10, 0.001, ''],
  ['lat_deg', 'latitude φ', 53, 54.5, 0.0001, '°'],
  ['obl_deg', 'obliquity ε', 23.3, 23.7, 0.0001, '°'],
  ['wall_azimuth_deg', 'azimuth of +X', 110, 135, 0.001, '°'],
];
const LAYERS = [
  ['grid', 'Grid in metres'],
  ['targets', "Miałdun's targets 10–17"],
  ['origin', 'Origin (deep hole)'],
  ['fields', 'Plaster fields F1–F4 (where the lines are measured)'],
  ['measured', 'Lines measured on the plaster (red: day, violet: black lines)'],
  ['traces', 'Traces: straight, nature undecided'],
  ['rejected', 'Rejected candidates (cracks, numerals)'],
  ['p2017reg', '2017 points, re-registered to the paint'],
  ['p2017day', '2017 day-line points as transferred in 2017 (off by up to 4 cm)'],
  ['p2017hour', '2017 hour-line points as transferred in 2017'],
  ['modelDay', 'Model: day lines'],
  ['meridian', 'Model: meridian of the mirror (image at noon)'],
  ['modelHour', 'Model: hour lines'],
  ['residuals', 'Residuals of the measured lines to the model'],
  ['mialdun', 'Miałdun 2013, Tab. 2 (straight day lines)'],
  ['mine', 'My points'],
  ['stations', 'RTI stations'],
];
const MODES = [['Colour', 0], ['Relit', 1], ['Shading', 2], ['Specular', 3], ['Normals', 4], ['Depth', 5], ['Fine relief', 6], ['Certainty', 7]];

const S = {
  params: null,
  labels: 'lon2017',
  relief: false,
  preset: 'campaigns',
  layers: { grid: true, targets: true, origin: true, fields: false, measured: true, traces: true, rejected: false, p2017reg: false, points2017: false, p2017day: false, p2017hour: false, modelDay: true, meridian: false, modelHour: false, residuals: false, mialdun: false, mine: true, stations: true },
  residualScale: 5,
  model: null,
  residuals: null,
  stats: null,
  mine: { lines: [] },
  measuring: false,
  mineLine: 'h9',
  fit: { free: new Set(['mirror_x', 'mirror_y', 'mirror_z', 'dh_deg']), lines: null, source: 'measured', running: false, result: null },
  stations: [],
};
let D = {};
let viewer, octx, surfPlane, surfRelief, presets = [];

async function getJSON(u) {
  const r = await fetch(u, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${u}: ${r.status}`);
  return r.json();
}

function surf() {
  return S.relief ? surfRelief : surfPlane;
}

// ------------------------------------------------------------------ model lines and residuals
function insideWall(q) {
  return Math.abs(q[0]) < 12 && q[1] > -6 && q[1] < 6;
}
/** Fit A: every painted day line has its own declination. For the fitted mirror the values of the fit, for any other mirror
 *  the mean over the points of the line. */
function pieceDecs() {
  const A = D.measured.fitA, p = S.params;
  if (A.mirror.every((v, i) => Math.abs(v - p.mirror[i]) < 1e-6) && !p.tilt[0] && !p.tilt[1]) return A.dec_deg;
  const s = surf(), out = {};
  for (const l of D.measured.lines) {
    if (l.cls !== 'painted' || l.kind !== 'day' || !A.dec_deg[l.id]) continue;
    out[l.id] = [l.points.reduce((a, q) => a + M.inverse(p, q[0], q[1], s)[0], 0) / l.points.length * M.R2D];
  }
  return out;
}

// ------------------------------------------------------------------ the meridian: where the image stands at noon
const cotNorth = () => Math.tan((S.params.wall_azimuth_deg - 90) * M.D2R);
/** X of the meridian at the height of the deep hole. */
const meridianX = () => S.params.mirror[0] + S.params.mirror[1] * cotNorth();
function between(tab, x, of) {
  const i = Math.min(tab.length - 2, Math.max(0, tab.findIndex((q) => q[0] >= x) - 1)), a = tab[i], b = tab[i + 1];
  const t = Math.min(1, Math.max(0, (x - a[0]) / (b[0] - a[0])));
  const u = of(a), v = of(b);
  return Array.isArray(u) ? u.map((q, j) => q * (1 - t) + v[j] * t) : u * (1 - t) + v * t;
}
/** The noon line of the two campaigns: the red lines alone set it, no hole in the wall. */
const bestNoon = () => D.campaigns.meridian_X;
/** The best mirror whose meridian runs through X = x. */
const mirrorAt = (x) => between(D.meridian.profile, x, (q) => q[2]);
function setMeridian(x) {
  setLayer('meridian', true);
  S.preset = 'meridian'; S.labels = 'fitA';
  S.params = { ...M.cloneParams(presetOf('meridian').params), mirror: mirrorAt(x) };
  S.edited = Math.abs(x - bestNoon()) > 1e-6;
  syncModelPanel(); modelChanged();
}
function syncMeridian() {
  const inp = $('#merX');
  if (!inp || !S.params) return;
  const x = meridianX(), m = D.meridian, off = x - bestNoon(), cm = Math.round(off * 100);
  inp.value = x;
  $('#merVal').textContent = Math.abs(off) < 0.005 ? 'the best place' : `${Math.abs(cm)} cm ${off < 0 ? 'left' : 'right'} of it`;
  const known = S.labels === 'fitA' && Math.abs(x) <= 2 && mirrorAt(x).every((v, i) => Math.abs(v - S.params.mirror[i]) < 0.002);
  $('#merFit').textContent = known
    ? `Red lines miss their days by ${between(m.profile, x, (q) => q[1]).toFixed(2)} mm (best possible ${m.best.rms_mm.toFixed(2)}). With a line exactly every third day: ${between(m.rhythm.profile, x, (q) => q[1]).toFixed(1)} mm (best ${m.rhythm.best.rms_mm.toFixed(1)}).`
    : onCampaigns() ? 'This is the noon line of the two campaigns. Move the slider to try another place.'
    : 'The mirror was set by hand or by another fit; move the slider to return to the best mirror for a meridian.';
}
// ------------------------------------------------------------------ the two campaigns: every line on its day
const CAMPAIGN_NOTE = { A: 'h1–h4, h9–h11', B: 'h5–h8, h12–h14' };
/** The computed paths belong to one mirror; for any other mirror the lines go back to a declination of their own. */
const onCampaigns = () => S.preset === 'campaigns' && !S.edited;
function setLayer(k, on) {
  S.layers[k] = on;
  const cb = document.querySelector(`[data-layer="${k}"]`);
  if (cb) cb.checked = on;
}
function buildCampaignPanel() {
  const c = D.campaigns, mm = (v) => `${v.toFixed(1)} mm`;
  const row = (k) => h('p', { class: 'small' }, h('b', { style: `color:${COLORS['campaign' + k]}` }, `Campaign ${k}: `), `${CAMPAIGN_NOTE[k]}, on days ${c.lines.filter((l) => l.campaign === k).map((l) => l.day).join(', ')}.`);
  return section('secCampaigns', 'Two campaigns', true,
    h('p', { class: 'small' }, 'One mirror, two series of days. In each series a line was set every third day, with one pause. The two series stand half a day apart.'),
    row('A'), row('B'),
    h('p', { class: 'stat' }, `Two campaigns miss the lines by ${mm(c.rms_mm)}. One campaign on whole days: ${mm(c.one_campaign.whole_days_mm)}. A free day for every line: ${mm(c.free_mm)}.`),
    h('button', { class: 'btn', onclick: () => { setLayer('meridian', false); applyPreset('campaigns'); } }, 'Show the two campaigns'));
}
function buildMeridianPanel() {
  const m = D.meridian, cm = (v) => { const q = v - bestNoon(); return Math.abs(q) < 0.05 ? 'the best place' : `${Math.abs(q).toFixed(1)} m ${q < 0 ? 'left' : 'right'} of it`; };
  const inp = h('input', { type: 'range', id: 'merX', min: -2, max: 2, step: 0.01, value: 0 });
  inp.addEventListener('input', () => setMeridian(Number(inp.value)));
  return section('secMeridian', 'Try another meridian', false,
    h('p', { class: 'small' }, 'The white line: where the mirror throws the Sun at noon. Move it, and the mirror takes the best place for it. Distances are from the noon line of the two campaigns, which the red lines alone set; no hole in the wall is used.'),
    h('label', { class: 'row' }, h('span', { class: 'lab' }, 'at noon'), inp, h('span', { class: 'val', id: 'merVal', style: 'width:auto;white-space:nowrap' }, '')),
    h('p', { class: 'stat', id: 'merFit' }),
    h('button', { class: 'btn', onclick: () => { applyPreset('campaigns'); setLayer('meridian', true); modelChanged(); } }, 'Noon line of the two campaigns'),
    h('p', { class: 'small' }, `The directions of the ${m.lines} red lines allow it from ${cm(m.range95[0])} to ${cm(m.range95[1])} (95 %). If each campaign set its lines exactly every third day, only from ${cm(m.rhythm.range95[0])} to ${cm(m.rhythm.range95[1])}.`));
}

function computeModel() {
  const p = S.params, s = surf();
  const obl = p.obl_deg * M.D2R;
  const day = [];
  if (onCampaigns()) {
    for (const l of D.campaigns.lines) day.push({ label: `${l.line} · ${l.campaign} day ${l.day}`, lon: null, pts: l.path, equinox: false, small: true, color: COLORS['campaign' + l.campaign] });
  } else if (S.labels === 'fitA') {
    // every painted day line its own declination (fit A): the model line is drawn along its piece and 15 cm beyond
    const dec = pieceDecs();
    for (const l of D.measured.lines.filter((x) => x.cls === 'painted' && x.kind === 'day' && dec[x.id])) {
      const xs = l.points.map((q) => q[0]);
      const a = Math.min(...xs) - 0.15, b = Math.max(...xs) + 0.15;
      const pts = M.decLine(p, dec[l.id][0] * M.D2R, -115, 115, 461, s).filter((q) => q[0] >= a && q[0] <= b);
      day.push({ label: `${l.id} δ ${dec[l.id][0].toFixed(2)}°`, lon: null, pts, equinox: false, small: true });
    }
  } else if (S.labels === 'lon2017') {
    for (const l of D.lines.lines.filter((x) => x.kind === 'day')) {
      const lon = l.lon_deg_2017;
      const pts = M.decLine(p, M.astro.decFromLon(lon * M.D2R, obl), -115, 115, 231, s).filter(insideWall);
      day.push({ label: `${l.id}  λ ${lon}°`, lon, pts, equinox: lon === 0 });
    }
  } else {
    for (let i = -10; i <= 8; i++) {
      const lon = M.dayLineLonDeg(p, i);
      const pts = M.decLine(p, M.astro.decFromLon(lon * M.D2R, obl), -115, 115, 231, s).filter(insideWall);
      day.push({ label: `i ${i}  λ ${lon.toFixed(1)}°`, lon, pts, equinox: false });
    }
    const pts = M.decLine(p, 0, -115, 115, 231, s).filter(insideWall);
    day.push({ label: 'equinox λ 0°', lon: 0, pts, equinox: true });
  }
  const hour = [];
  for (let k = -5; k <= 5; k++) {
    const pts = M.hourLine(p, k, -75, 55, 131, s).filter(insideWall);
    hour.push({ label: `${ROMAN[k]}  (k ${k})`, k, pts });
  }
  const noon = [];
  for (let dec = -24; dec <= 24; dec += 0.5) { const q = M.spot(p, dec * M.D2R, 0, s); if (q && insideWall(q)) noon.push([q[0], q[1]]); }
  S.model = { day, hour, meridian: { pts: noon, label: 'meridian (noon)' } };
  syncMeridian();
  computeResiduals();
}

function measuredLines() {
  // the lines measured on the plaster; under fit A every painted day line keeps its own declination
  if (S.labels === 'fitA') {
    const dec = pieceDecs();
    const day = D.measured.lines.filter((l) => l.cls === 'painted' && l.kind === 'day' && dec[l.id]).map((l) => ({
      id: l.id, line2017: l.line_2017, kind: 'day', index: 0, lon_deg: null, dec_deg: dec[l.id][0], points: l.points,
    }));
    return [...day, ...M.linesFromData(D.detected, 'lon2017').filter((l) => l.kind === 'hour')];
  }
  return M.linesFromData(D.detected, S.labels);
}

function dataLines() {
  // the lines the fit and the residuals use: the lines measured on the plaster (default), the 2017 points as
  // transferred or re-registered, my points, or mine where present
  if (S.fit.source === 'measured' || S.labels === 'fitA') return measuredLines();
  const from2017 = M.linesFromData(S.fit.source === '2017reg' ? D.lines2017reg : D.lines, S.labels);
  const mine = S.mine.lines.filter((l) => l.points.length >= 2).map((l) => {
    const ref = D.lines.lines.find((x) => x.id === l.id);
    return {
      id: l.id, kind: ref.kind, index: ref.kind === 'day' ? ref.i_2017 : ref.k,
      lon_deg: ref.kind === 'day' && S.labels === 'lon2017' ? ref.lon_deg_2017 : null, points: l.points.map((q) => [q[0], q[1]]),
    };
  });
  if (S.fit.source === 'mine') return mine;
  if (S.fit.source === 'both') {
    const ids = new Set(mine.map((l) => l.id));
    return [...from2017.filter((l) => !ids.has(l.id)), ...mine];
  }
  return from2017;
}

function computeResiduals() {
  const p = S.params, s = surf();
  const res = [];
  let sd = 0, nd = 0, sh = 0, nh = 0;
  for (const l of dataLines()) {
    for (const q of l.points) {
      const r = M.residualVector(p, l, q[0], q[1], s);
      res.push({ q, foot: r.foot, d: r.d, id: l.id });
      if (l.kind === 'day') { sd += r.d * r.d; nd++; } else { sh += r.d * r.d; nh++; }
    }
  }
  S.residuals = res;
  S.stats = { day: nd ? Math.sqrt(sd / nd) * 1000 : null, hour: nh ? Math.sqrt(sh / nh) * 1000 : null, nd, nh };
  const st = $('#modelStats');
  if (st) st.textContent = `points to the model: day lines ${fmt(S.stats.day)} mm rms (${nd}), hour lines ${fmt(S.stats.hour)} mm rms (${nh})`;
}

let modelTimer = 0;
function modelChanged() {
  clearTimeout(modelTimer);
  modelTimer = setTimeout(() => {
    computeModel();
    redraw();
    saveHash();
  }, 30);
}

// ------------------------------------------------------------------ drawing
function redraw() {
  viewer.requestRender();
}
function drawAll() {
  drawOverlay(octx, viewer, D, {
    extent: S.extent,
    layers: { ...S.layers, points2017: S.layers.p2017day || S.layers.p2017hour },
    model: S.model, residuals: S.residuals, residualScale: S.residualScale, mine: S.mine, stations: S.stations,
  });
  drawPlan();
  // the light ball shows the lamps of the stations in view: redraw it when they change
  const key = stationsInView().map((st) => st.id).join(',');
  if (S.ball && key !== S.ballKey) { S.ballKey = key; S.ball.draw(); }
  const st = viewer.stats;
  $('#zoomInfo').textContent = `texel ${fmt(st.texelMm, st.texelMm < 1 ? 1 : 0)} mm · level ${st.level}/${viewer.alb.maxLevel} · ${fmt(viewer.view.s * 1000, viewer.view.s < 0.001 ? 2 : 1)} mm per screen pixel`;
}

// ------------------------------------------------------------------ readout
function julianDateText(jd) {
  const d = M.astro.julianCalendarDate(jd);
  return `${Math.floor(d.day)} ${MONTHS[d.month - 1]} ${d.year}`;
}
function readout(x, z) {
  const p = S.params, s = surf();
  const [dec, ha] = M.inverse(p, x, z, s);
  const lon = M.astro.lonFromDec(dec, p.obl_deg * M.D2R) * M.R2D;
  const lonA = 180 - lon;
  const jdEq = M.astro.jdOfLongitude(0, M.astro.jdJulianCalendar(p.year, 3, 11));
  const jdS = M.astro.jdOfLongitude(M.remEuclid(lon, 360), M.astro.jdJulianCalendar(p.year, 3, 11) + lon / 0.9856);
  const jdA = M.astro.jdOfLongitude(lonA, M.astro.jdJulianCalendar(p.year, 3, 11) + lonA / 0.9856);
  const t = 12 + ha * M.R2D / 15;
  const hh = Math.floor(M.remEuclid(t, 24)), mm = Math.floor((M.remEuclid(t, 24) - hh) * 60);
  const k = M.hourIndexAt(p, ha, dec);
  let dep = '';
  if (surfRelief.relief) {
    const y = M.yAt(surfRelief, x, z) - M.yAt(surfPlane, x, z);
    dep = Math.abs(y) > 0 ? ` · relief ${y > 0 ? '+' : ''}${(y * 1000).toFixed(1)} mm (+ into the wall)` : ' · relief unknown here';
  }
  const sp = M.sunP(p, dec, ha);
  const alt = Math.asin(Math.min(1, Math.max(-1, M.dirPToEnu(M.frameRot(p.wall_azimuth_deg), sp)[2]))) * M.R2D;
  $('#readout').innerHTML =
    `<b>X</b> ${x.toFixed(4)} m <b>Z</b> ${z.toFixed(4)} m${dep}<br>` +
    `<b>δ</b> ${(dec * M.R2D).toFixed(3)}° · <b>λ</b> ${lon.toFixed(2)}° — spring ${julianDateText(jdS)} (${(jdS - jdEq) >= 0 ? '+' : ''}${(jdS - jdEq).toFixed(1)} d), autumn ${julianDateText(jdA)}<br>` +
    `<b>H</b> ${(ha * M.R2D).toFixed(2)}° = ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')} apparent solar time · hour line k ${k >= 0 ? '+' : ''}${k.toFixed(2)} (${p.hour_system}) · Sun ${alt.toFixed(1)}° high`;
  const near = nearestMeasured(x, z, Math.max(0.006, viewer.view.s * 12));
  if (near) {
    const l = near.l;
    $('#readout').innerHTML += `<br><b>${l.id}</b>${l.numeral ? ' ' + l.numeral : ''} — ${l.cls === 'rejected' ? 'rejected candidate: ' + (l.reason || '') : l.cls}`
      + `${l.line_2017 ? ' · 2017 line ' + l.line_2017 : ''} · ${(near.d * 1000).toFixed(1)} mm from its centreline · length ${l.length_m.toFixed(2)} m, width ${fmt(l.width_mm)} mm, SNR ${fmt(l.snr)}`
      + `${l.pieces > 1 ? ' · ' + l.pieces + ' pieces' : ''}${l.note ? ' · ' + l.note : ''}`;
  }
  S.cursor = { x, z, dec, ha, sp };
  drawPlan();
}

/** The measured line (of the layers shown) whose centreline passes nearest to (x, z), within tol metres. */
function nearestMeasured(x, z, tol) {
  if (!D.measured) return null;
  const L = S.layers;
  let best = null;
  for (const l of D.measured.lines) {
    if (!((l.cls === 'painted' && L.measured) || (l.cls === 'trace' && L.traces) || (l.cls === 'rejected' && L.rejected))) continue;
    const P = l.points;
    for (let i = 1; i < P.length; i++) {
      const ax = P[i - 1][0], az = P[i - 1][1], bx = P[i][0], bz = P[i][1];
      const dx = bx - ax, dz = bz - az, n2 = dx * dx + dz * dz || 1e-12;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / n2));
      const d = Math.hypot(x - ax - t * dx, z - az - t * dz);
      if (d < tol && (!best || d < best.d)) best = { l, d };
    }
  }
  return best;
}

// ------------------------------------------------------------------ plan view
function drawPlan() {
  const svg = $('#plan');
  if (!svg || !S.params) return;
  const p = S.params;
  const W = 250, H = 170, x0 = -6.2, x1 = 4.8, ymax = 0.9;
  const k = W / (x1 - x0);
  const X = (x) => (x - x0) * k, Y = (y) => (ymax - y) * k;
  const rot = M.frameRot(p.wall_azimuth_deg);
  const north = M.dirEnuToP(rot, [0, 1, 0]);
  const parts = [];
  parts.push(`<rect x="0" y="0" width="${W}" height="${H}" rx="6" fill="rgba(0,33,71,0.88)" stroke="#c9a227" stroke-width="1"/>`);
  parts.push(`<line x1="${X(-5.5)}" y1="${Y(0)}" x2="${X(2.2)}" y2="${Y(0)}" stroke="#d9cfb8" stroke-width="4"/>`);
  parts.push(`<text x="${X(-5.4)}" y="${Y(0) - 7}" fill="#d9cfb8" font-size="10">wall (panel)</text>`);
  const mm = D.panel.mirror_mialdun_p;
  parts.push(`<circle cx="${X(mm[0])}" cy="${Y(mm[1])}" r="5" fill="none" stroke="#ffffff" stroke-width="1.2"/>`);
  if (S.layers.meridian) parts.push(`<line x1="${X(p.mirror[0])}" y1="${Y(p.mirror[1])}" x2="${X(meridianX())}" y2="${Y(0)}" stroke="#ffffff" stroke-width="1.4"/>`, `<text x="${X((p.mirror[0] + meridianX()) / 2) + 6}" y="${Y(p.mirror[1] / 2)}" fill="#ffffff" font-size="10">noon</text>`);
  parts.push(`<circle cx="${X(p.mirror[0])}" cy="${Y(p.mirror[1])}" r="4" fill="#c9a227"/>`);
  parts.push(`<text x="${X(p.mirror[0])}" y="${Y(p.mirror[1]) + 14}" text-anchor="middle" fill="#f2c14e" font-size="10">mirror</text>`);
  if (S.cursor) {
    const c = S.cursor;
    const wy = M.yAt(surf(), c.x, c.z);
    parts.push(`<line x1="${X(p.mirror[0])}" y1="${Y(p.mirror[1])}" x2="${X(c.x)}" y2="${Y(wy)}" stroke="#ffd84a" stroke-width="1.2"/>`);
    const sh = Math.hypot(c.sp[0], c.sp[1]);
    if (sh > 1e-6) {
      const L = 2.6;
      parts.push(`<line x1="${X(p.mirror[0])}" y1="${Y(p.mirror[1])}" x2="${X(p.mirror[0] + c.sp[0] / sh * L)}" y2="${Y(p.mirror[1] + c.sp[1] / sh * L)}" stroke="#ff9e57" stroke-width="1.2" stroke-dasharray="4 3"/>`);
      parts.push(`<text x="${X(p.mirror[0] + c.sp[0] / sh * L) + 3}" y="${Y(p.mirror[1] + c.sp[1] / sh * L)}" fill="#ff9e57" font-size="10">Sun</text>`);
    }
  }
  const nx = 22, ny = H - 32;
  parts.push(`<line x1="${nx}" y1="${ny}" x2="${nx + north[0] * 16}" y2="${ny - north[1] * 16}" stroke="#ffffff" stroke-width="1.5"/>`);
  parts.push(`<text x="${nx + north[0] * 22 - 3}" y="${ny - north[1] * 22 + 3}" fill="#ffffff" font-size="10">N</text>`);
  parts.push(`<text x="8" y="${H - 8}" fill="#9fb3c8" font-size="9.5">plan view · ring: Miałdun's mirror point</text>`);
  svg.innerHTML = parts.join('');
}

// ------------------------------------------------------------------ hash state
let hashTimer = 0;
function saveHash() {
  clearTimeout(hashTimer);
  hashTimer = setTimeout(() => {
    const v = viewer.view, L = viewer.shading.L;
    const q = new URLSearchParams();
    q.set('v', [v.cx.toFixed(5), v.cz.toFixed(5), v.s.toPrecision(4)].join(','));
    q.set('l', [L[0].toFixed(3), L[1].toFixed(3)].join(','));
    q.set('m', String(viewer.shading.mode));
    q.set('pre', S.preset);
    if (S.edited) q.set('p', btoa(JSON.stringify({ p: S.params, lab: S.labels, rel: S.relief })).replace(/=+$/, ''));
    history.replaceState(null, '', '#' + q.toString());
  }, 250);
}
function loadHash() {
  const q = new URLSearchParams(location.hash.slice(1));
  const out = {};
  if (q.get('v')) {
    const [cx, cz, s] = q.get('v').split(',').map(Number);
    if ([cx, cz, s].every(Number.isFinite)) out.view = { cx, cz, s };
  }
  if (q.get('l')) {
    const [u, v] = q.get('l').split(',').map(Number);
    if (Number.isFinite(u) && Number.isFinite(v)) out.light = [u, v];
  }
  if (q.get('m')) out.mode = Number(q.get('m'));
  if (q.get('pre')) out.preset = q.get('pre');
  if (q.get('p')) {
    try { out.custom = JSON.parse(atob(q.get('p'))); } catch { /* ignore */ }
  }
  return out;
}

// ------------------------------------------------------------------ panels
function section(id, title, open, ...body) {
  const d = h('details', { id, class: 'sec' }, h('summary', {}, title), h('div', { class: 'body' }, ...body));
  d.open = open;
  d.addEventListener('toggle', () => {
    if (d.open && id !== 'secCampaigns') document.querySelectorAll('details.sec').forEach((o) => { if (o !== d && o.id !== 'secCampaigns') o.open = false; });   // the campaigns stay beside the light
  });
  return d;
}

function stationsInView() {
  if (!viewer || !S.layers.stations) return [];
  const [x0, zb, x1, zt] = viewer.visibleWorld();
  return S.stations.filter((st) => {
    const [a, t, b, bt] = st.nr.extent();
    return st.visible && b > x0 && a < x1 && t > zb && bt < zt;
  });
}

function lightBall() {
  const c = h('canvas', { width: 300, height: 300, class: 'ball', title: 'Drag to set the direction of the light' });
  const ctx = c.getContext('2d');
  const info = h('div', { class: 'small' });
  const draw = () => {
    const [u, v, w] = viewer.shading.L;
    const n = Math.hypot(u, v, w);
    const L = [u / n, v / n, w / n];
    const img = ctx.createImageData(300, 300);
    for (let j = 0; j < 300; j++) for (let i = 0; i < 300; i++) {
      const x = (i - 150) / 140, y = (150 - j) / 140, r2 = x * x + y * y, o = (j * 300 + i) * 4;
      if (r2 > 1) { img.data[o + 3] = 0; continue; }
      const z = Math.sqrt(1 - r2);
      const d = Math.max(0, x * L[0] + y * L[1] + z * L[2]);
      const g = 30 + 200 * d;
      img.data[o] = g * 0.95; img.data[o + 1] = g * 0.9; img.data[o + 2] = g * 0.8; img.data[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    // the lamps of the stations in view: where the light of the photographs came from
    for (const st of stationsInView()) for (const l of st.meta.lights_chart) {
      ctx.beginPath();
      ctx.arc(150 + l[0] * 140, 150 - l[1] * 140, 4, 0, 2 * Math.PI);
      ctx.fillStyle = '#e8c25a';
      ctx.globalAlpha = 0.85;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.beginPath();
    ctx.arc(150 + L[0] * 140, 150 - L[1] * 140, 9, 0, 2 * Math.PI);
    ctx.fillStyle = '#c9a227';
    ctx.fill();
    ctx.strokeStyle = '#002147';
    ctx.lineWidth = 3;
    ctx.stroke();
    const az = Math.atan2(L[1], L[0]) * M.R2D, el = Math.asin(L[2]) * M.R2D;
    const dir = Math.hypot(L[0], L[1]) < 0.05 ? 'from the front' : `from ${['the right', 'the upper right', 'above', 'the upper left', 'the left', 'the lower left', 'below', 'the lower right'][Math.round(M.remEuclid(az, 360) / 45) % 8]}`;
    info.textContent = `light ${dir}, ${el.toFixed(0)}° above the wall plane (azimuth ${M.remEuclid(az, 360).toFixed(0)}° from +X)`;
    const inView = stationsInView();
    if (inView.length) info.textContent += ` · lamp station${inView.length > 1 ? 's' : ''} ${inView.map((st) => st.id).join(', ')} in view (its lamps as dots)`;
  };
  const set = (ev) => {
    const r = c.getBoundingClientRect();
    let x = ((ev.clientX - r.left) / r.width * 300 - 150) / 140, y = (150 - (ev.clientY - r.top) / r.height * 300) / 140;
    const m = Math.hypot(x, y);
    if (m > 0.999) { x /= m / 0.999; y /= m / 0.999; }
    viewer.setShading({ L: [x, y, Math.sqrt(Math.max(0, 1 - x * x - y * y))] });
    draw();
    saveHash();
  };
  let drag = false;
  c.addEventListener('pointerdown', (e) => { drag = true; c.setPointerCapture(e.pointerId); set(e); });
  c.addEventListener('pointermove', (e) => { if (drag) set(e); });
  c.addEventListener('pointerup', () => { drag = false; });
  let sweep = null;
  const sweepBtn = h('button', {
    class: 'btn', onclick: () => {
      if (sweep) { cancelAnimationFrame(sweep); sweep = null; sweepBtn.textContent = 'Sweep the light around'; return; }
      sweepBtn.textContent = 'Stop the sweep';
      const L0 = viewer.shading.L;
      const el = Math.asin(Math.min(1, L0[2] / Math.hypot(...L0)));
      let az = Math.atan2(L0[1], L0[0]);
      let t0 = performance.now();
      const step = (t) => {
        az += (t - t0) / 1000 * 0.6;
        t0 = t;
        viewer.setShading({ L: [Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), Math.sin(el)] });
        draw();
        sweep = requestAnimationFrame(step);
      };
      sweep = requestAnimationFrame(step);
    },
  }, 'Sweep the light around');
  return { el: h('div', {}, c, info, sweepBtn), draw };
}

function slider(label, min, max, step, value, oninput, unit = '') {
  const out = h('span', { class: 'val' }, String(value) + unit);
  const inp = h('input', { type: 'range', min, max, step, value });
  inp.addEventListener('input', () => {
    out.textContent = inp.value + unit;
    oninput(Number(inp.value));
  });
  return h('label', { class: 'row' }, h('span', { class: 'lab' }, label), inp, out);
}

function buildLightPanel() {
  const ball = lightBall();
  S.ball = ball;
  const modeBar = h('div', { class: 'seg' }, ...MODES.map(([name, m]) => h('button', {
    class: 'segbtn' + (viewer.shading.mode === m ? ' on' : ''), 'data-mode': m,
    onclick: (e) => {
      viewer.setShading({ mode: m });
      document.querySelectorAll('.segbtn').forEach((b) => b.classList.toggle('on', Number(b.dataset.mode) === m));
      $('#specRows').hidden = m !== 3;
      $('#depRows').hidden = m !== 5;
      $('#fineRows').hidden = m !== 6;
      $('#certRows').hidden = m !== 7;
      saveHash();
    },
  }, name)));
  return section('secLight', 'Light', true,
    h('p', { class: 'small' }, 'Relit from the normals of the photogrammetric mesh (0.8 mm) over the colour of the controlled orthophotos (0.2 mm). Where the 2017 lamp stations cover the wall, their own normals and colour (0.1 mm) take over: move the light anywhere.'),
    h('div', { class: 'quick', id: 'goStations' }),
    modeBar, ball.el,
    slider('exposure', 0.5, 4, 0.05, viewer.shading.gain, (v) => viewer.setShading({ gain: v })),
    slider('relief ×', 1, 8, 0.5, viewer.shading.relief, (v) => viewer.setShading({ relief: v })),
    slider('ambient', 0, 0.8, 0.01, viewer.shading.amb, (v) => viewer.setShading({ amb: v })),
    h('div', { id: 'specRows', hidden: true },
      slider('specular', 0, 2, 0.01, viewer.shading.spec, (v) => viewer.setShading({ spec: v })),
      slider('shininess', 2, 200, 1, viewer.shading.shine, (v) => viewer.setShading({ shine: v }))),
    h('div', { id: 'depRows', hidden: true },
      slider('depth range ±', 2, 60, 1, viewer.shading.depRange, (v) => viewer.setShading({ depRange: v }), ' mm'),
      h('p', { class: 'small' }, 'Red stands out of the plane of the targets, blue lies behind it; dark where the mesh has no surface.')),
    h('div', { id: 'fineRows', hidden: true },
      slider('range ±', 0.05, 1, 0.05, viewer.shading.fineRange, (v) => viewer.setShading({ fineRange: v }), ' mm'),
      h('p', { class: 'small' }, 'Height against the surroundings (6 mm): blue is cut into the plaster, red stands on it. Lamp stations only.')),
    h('div', { id: 'certRows', hidden: true },
      h('p', { class: 'small' }, 'Standard error of the measured slope: pale under 5°, gold 10°, red 20° and more. Lamp stations only.')));
}

function buildLayersPanel() {
  return section('secLayers', 'Layers', false,
    ...LAYERS.map(([k, label]) => {
      const cb = h('input', { type: 'checkbox', 'data-layer': k });
      cb.checked = !!S.layers[k];
      cb.addEventListener('change', () => {
        S.layers[k] = cb.checked;
        if (k === 'stations') for (const st of viewer.stations) st.visible = cb.checked;
        redraw();
      });
      return h('label', { class: 'check' }, cb, h('span', { class: 'swatch', style: `background:${{ fields: COLORS.field, measured: `linear-gradient(90deg, ${COLORS.measuredDay} 50%, ${COLORS.measuredHour} 50%)`, traces: COLORS.trace, rejected: COLORS.rejected, p2017reg: '#ffffff', p2017day: COLORS.p2017day, p2017hour: COLORS.p2017hour, modelDay: COLORS.day, meridian: COLORS.meridian, modelHour: COLORS.hour, residuals: COLORS.resid, mialdun: COLORS.mialdun, stations: COLORS.station }[k] || 'transparent'}` }), label);
    }),
    slider('residuals × ', 1, 20, 1, S.residualScale, (v) => { S.residualScale = v; redraw(); }));
}

function presetOf(name) {
  return presets.find((p) => p.name === name);
}

function applyPreset(name) {
  const pr = presetOf(name) || presets[0];
  S.preset = pr.name;
  S.params = M.cloneParams(pr.params);
  S.labels = pr.labels;
  S.edited = false;
  syncModelPanel();
  modelChanged();
}

function syncModelPanel() {
  const p = S.params;
  for (const [name] of PARAM_UI) {
    const row = document.querySelector(`[data-param="${name}"]`);
    if (!row) continue;
    const v = M.getParam(p, name);
    row.querySelector('input[type=range]').value = v;
    row.querySelector('input[type=number]').value = +v.toFixed(6);
  }
  $('#selHours').value = p.hour_system;
  $('#selLabels').value = S.labels;
  $('#selUnit').value = p.step_unit;
  $('#inpYear').value = p.year;
  $('#cbRelief').checked = S.relief;
  $('#selPreset').value = S.preset;
  const pr = presetOf(S.preset);
  $('#presetNote').textContent = pr ? pr.note + (pr.rms_mm ? ` — fit: rms ${fmt(pr.rms_mm)} mm (day lines ${fmt(pr.day_rms_mm)}, hour lines ${fmt(pr.hour_rms_mm)})` : '') : '';
  $('#indexRows').hidden = S.labels !== 'index';
}

function buildModelPanel() {
  const sel = h('select', { id: 'selPreset' }, ...presets.map((p) => h('option', { value: p.name }, p.title || p.name)));
  sel.addEventListener('change', () => applyPreset(sel.value));
  const edited = () => { S.edited = true; modelChanged(); };
  const hours = h('select', { id: 'selHours' }, ...M.HOUR_SYSTEMS.map((x) => h('option', { value: x }, {
    equatorial: 'equal hours from the meridian', temporal: 'unequal (temporal) hours', babylonian: 'equal hours from sunrise', italian: 'equal hours from sunset',
  }[x])));
  hours.addEventListener('change', () => { S.params.hour_system = hours.value; edited(); });
  const labels = h('select', { id: 'selLabels' }, h('option', { value: 'fitA' }, 'declination of each measured line '), h('option', { value: 'lon2017' }, 'longitudes of the 2017 analysis'), h('option', { value: 'index' }, 'λ = λ0 + i · step'));
  labels.addEventListener('change', () => { S.labels = labels.value; $('#indexRows').hidden = S.labels !== 'index'; edited(); });
  const unit = h('select', { id: 'selUnit' }, h('option', { value: 'degrees' }, 'step in degrees of longitude'), h('option', { value: 'days_mean' }, 'step in days (mean Sun)'), h('option', { value: 'days_true' }, 'step in days (true Sun of the year)'));
  unit.addEventListener('change', () => { S.params.step_unit = unit.value; edited(); });
  const year = h('input', { type: 'number', id: 'inpYear', min: 1400, max: 1700, step: 1, value: 1517 });
  year.addEventListener('change', () => { S.params.year = Number(year.value); edited(); });
  const relief = h('input', { type: 'checkbox', id: 'cbRelief' });
  relief.addEventListener('change', () => { S.relief = relief.checked; edited(); });
  const rows = PARAM_UI.map(([name, label, min, max, step, u]) => {
    const r = h('input', { type: 'range', min, max, step });
    const n = h('input', { type: 'number', min, max, step, class: 'num' });
    r.addEventListener('input', () => { n.value = r.value; M.setParam(S.params, name, Number(r.value)); edited(); });
    n.addEventListener('change', () => { r.value = n.value; M.setParam(S.params, name, Number(n.value)); edited(); });
    const row = h('div', { class: 'prow', 'data-param': name }, h('div', { class: 'plab' }, label, u ? h('span', { class: 'unit' }, ` (${u})`) : ''), h('div', { class: 'pctl' }, r, n));
    if (name === 'lon0_deg' || name === 'step') row.classList.add('indexOnly');
    return row;
  });
  const idx = h('div', { id: 'indexRows' }, unit, ...rows.filter((r) => r.classList.contains('indexOnly')), h('label', { class: 'row' }, h('span', { class: 'lab' }, 'year (true Sun)'), year));
  return section('secModel', 'Model', false,
    h('label', { class: 'row' }, h('span', { class: 'lab' }, 'start from'), sel),
    h('p', { class: 'small', id: 'presetNote' }),
    h('label', { class: 'row' }, h('span', { class: 'lab' }, 'hour lines'), hours),
    h('label', { class: 'row' }, h('span', { class: 'lab' }, 'day lines'), labels),
    idx,
    ...rows.filter((r) => !r.classList.contains('indexOnly')),
    h('label', { class: 'check' }, relief, 'the light meets the measured relief, not the plane'),
    h('p', { class: 'stat', id: 'modelStats' }),
    h('button', { class: 'btn', onclick: () => applyPreset(S.preset) }, 'Back to the start values'));
}

function buildFitPanel() {
  const all = D.lines.lines.map((l) => l.id);
  S.fit.lines = new Set(all);
  const chips = (items, set, cls) => h('div', { class: 'chips' }, ...items.map((id) => {
    const b = h('button', { class: `chip ${cls}` + (set.has(id) ? ' on' : '') }, id);
    b.addEventListener('click', () => { if (set.has(id)) set.delete(id); else set.add(id); b.classList.toggle('on', set.has(id)); });
    return b;
  }));
  const lineChips = chips(all, S.fit.lines, 'line');
  const quick = (ids) => {
    S.fit.lines.clear();
    ids.forEach((i) => S.fit.lines.add(i));
    lineChips.querySelectorAll('.chip').forEach((b) => b.classList.toggle('on', S.fit.lines.has(b.textContent)));
  };
  const src = h('select', {}, h('option', { value: 'measured' }, 'the lines measured on the plaster'), h('option', { value: '2017reg' }, 'the 2017 points, re-registered'), h('option', { value: '2017' }, 'the 2017 points as transferred (off by up to 4 cm)'), h('option', { value: 'mine' }, 'my points'), h('option', { value: 'both' }, 'my points where I measured a line, else 2017'));
  src.value = S.fit.source;
  src.addEventListener('change', () => { S.fit.source = src.value; computeResiduals(); redraw(); });
  const run = h('button', { class: 'btn primary', onclick: runFit }, 'Fit the free parameters');
  return section('secFit', 'Fit', false,
    h('p', { class: 'small' }, 'Robust least squares (Cauchy weights) of the distances of the measured points to their model lines on the wall, with the covariance of the estimates. The model and the fit are the same code as the Rust library (checked against it). Under “declination of each measured line (fit A)” the declinations stay fixed at the values of fit A; the lines are chosen by their 2017 names.'),
    h('label', { class: 'row' }, h('span', { class: 'lab' }, 'points'), src),
    h('div', { class: 'small' }, 'lines'),
    h('div', { class: 'quick' },
      h('button', { class: 'mini', onclick: () => quick(all) }, 'all'),
      h('button', { class: 'mini', onclick: () => quick(all.filter((i) => i.startsWith('h'))) }, 'day lines'),
      h('button', { class: 'mini', onclick: () => quick(all.filter((i) => i.startsWith('v'))) }, 'hour lines')),
    lineChips,
    h('div', { class: 'small' }, 'free parameters'),
    chips(M.PARAM_NAMES, S.fit.free, 'par'),
    run,
    h('div', { id: 'fitOut' }));
}

let worker = null;
function runFit() {
  if (S.fit.running) return;
  const free = M.PARAM_NAMES.filter((n) => S.fit.free.has(n));
  if (!free.length) { $('#fitOut').textContent = 'Choose at least one free parameter.'; return; }
  const lines = dataLines().filter((l) => S.fit.lines.has(l.line2017 || l.id));
  if (!lines.length) { $('#fitOut').textContent = 'No measured line is selected.'; return; }
  if (!worker) worker = new Worker(new URL('./fit-worker.js', import.meta.url), { type: 'module' });
  S.fit.running = true;
  $('#fitOut').textContent = 'fitting …';
  worker.onmessage = (e) => {
    const m = e.data;
    if (m.type === 'progress') { $('#fitOut').textContent = `fitting … round ${m.round + 1}, iteration ${m.iter}`; return; }
    S.fit.running = false;
    if (m.type === 'error') { $('#fitOut').textContent = 'The fit failed: ' + m.message; return; }
    const r = m.result;
    S.params = M.cloneParams(r.params);
    S.edited = true;
    syncModelPanel();
    modelChanged();
    const est = h('table', { class: 'tab' }, h('tr', {}, h('th', {}, 'parameter'), h('th', {}, 'estimate'), h('th', {}, '± σ')),
      ...r.free.map((n, k) => h('tr', {}, h('td', {}, n), h('td', {}, r.estimate[k].toFixed(5)), h('td', {}, r.stderr[k].toPrecision(2)))));
    const strong = [];
    r.free.forEach((a, i) => r.free.forEach((b, j) => { if (j > i && Math.abs(r.corr[i][j]) > 0.9) strong.push(`${a}–${b} ${r.corr[i][j].toFixed(2)}`); }));
    const per = h('div', { class: 'chips' }, ...r.per_line_rms_m.map(([id, v]) => h('span', { class: 'chip res', style: `background:${v * 1000 < 10 ? '#2e6b3a' : v * 1000 < 30 ? '#7a6a1e' : '#7a2b1e'}` }, `${id} ${(v * 1000).toFixed(1)}`)));
    $('#fitOut').replaceChildren(
      h('p', { class: 'stat' }, `${r.n_samples} points · rms ${(r.rms_m * 1000).toFixed(1)} mm · robust scale ${(r.robust_scale_m * 1000).toFixed(1)} mm · ${r.converged ? 'converged' : 'not converged'} after ${r.iterations} steps (${(m.ms / 1000).toFixed(1)} s)`),
      est,
      strong.length ? h('p', { class: 'small warn' }, 'strongly correlated: ' + strong.join(', ')) : '',
      h('div', { class: 'small' }, 'rms per line (mm)'), per);
  };
  worker.postMessage({ cmd: 'fit', params: S.params, free, lines, useRelief: S.relief, plane: D.panel.plane, relief: S.relief ? surfRelief.relief : null, rounds: 4 });
}

// ------------------------------------------------------------------ measuring
function loadMine() {
  try { S.mine = JSON.parse(localStorage.getItem('helio.mine') || '{"lines":[]}'); } catch { S.mine = { lines: [] }; }
}
function saveMine() {
  localStorage.setItem('helio.mine', JSON.stringify(S.mine));
  updateMineList();
  computeResiduals();
  redraw();
}
function mineLine(id) {
  let l = S.mine.lines.find((x) => x.id === id);
  if (!l) { l = { id, points: [] }; S.mine.lines.push(l); }
  return l;
}
function updateMineList() {
  const box = $('#mineList');
  if (!box) return;
  box.replaceChildren(...S.mine.lines.filter((l) => l.points.length).map((l) => h('div', { class: 'small' }, `${l.id}: ${l.points.length} points`)));
}
function exportMine() {
  const ref = Object.fromEntries(D.lines.lines.map((l) => [l.id, l]));
  const out = {
    source: `measured in the inquiry tool on the controlled chart, ${new Date().toISOString().slice(0, 10)}`,
    frame: D.lines.frame,
    lines: S.mine.lines.filter((l) => l.points.length).map((l) => ({ ...Object.fromEntries(Object.entries(ref[l.id]).filter(([k]) => k !== 'points')), points: l.points })),
  };
  const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(out, null, 1)], { type: 'application/json' })), download: 'lines_measured.json' });
  a.click();
}
function buildMeasurePanel() {
  const sel = h('select', {}, ...D.lines.lines.map((l) => h('option', { value: l.id }, `${l.id} (${l.kind === 'day' ? 'day line' : 'hour line'})`)));
  sel.value = S.mineLine;
  sel.addEventListener('change', () => { S.mineLine = sel.value; });
  const tog = h('button', { class: 'btn' }, 'Start measuring');
  tog.addEventListener('click', () => {
    S.measuring = !S.measuring;
    tog.textContent = S.measuring ? 'Stop measuring' : 'Start measuring';
    tog.classList.toggle('primary', S.measuring);
    $('#stage').classList.toggle('measuring', S.measuring);
  });
  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true });
  file.addEventListener('change', async () => {
    const t = await file.files[0].text();
    const j = JSON.parse(t);
    for (const l of j.lines || []) mineLine(l.id).points = l.points.map((q) => [q[0], q[1]]);
    saveMine();
  });
  return section('secMeasure', 'Measure', false,
    h('p', { class: 'small' }, 'Measure a line on the controlled chart: choose the line, start measuring, and click on the centre of the paint; zoom in for precision (the chart has 0.2 mm per texel). The points stay in this browser and can be exported in the format of the line files, which the fit and the Rust library read.'),
    h('label', { class: 'row' }, h('span', { class: 'lab' }, 'line'), sel),
    tog,
    h('div', { class: 'quick' },
      h('button', { class: 'mini', onclick: () => { const l = mineLine(S.mineLine); l.points.pop(); saveMine(); } }, 'remove last point'),
      h('button', { class: 'mini', onclick: () => { mineLine(S.mineLine).points = []; saveMine(); } }, 'clear this line'),
      h('button', { class: 'mini', onclick: exportMine }, 'export JSON'),
      h('button', { class: 'mini', onclick: () => file.click() }, 'import JSON')),
    file,
    h('div', { id: 'mineList' }));
}

function buildAboutPanel() {
  return section('secAbout', 'About the data', false,
    h('div', { class: 'small prose', id: 'about' }));
}

// ------------------------------------------------------------------ interaction
function wireStage() {
  const stage = $('#stage');
  const pointers = new Map();
  let last = null, moved = 0;
  stage.addEventListener('pointerdown', (e) => {
    stage.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    last = [e.clientX, e.clientY];
    moved = 0;
  });
  stage.addEventListener('pointermove', (e) => {
    const r = stage.getBoundingClientRect();
    const px = e.clientX - r.left, py = e.clientY - r.top;
    if (pointers.has(e.pointerId)) {
      const prev = pointers.get(e.pointerId);
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const d0 = Math.hypot(a[0] - b[0], a[1] - b[1]);
        pointers.set(e.pointerId, [e.clientX, e.clientY]);
        const [c, d] = [...pointers.values()];
        const d1 = Math.hypot(c[0] - d[0], c[1] - d[1]);
        if (d0 > 0 && d1 > 0) viewer.zoomAt((c[0] + d[0]) / 2 - r.left, (c[1] + d[1]) / 2 - r.top, d0 / d1);
      } else {
        viewer.panBy(e.clientX - prev[0], e.clientY - prev[1]);
        pointers.set(e.pointerId, [e.clientX, e.clientY]);
      }
      moved += Math.hypot(e.clientX - last[0], e.clientY - last[1]);
      last = [e.clientX, e.clientY];
    }
    const [x, z] = viewer.screenToWorld(px, py);
    readout(x, z);
  });
  const up = (e) => {
    if (pointers.has(e.pointerId) && moved < 4 && S.measuring && pointers.size === 1) {
      const r = stage.getBoundingClientRect();
      const [x, z] = viewer.screenToWorld(e.clientX - r.left, e.clientY - r.top);
      mineLine(S.mineLine).points.push([+x.toFixed(5), +z.toFixed(5)]);
      saveMine();
    }
    pointers.delete(e.pointerId);
    saveHash();
  };
  stage.addEventListener('pointerup', up);
  stage.addEventListener('pointercancel', (e) => pointers.delete(e.pointerId));
  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = stage.getBoundingClientRect();
    const f = Math.exp((e.ctrlKey ? e.deltaY * 3 : e.deltaY) * 0.0018);
    viewer.zoomAt(e.clientX - r.left, e.clientY - r.top, f);
    saveHash();
  }, { passive: false });
  stage.addEventListener('dblclick', (e) => {
    const r = stage.getBoundingClientRect();
    viewer.zoomAt(e.clientX - r.left, e.clientY - r.top, e.shiftKey ? 2.5 : 0.4);
  });
  window.addEventListener('keydown', (e) => {
    if (e.target.closest('input, select, textarea')) return;
    const [w, hh] = viewer.size();
    if (e.key === '+' || e.key === '=') viewer.zoomAt(w / 2, hh / 2, 0.6);
    else if (e.key === '-') viewer.zoomAt(w / 2, hh / 2, 1 / 0.6);
    else if (e.key === '0') viewer.fitAll();
    else if (e.key === 'ArrowLeft') viewer.panBy(80, 0);
    else if (e.key === 'ArrowRight') viewer.panBy(-80, 0);
    else if (e.key === 'ArrowUp') viewer.panBy(0, 80);
    else if (e.key === 'ArrowDown') viewer.panBy(0, -80);
    else return;
    saveHash();
  });
  $('#zoomIn').addEventListener('click', () => { const [w, hh] = viewer.size(); viewer.zoomAt(w / 2, hh / 2, 0.5); });
  $('#zoomOut').addEventListener('click', () => { const [w, hh] = viewer.size(); viewer.zoomAt(w / 2, hh / 2, 2); });
  $('#zoomAll').addEventListener('click', () => viewer.fitAll(true));
  $('#copyLink').addEventListener('click', async () => {
    saveHash();
    await new Promise((r) => setTimeout(r, 300));
    try { await navigator.clipboard.writeText(location.href); $('#copyLink').textContent = 'Link copied'; } catch { $('#copyLink').textContent = 'Copy the address bar'; }
    setTimeout(() => { $('#copyLink').textContent = 'Link to this view'; }, 1800);
  });
}

// ------------------------------------------------------------------ RTI stations
async function loadStations() {
  let list;
  try { list = await getJSON('rti/stations.json'); } catch { return; }
  for (const st of list.stations) {
    try {
      const [al, nr, hd] = await Promise.all(['al', 'nr', 'hd'].map((k) => Pyramid.load(`rti/${st.id}/${k}`)));
      const entry = { id: st.id, al, nr, hd, meta: st, visible: S.layers.stations, footprint: st.footprint, n: st.n_lights };
      viewer.addStation(entry);
      S.stations.push(entry);
    } catch (e) {
      console.warn('station', st.id, e);
    }
  }
}

/** One button per lamp station: the view goes there. */
function stationButtons() {
  $('#goStations').append(h('span', { class: 'small' }, 'lamp station'), ...[...S.stations].sort((a, b) => a.nr.extent()[0] - b.nr.extent()[0]).map((st) => h('button', {
    class: 'mini', title: `${st.n} lamps, slopes known to ${st.meta.normal_error_deg_median.toFixed(0)}°`,
    onclick: () => { const [x0, zt, x1, zb] = st.nr.extent(); viewer.fitRect(x0, zb, x1, zt); S.ball.draw(); },
  }, st.id)));
}

// ------------------------------------------------------------------ start
async function main() {
  const [panel, lines, mialdun, fits, reliefMeta, about, measured, detected, fitsDet, meridian, campaigns] = await Promise.all([
    getJSON('data/panel.json'), getJSON('data/lines_2017_checked.json'), getJSON('data/mialdun.json'),
    getJSON('data/fits.json'), getJSON('data/relief_4mm.json'), fetch('about.html').then((r) => (r.ok ? r.text() : '')),
    getJSON('data/measured.json'), getJSON('data/lines_detected.json'), getJSON('data/fits_detected.json'), getJSON('data/meridian.json'), getJSON('data/campaigns.json'),
  ]);
  // the 2017 points moved by the re-registration (similarity) onto the paint, in the format of the line file
  const reg = {};
  for (const q of measured.points_2017) (reg[q.line] ||= []).push(q.reg);
  const lines2017reg = { ...lines, lines: lines.lines.map((l) => ({ ...l, points: reg[l.id] || [] })) };
  D = { panel, lines, mialdun, fits, measured, detected, fitsDet, lines2017reg, meridian, campaigns };
  const reliefBuf = await (await fetch('data/relief_4mm.bin')).arrayBuffer();
  const relief = M.reliefFromInt16(reliefBuf, reliefMeta.grid);
  surfPlane = M.makeSurface(panel.plane);
  surfRelief = M.makeSurface(panel.plane, relief);
  const start = { ...M.defaultParams(), wall_azimuth_deg: panel.frame.azimuth_x_deg, mirror: [...panel.mirror_mialdun_p], dh_deg: 7.4 };
  const A = measured.fitA;
  presets = [
    { name: 'campaigns', title: 'Two campaigns, every third day', note: 'One mirror and one starting moment for each campaign, fitted to the 14 red lines as measured in the original photographs (22 December 2026). The path of each line is that of the Sun on its day, with refraction.', labels: 'fitA',
      params: { ...M.defaultParams(), lat_deg: 53 + 46 / 60 + 36 / 3600, obl_deg: 23.495, wall_azimuth_deg: panel.frame.azimuth_x_deg, mirror: [...campaigns.mirror], tilt: [0, 0], dh_deg: 0 } },
    { name: 'meridian', title: 'Free days, noon line held in place', note: 'The best mirror for the chosen place of the noon line, at first that of the two campaigns; each day line has its own declination. Fitted to the red lines as measured in the original photographs (22 December 2026).', labels: 'fitA',
      params: { ...M.defaultParams(), lat_deg: 53 + 46 / 60 + 36 / 3600, obl_deg: 23.495, wall_azimuth_deg: panel.frame.azimuth_x_deg, mirror: between(meridian.profile, campaigns.meridian_X, (q) => q[2]), tilt: [0, 0], dh_deg: 0 } },
    { name: 'fitA', title: `Measured lines, fit A: one mirror, each day line its own δ (${A.rms_mm.toFixed(1)} mm)`, note: `Fitted to the ${A.n} points of the 23 painted day lines measured on the plaster: ${A.note}. Mirror (${A.mirror.map((v) => v.toFixed(3)).join(', ')}) m ± (${A.mirror_se.map((v) => v.toFixed(2)).join(', ')}). The hour lines drawn are the equal hours of this mirror from the meridian (ΔH = 0); the black lines on the wall do not follow them.`, labels: 'fitA', rms_mm: A.rms_mm, day_rms_mm: A.rms_mm, hour_rms_mm: null,
      params: { ...M.defaultParams(), lat_deg: 53 + 46 / 60 + 36 / 3600, obl_deg: 23.495, wall_azimuth_deg: panel.frame.azimuth_x_deg, mirror: [...A.mirror], tilt: [0, 0], dh_deg: 0 } },
    ...fitsDet.presets.map((p) => ({ ...p, title: `measured lines, fit: ${p.name.slice(2)} (${fmt(p.rms_mm)} mm)` })),
    { name: 'gf2017', title: "Miałdun's mirror, ΔH 7.4° (2017 reading)", note: "Mirror at Miałdun's surveyed point, horizontal; day lines at the longitudes of the 2017 analysis; equal hours shifted by ΔH = 7.4° (Graßhoff and Fischer 2017).", labels: 'lon2017', params: start },
    ...fits.presets.map((p) => ({ ...p, title: `2017 points as transferred, fit: ${p.name}` })),
  ];
  const [albedo, normals] = await Promise.all([Pyramid.load('tiles/albedo'), Pyramid.load('tiles/normals')]);
  viewer = new WallViewer($('#gl'), { albedo, normals, onChange: () => {} });
  viewer.setDepth(relief.dy, reliefMeta.grid);
  { const [x0, zt, x1, zb] = albedo.extent(); S.extent = [x0, zt, x1, zb]; }
  viewer.afterRender = drawAll;
  octx = $('#ov').getContext('2d');
  loadMine();
  const H = loadHash();
  const panelEl = $('#panel');
  panelEl.append(buildCampaignPanel(), buildLightPanel(), buildMeridianPanel(), buildLayersPanel(), buildModelPanel(), buildFitPanel(), buildMeasurePanel(), buildAboutPanel());
  $('#about').innerHTML = about;
  updateMineList();
  if (H.custom) {
    S.params = { ...M.defaultParams(), ...H.custom.p };
    S.labels = H.custom.lab || 'lon2017';
    S.relief = !!H.custom.rel;
    S.preset = H.preset || 'campaigns';
    S.edited = true;
    syncModelPanel();
    computeModel();
  } else {
    applyPreset(H.preset || 'campaigns');
    computeModel();
  }
  if (H.light) viewer.setShading({ L: [H.light[0], H.light[1], Math.sqrt(Math.max(0, 1 - H.light[0] ** 2 - H.light[1] ** 2))] });
  if (Number.isFinite(H.mode)) {
    viewer.setShading({ mode: H.mode });
    document.querySelectorAll('.segbtn').forEach((b) => b.classList.toggle('on', Number(b.dataset.mode) === H.mode));
  }
  S.ball.draw();
  wireStage();
  if (H.view) viewer.setView(H.view); else viewer.fitAll(true);
  viewer.onChange = () => saveHash();
  await loadStations();
  stationButtons();
  redraw();
  window.helio = { S, viewer, M, D };
}

main().catch((e) => {
  console.error(e);
  document.body.append(h('div', { class: 'fatal' }, 'The tool could not start: ' + e.message));
});
