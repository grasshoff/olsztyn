// The heliograph model of rust/helio-core (astro.rs, frame.rs, surface.rs, model.rs, fit.rs) in JavaScript.
// The browser draws and fits with these functions; tool/test/model.test.mjs checks them against the values
// that `helio golden` writes from the Rust model.
//
// Conventions as in Rust: hour angle H positive west (afternoon), local frame east–north–up, panel frame P
// (X right along the wall, Y into the wall, Z up, metres), chart point (X, Z). Angles in radians unless a name
// ends in _deg. Parameter objects use the field names of the Rust HelioParams (snake_case).

export const D2R = Math.PI / 180;
export const R2D = 180 / Math.PI;
const TAU = 2 * Math.PI;

export function remEuclid(a, m) {
  const r = a % m;
  return r < 0 ? r + Math.abs(m) : r;
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => Math.sqrt(dot(a, a));
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const normalize = (a) => scale(a, 1 / norm(a));
const wrapPi = (a) => remEuclid(a + Math.PI, TAU) - Math.PI;

// ---------------------------------------------------------------- astro.rs
export const astro = {
  /** Unit vector toward the Sun (east, north, up). */
  sunEnu(dec, ha, lat) {
    const sd = Math.sin(dec), cd = Math.cos(dec), sh = Math.sin(ha), ch = Math.cos(ha);
    const sp = Math.sin(lat), cp = Math.cos(lat);
    return [-cd * sh, cp * sd - sp * cd * ch, sp * sd + cp * cd * ch];
  },
  /** Declination and hour angle of a direction (east, north, up). */
  decHaFromEnu(s0, lat) {
    const s = normalize(s0);
    const sp = Math.sin(lat), cp = Math.cos(lat);
    const dec = Math.asin(clamp(s[1] * cp + s[2] * sp, -1, 1));
    const ha = Math.atan2(-s[0], -s[1] * sp + s[2] * cp);
    return [dec, ha];
  },
  /** Altitude and azimuth (from north, clockwise). */
  altAz(s0) {
    const s = normalize(s0);
    return [Math.asin(clamp(s[2], -1, 1)), remEuclid(Math.atan2(s[0], s[1]), TAU)];
  },
  decFromLon(lon, obl) {
    return Math.asin(clamp(Math.sin(obl) * Math.sin(lon), -1, 1));
  },
  lonFromDec(dec, obl) {
    return Math.asin(clamp(Math.sin(dec) / Math.sin(obl), -1, 1));
  },
  raFromLon(lon, obl) {
    return Math.atan2(Math.cos(obl) * Math.sin(lon), Math.cos(lon));
  },
  /** Julian day at 0h of a date of the (proleptic) Julian calendar, plus a day fraction. */
  jdJulianCalendar(year, month, day) {
    let y = year, m = month;
    if (m <= 2) { y -= 1; m += 12; }
    return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + day - 1524.5;
  },
  /** Apparent solar longitude (degrees), Meeus ch. 25 (about 0.01°). */
  sunLongitudeDeg(jd) {
    const t = (jd - 2451545.0) / 36525.0;
    const l0 = 280.46646 + 36000.76983 * t + 0.0003032 * t * t;
    const m = (357.52911 + 35999.05029 * t - 0.0001537 * t * t) * D2R;
    const c = (1.914602 - 0.004817 * t - 0.000014 * t * t) * Math.sin(m)
      + (0.019993 - 0.000101 * t) * Math.sin(2 * m)
      + 0.000289 * Math.sin(3 * m);
    const trueLon = l0 + c;
    const omega = (125.04 - 1934.136 * t) * D2R;
    return remEuclid(trueLon - 0.00569 - 0.00478 * Math.sin(omega), 360);
  },
  /** Mean obliquity (degrees), Laskar's series (Meeus 22.2). */
  meanObliquityDeg(jd) {
    const u = (jd - 2451545.0) / 3652500.0;
    const secs = 21.448 - 4680.93 * u - 1.55 * u ** 2 + 1999.25 * u ** 3 - 51.38 * u ** 4
      - 249.67 * u ** 5 - 39.05 * u ** 6 + 7.12 * u ** 7 + 27.87 * u ** 8
      + 5.79 * u ** 9 + 2.45 * u ** 10;
    return 23.0 + 26.0 / 60.0 + secs / 3600.0;
  },
  /** Moment (Julian day) at which the solar longitude reaches target_deg, near jdGuess. */
  jdOfLongitude(targetDeg, jdGuess) {
    let jd = jdGuess;
    for (let k = 0; k < 50; k++) {
      const d = remEuclid(targetDeg - astro.sunLongitudeDeg(jd) + 540, 360) - 180;
      jd += d / 0.9856;
      if (Math.abs(d) < 1e-9) break;
    }
    return jd;
  },
  /** Date of the Julian calendar (year, month, day with fraction) of a Julian day. */
  julianCalendarDate(jd) {
    const z = Math.floor(jd + 0.5), f = jd + 0.5 - z;
    const a = z, b = a + 1524, c = Math.floor((b - 122.1) / 365.25), d = Math.floor(365.25 * c);
    const e = Math.floor((b - d) / 30.6001);
    const day = b - d - Math.floor(30.6001 * e) + f;
    const month = e < 14 ? e - 1 : e - 13;
    const year = month > 2 ? c - 4716 : c - 4715;
    return { year, month, day };
  },
};

// ---------------------------------------------------------------- frame.rs (directions only)
export function frameRot(azimuthXDeg) {
  const a = azimuthXDeg * D2R;
  const x = [Math.sin(a), Math.cos(a), 0];
  const y = [-Math.cos(a), Math.sin(a), 0];
  const z = [0, 0, 1];
  return [x, y, z];
}
export function dirEnuToP(rot, v) {
  return [dot(rot[0], v), dot(rot[1], v), dot(rot[2], v)];
}
export function dirPToEnu(rot, p) {
  return add(add(scale(rot[0], p[0]), scale(rot[1], p[1])), scale(rot[2], p[2]));
}

// ---------------------------------------------------------------- surface.rs
/** A wall surface: plane Y = y0 + gx X + gz Z, optionally with a relief grid (metres into the wall, NaN unknown). */
export function makeSurface(plane, relief = null) {
  return { plane: { y0: plane[0] ?? plane.y0, gx: plane[1] ?? plane.gx, gz: plane[2] ?? plane.gz }, relief };
}
function reliefSample(r, x, z) {
  const g = r.grid;
  const fi = (x - g.x0) / g.pixel_m - 0.5, fj = (g.z1 - z) / g.pixel_m - 0.5;
  if (fi < 0 || fj < 0) return null;
  const i = Math.floor(fi), j = Math.floor(fj);
  if (i + 1 >= g.width || j + 1 >= g.height) return null;
  const tx = fi - i, ty = fj - j, w = g.width;
  const v00 = r.dy[j * w + i], v10 = r.dy[j * w + i + 1], v01 = r.dy[(j + 1) * w + i], v11 = r.dy[(j + 1) * w + i + 1];
  if (!(Number.isFinite(v00) && Number.isFinite(v10) && Number.isFinite(v01) && Number.isFinite(v11))) return null;
  return (v00 * (1 - tx) + v10 * tx) * (1 - ty) + (v01 * (1 - tx) + v11 * tx) * ty;
}
export function yAt(surf, x, z) {
  const base = surf.plane.y0 + surf.plane.gx * x + surf.plane.gz * z;
  if (!surf.relief) return base;
  const v = reliefSample(surf.relief, x, z);
  return base + (v === null ? 0 : v);
}
export function gradAt(surf, x, z) {
  let gx = surf.plane.gx, gz = surf.plane.gz;
  const r = surf.relief;
  if (r) {
    const h = r.grid.pixel_m;
    const a = reliefSample(r, x + h, z), b = reliefSample(r, x - h, z), c = reliefSample(r, x, z + h), d = reliefSample(r, x, z - h);
    if (a !== null && b !== null && c !== null && d !== null) {
      gx += (a - b) / (2 * h);
      gz += (c - d) / (2 * h);
    }
  }
  return [gx, gz];
}

// ---------------------------------------------------------------- model.rs
export const HOUR_SYSTEMS = ['equatorial', 'temporal', 'babylonian', 'italian'];
export const STEP_UNITS = ['degrees', 'days_mean', 'days_true'];

export function defaultParams() {
  return {
    lat_deg: 53.7778, obl_deg: 23.4975, wall_azimuth_deg: 122.395, mirror: [0.0, -4.0, -1.6], tilt: [0.0, 0.0],
    dh_deg: 7.5, lon0_deg: 0.0, step: 5.0, step_unit: 'degrees', year: 1517, hour_system: 'equatorial',
  };
}
export function cloneParams(p) {
  return { ...p, mirror: [...p.mirror], tilt: [...p.tilt] };
}
export function mirrorNormal(p) {
  return normalize([p.tilt[0], p.tilt[1], 1.0]);
}

/** Ecliptic longitude (degrees) of day line i. */
export function dayLineLonDeg(p, i) {
  switch (p.step_unit) {
    case 'days_mean':
      return p.lon0_deg + i * p.step * 0.98564736;
    case 'days_true': {
      const guess = astro.jdJulianCalendar(p.year, 3, 11.0) + remEuclid(p.lon0_deg, 360) / 0.9856;
      const jd0 = astro.jdOfLongitude(remEuclid(p.lon0_deg, 360), guess);
      const l = astro.sunLongitudeDeg(jd0 + i * p.step);
      return remEuclid(l + 180, 360) - 180;
    }
    default:
      return p.lon0_deg + i * p.step;
  }
}
export function dayLineDec(p, i) {
  return astro.decFromLon(dayLineLonDeg(p, i) * D2R, p.obl_deg * D2R);
}
export function hourLineHa(p, k) {
  return (k * 15.0 + p.dh_deg) * D2R;
}
export function semiDiurnalArc(p, dec) {
  return Math.acos(clamp(-Math.tan(p.lat_deg * D2R) * Math.tan(dec), -1, 1));
}
/** Hour angle (radians) of hour line k at declination dec under the hour system. */
export function hourLineHaAt(p, k, dec) {
  const e = hourLineHa(p, k);
  switch (p.hour_system) {
    case 'temporal': return e * semiDiurnalArc(p, dec) / (Math.PI / 2);
    case 'babylonian': return e - (semiDiurnalArc(p, dec) - Math.PI / 2);
    case 'italian': return e + (semiDiurnalArc(p, dec) - Math.PI / 2);
    default: return e;
  }
}
export function sunP(p, dec, ha, rot = frameRot(p.wall_azimuth_deg)) {
  return dirEnuToP(rot, astro.sunEnu(dec, ha, p.lat_deg * D2R));
}
export function reflect(p, s) {
  const m = mirrorNormal(p);
  return add(scale(s, -1), scale(m, 2.0 * dot(s, m)));
}

/** Chart point [X, Z, Y] lit at (dec, ha); null if the Sun is down or the ray misses the wall. */
export function spot(p, dec, ha, surf) {
  const s = sunP(p, dec, ha);
  if (s[2] <= 0.0) return null;
  const r = reflect(p, s);
  if (r[1] <= 1e-9) return null;
  const m = p.mirror;
  const gx = surf.plane.gx, gz = surf.plane.gz;
  const denom = r[1] - gx * r[0] - gz * r[2];
  if (Math.abs(denom) < 1e-12) return null;
  let t = (surf.plane.y0 + gx * m[0] + gz * m[2] - m[1]) / denom;
  for (let k = 0; k < 8; k++) {
    const q = add(m, scale(r, t));
    const f = yAt(surf, q[0], q[2]) - q[1];
    if (Math.abs(f) < 1e-10) break;
    const [ax, az] = gradAt(surf, q[0], q[2]);
    const d = r[1] - ax * r[0] - az * r[2];
    if (Math.abs(d) < 1e-12) break;
    t += f / d;
  }
  if (t <= 0.0) return null;
  const q = add(m, scale(r, t));
  return [q[0], q[2], q[1]];
}

/** [dec, ha] of the light that reaches chart point (x, z). */
export function inverse(p, x, z, surf) {
  const w = [x, yAt(surf, x, z), z];
  const u = normalize(sub(w, p.mirror));
  const m = mirrorNormal(p);
  const s = add(scale(u, -1), scale(m, 2.0 * dot(u, m)));
  const sEnu = dirPToEnu(frameRot(p.wall_azimuth_deg), s);
  return astro.decHaFromEnu(sEnu, p.lat_deg * D2R);
}
export function lonAtDeg(p, x, z, surf) {
  const [dec] = inverse(p, x, z, surf);
  return astro.lonFromDec(dec, p.obl_deg * D2R) * R2D;
}

/** Polyline of the spot path at declination dec over hour angles (degrees). */
export function decLine(p, dec, haFromDeg, haToDeg, n, surf) {
  const out = [];
  for (let k = 0; k < n; k++) {
    const h = haFromDeg + (haToDeg - haFromDeg) * k / Math.max(n - 1, 1);
    const q = spot(p, dec, h * D2R, surf);
    if (q) out.push([q[0], q[1]]);
  }
  return out;
}
export function dayLine(p, i, haFromDeg, haToDeg, n, surf) {
  return decLine(p, dayLineDec(p, i), haFromDeg, haToDeg, n, surf);
}
export function hourLine(p, k, lonFromDeg, lonToDeg, n, surf) {
  const out = [];
  const obl = p.obl_deg * D2R;
  for (let j = 0; j < n; j++) {
    const l = lonFromDeg + (lonToDeg - lonFromDeg) * j / Math.max(n - 1, 1);
    const dec = astro.decFromLon(l * D2R, obl);
    const q = spot(p, dec, hourLineHaAt(p, k, dec), surf);
    if (q) out.push([q[0], q[1]]);
  }
  return out;
}

/** Distance (m) from (x, z) to the level set δ = dec (Sampson distance). */
export function distToDay(p, x, z, dec, surf) {
  const h = 1e-3;
  const f = (a, b) => inverse(p, a, b, surf)[0];
  const f0 = f(x, z);
  const gx = (f(x + h, z) - f(x - h, z)) / (2 * h);
  const gz = (f(x, z + h) - f(x, z - h)) / (2 * h);
  return (f0 - dec) / Math.max(Math.sqrt(gx * gx + gz * gz), 1e-12);
}
/** Distance (m) from (x, z) to the level set H = ha. */
export function distToHour(p, x, z, ha, surf) {
  const h = 1e-3;
  const f = (a, b) => inverse(p, a, b, surf)[1];
  const f0 = f(x, z);
  const gx = wrapPi(f(x + h, z) - f(x - h, z)) / (2 * h);
  const gz = wrapPi(f(x, z + h) - f(x, z - h)) / (2 * h);
  return wrapPi(f0 - ha) / Math.max(Math.sqrt(gx * gx + gz * gz), 1e-12);
}
/** Distance (m) from (x, z) to hour line k of the hour system. */
export function distToHourLine(p, x, z, k, surf) {
  const h = 1e-3;
  const f = (a, b) => {
    const [d, ha] = inverse(p, a, b, surf);
    return wrapPi(ha - hourLineHaAt(p, k, d));
  };
  const f0 = f(x, z);
  const gx = wrapPi(f(x + h, z) - f(x - h, z)) / (2 * h);
  const gz = wrapPi(f(x, z + h) - f(x, z - h)) / (2 * h);
  return f0 / Math.max(Math.sqrt(gx * gx + gz * gz), 1e-12);
}

// ---------------------------------------------------------------- fit.rs
export const PARAM_NAMES = ['mirror_x', 'mirror_y', 'mirror_z', 'tilt_x', 'tilt_y', 'dh_deg', 'lon0_deg', 'step', 'lat_deg', 'obl_deg', 'wall_azimuth_deg'];
export function getParam(p, name) {
  switch (name) {
    case 'mirror_x': return p.mirror[0];
    case 'mirror_y': return p.mirror[1];
    case 'mirror_z': return p.mirror[2];
    case 'tilt_x': return p.tilt[0];
    case 'tilt_y': return p.tilt[1];
    default:
      if (!(name in p)) throw new Error('unknown parameter ' + name);
      return p[name];
  }
}
export function setParam(p, name, v) {
  switch (name) {
    case 'mirror_x': p.mirror[0] = v; break;
    case 'mirror_y': p.mirror[1] = v; break;
    case 'mirror_z': p.mirror[2] = v; break;
    case 'tilt_x': p.tilt[0] = v; break;
    case 'tilt_y': p.tilt[1] = v; break;
    default:
      if (!PARAM_NAMES.includes(name)) throw new Error('unknown parameter ' + name);
      p[name] = v;
  }
}
function stepFor(name) {
  if (name === 'tilt_x' || name === 'tilt_y') return 1e-6;
  return 1e-5;
}

/** Lines of a data/lines_*.json file under a labelling hypothesis ('lon2017' or 'index'). */
export function linesFromData(data, labels = 'lon2017', { skip = [], kinds = ['day', 'hour'] } = {}) {
  const out = [];
  for (const l of data.lines) {
    if (skip.includes(l.id) || !kinds.includes(l.kind)) continue;
    let index, lon = null;
    if (l.kind === 'day') {
      index = l.i_2017 ?? 0;
      if (labels === 'lon2017' && l.lon_deg_2017 !== undefined) lon = l.lon_deg_2017;
    } else {
      index = l.k;
    }
    out.push({ id: l.id, kind: l.kind, index, lon_deg: lon, points: l.points.map((q) => [q[0], q[1]]) });
  }
  return out;
}

/** Declination (radians) of a day line: its own (dec_deg, fitted per line), else from its longitude label, else
 * from its index in the series λ = λ0 + i · step. */
export function lineDec(p, l) {
  if (Number.isFinite(l.dec_deg)) return l.dec_deg * D2R;
  if (l.lon_deg !== null && l.lon_deg !== undefined) return astro.decFromLon(l.lon_deg * D2R, p.obl_deg * D2R);
  return dayLineDec(p, l.index);
}

/** Residuals (m) of every sample to its model line. */
export function lineResiduals(p, lines, surf) {
  const out = [];
  for (const l of lines) {
    if (l.kind === 'day') {
      const dec = lineDec(p, l);
      for (const q of l.points) out.push(distToDay(p, q[0], q[1], dec, surf));
    } else {
      for (const q of l.points) out.push(distToHourLine(p, q[0], q[1], l.index, surf));
    }
  }
  return out;
}

// small dense linear algebra (row-major arrays of arrays)
function cholSolve(a, b) {
  const n = a.length;
  const l = a.map(() => new Array(n).fill(0));
  for (let j = 0; j < n; j++) {
    let d = a[j][j];
    for (let k = 0; k < j; k++) d -= l[j][k] * l[j][k];
    if (!(d > 0)) return null;
    l[j][j] = Math.sqrt(d);
    for (let i = j + 1; i < n; i++) {
      let s = a[i][j];
      for (let k = 0; k < j; k++) s -= l[i][k] * l[j][k];
      l[i][j] = s / l[j][j];
    }
  }
  const y = new Array(n);
  for (let i = 0; i < n; i++) {
    let s = b[i];
    for (let k = 0; k < i; k++) s -= l[i][k] * y[k];
    y[i] = s / l[i][i];
  }
  const x = new Array(n);
  for (let i = n - 1; i >= 0; i--) {
    let s = y[i];
    for (let k = i + 1; k < n; k++) s -= l[k][i] * x[k];
    x[i] = s / l[i][i];
  }
  return x;
}
/** Eigen-decomposition of a symmetric matrix (cyclic Jacobi): values and vectors (columns). */
function symEigen(a0) {
  const n = a0.length;
  const a = a0.map((r) => [...r]);
  const v = a0.map((_, i) => a0.map((__, j) => (i === j ? 1 : 0)));
  for (let sweep = 0; sweep < 100; sweep++) {
    let off = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += a[i][j] * a[i][j];
    if (off < 1e-300) break;
    for (let p = 0; p < n; p++) {
      for (let q = p + 1; q < n; q++) {
        if (a[p][q] === 0) continue;
        const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
        const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (let k = 0; k < n; k++) {
          const akp = a[k][p], akq = a[k][q];
          a[k][p] = c * akp - s * akq;
          a[k][q] = s * akp + c * akq;
        }
        for (let k = 0; k < n; k++) {
          const apk = a[p][k], aqk = a[q][k];
          a[p][k] = c * apk - s * aqk;
          a[q][k] = s * apk + c * aqk;
        }
        for (let k = 0; k < n; k++) {
          const vkp = v[k][p], vkq = v[k][q];
          v[k][p] = c * vkp - s * vkq;
          v[k][q] = s * vkp + c * vkq;
        }
      }
    }
  }
  return { values: a.map((r, i) => r[i]), vectors: v };
}
function pseudoInverse(a, eps) {
  const n = a.length;
  const { values, vectors } = symEigen(a);
  const out = a.map(() => new Array(n).fill(0));
  for (let k = 0; k < n; k++) {
    if (Math.abs(values[k]) <= eps) continue;
    const inv = 1 / values[k];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) out[i][j] += vectors[i][k] * vectors[j][k] * inv;
  }
  return out;
}
function median(v) {
  if (!v.length) return 0;
  v.sort((a, b) => a - b);
  const n = v.length;
  return n % 2 === 1 ? v[(n - 1) / 2] : 0.5 * (v[n / 2 - 1] + v[n / 2]);
}
function jacobian(f, x, steps, nres) {
  const p = x.length;
  const j = Array.from({ length: nres }, () => new Array(p).fill(0));
  const xp = [...x];
  for (let k = 0; k < p; k++) {
    const h = steps[k];
    xp[k] = x[k] + h;
    const rp = f(xp);
    xp[k] = x[k] - h;
    const rm = f(xp);
    xp[k] = x[k];
    for (let i = 0; i < nres; i++) j[i][k] = (rp[i] - rm[i]) / (2 * h);
  }
  return j;
}

/** Robust Levenberg–Marquardt with Cauchy weights (IRLS) and covariance, as robust_lm in fit.rs. */
export function robustLm(f, x0, steps, fixedScale = null, rounds = 4, onIter = null) {
  let x = [...x0];
  const p = x.length;
  let r = f(x);
  const n = r.length;
  const w = new Array(n).fill(1);
  let sc = fixedScale ?? 0;
  let iters = 0, converged = false;
  for (let round = 0; round < Math.max(rounds, 1); round++) {
    if (round > 0) {
      if (fixedScale === null) {
        sc = 1.4826 * median(r.map(Math.abs));
        if (sc <= 0) sc = 1e-9;
      }
      const c = 2.3849 * sc;
      for (let i = 0; i < n; i++) w[i] = 1 / (1 + (r[i] / c) ** 2);
    }
    let lambda = 1e-3;
    const cost = (rr) => rr.reduce((s, a, i) => s + w[i] * a * a, 0);
    let c0 = cost(r);
    converged = false;
    for (let it = 0; it < 200; it++) {
      iters++;
      const j = jacobian(f, x, steps, n);
      const jtj = Array.from({ length: p }, () => new Array(p).fill(0));
      const jtr = new Array(p).fill(0);
      for (let i = 0; i < n; i++) {
        for (let a = 0; a < p; a++) {
          const ja = j[i][a] * w[i];
          jtr[a] += ja * r[i];
          for (let b = a; b < p; b++) jtj[a][b] += ja * j[i][b];
        }
      }
      for (let a = 0; a < p; a++) for (let b = 0; b < a; b++) jtj[a][b] = jtj[b][a];
      let improved = false;
      for (let t = 0; t < 20; t++) {
        const m = jtj.map((row) => [...row]);
        for (let a = 0; a < p; a++) m[a][a] += lambda * Math.max(jtj[a][a], 1e-12);
        const rhs = jtr.map((v) => -v);
        let dx = cholSolve(m, rhs);
        if (!dx) {
          const pinv = pseudoInverse(m, 1e-15);
          dx = pinv.map((row) => row.reduce((s, v, k) => s + v * rhs[k], 0));
        }
        const xn = x.map((v, k) => v + dx[k]);
        const rn = f(xn);
        const cn = cost(rn);
        if (Number.isFinite(cn) && cn < c0) {
          const rel = (c0 - cn) / Math.max(c0, 1e-300);
          x = xn; r = rn; c0 = cn;
          lambda = Math.max(lambda * 0.3, 1e-12);
          improved = true;
          if (rel < 1e-12) converged = true;
          break;
        }
        lambda *= 10;
      }
      if (onIter) onIter({ round, iter: iters, x, cost: c0 });
      if (!improved || converged) { converged = true; break; }
    }
  }
  const j = jacobian(f, x, steps, n);
  const jtj = Array.from({ length: p }, () => new Array(p).fill(0));
  for (let i = 0; i < n; i++) for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) jtj[a][b] += w[i] * j[i][a] * j[i][b];
  const dof = Math.max(n - p, 1);
  const s2 = r.reduce((s, a, i) => s + w[i] * a * a, 0) / dof;
  const cov = pseudoInverse(jtj, 1e-14).map((row) => row.map((v) => v * s2));
  const stderr = cov.map((row, a) => Math.sqrt(Math.max(row[a], 0)));
  const corr = cov.map((row, a) => row.map((v, b) => (stderr[a] * stderr[b] > 0 ? v / (stderr[a] * stderr[b]) : 0)));
  const rms = Math.sqrt(r.reduce((s, a) => s + a * a, 0) / Math.max(n, 1));
  return { x, stderr, corr, residuals: r, weights: w, rms, robust_scale: sc, sigma0: Math.sqrt(s2), iterations: iters, converged };
}

/** Fit the free parameters of the heliograph to measured lines (fit_helio in fit.rs). */
export function fitHelio(start, free, lines, surf, fixedScale = null, rounds = 4, onIter = null) {
  const x0 = free.map((nm) => getParam(start, nm));
  const steps = free.map(stepFor);
  const f = (x) => {
    const p = cloneParams(start);
    free.forEach((nm, k) => setParam(p, nm, x[k]));
    return lineResiduals(p, lines, surf);
  };
  const res = robustLm(f, x0, steps, fixedScale, rounds, onIter);
  const params = cloneParams(start);
  free.forEach((nm, k) => setParam(params, nm, res.x[k]));
  const perLine = [];
  let k = 0;
  for (const l of lines) {
    const n = l.points.length;
    let s = 0;
    for (let i = k; i < k + n; i++) s += res.residuals[i] ** 2;
    perLine.push([l.id, Math.sqrt(s / Math.max(n, 1))]);
    k += n;
  }
  return {
    params, free: [...free], estimate: res.x, stderr: res.stderr, corr: res.corr, rms_m: res.rms,
    robust_scale_m: res.robust_scale, n_samples: res.residuals.length, per_line_rms_m: perLine,
    residuals_m: res.residuals, weights: res.weights, converged: res.converged, iterations: res.iterations,
  };
}

/** Relief grid from the binary the tool loads: Int16 little-endian, 0.01 mm units, -32768 unknown. */
export function reliefFromInt16(buffer, grid) {
  const src = new Int16Array(buffer);
  const dy = new Float32Array(src.length);
  for (let i = 0; i < src.length; i++) dy[i] = src[i] === -32768 ? NaN : src[i] * 1e-5;
  return { grid, dy };
}

/** Level-set value and its gradient on the chart for a measured line: [f, gx, gz] (f in radians). */
export function levelGrad(p, line, x, z, surf) {
  const h = 1e-3;
  let f;
  if (line.kind === 'day') {
    const dec = lineDec(p, line);
    f = (a, b) => inverse(p, a, b, surf)[0] - dec;
  } else {
    f = (a, b) => {
      const [d, ha] = inverse(p, a, b, surf);
      return wrapPi(ha - hourLineHaAt(p, line.index, d));
    };
  }
  const f0 = f(x, z);
  const gx = (line.kind === 'day' ? (f(x + h, z) - f(x - h, z)) : wrapPi(f(x + h, z) - f(x - h, z))) / (2 * h);
  const gz = (line.kind === 'day' ? (f(x, z + h) - f(x, z - h)) : wrapPi(f(x, z + h) - f(x, z - h))) / (2 * h);
  return [f0, gx, gz];
}

/** Signed distance (m) of a point to its model line and the foot point on the line. */
export function residualVector(p, line, x, z, surf) {
  const [f, gx, gz] = levelGrad(p, line, x, z, surf);
  const g = Math.max(Math.hypot(gx, gz), 1e-12);
  const d = f / g;
  return { d, foot: [x - d * gx / g, z - d * gz / g] };
}

/** Hour-line index (k, fractional) of hour angle ha at declination dec under the hour system. */
export function hourIndexAt(p, ha, dec) {
  const h = ha * R2D, h0 = semiDiurnalArc(p, dec) * R2D;
  let e;
  switch (p.hour_system) {
    case 'temporal': e = h * 90 / h0; break;
    case 'babylonian': e = h + (h0 - 90); break;
    case 'italian': e = h - (h0 - 90); break;
    default: e = h;
  }
  return (e - p.dh_deg) / 15;
}
