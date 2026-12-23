// The Sun, a level mirror and the wall: where the light of a day runs, and how far it passes from the painted lines.
// The same rules as pipeline/alternatives.py: refraction, the declination changing through the day, the wall as measured.
// Units: metres and radians; a day is counted from the spring equinox to the noon of that day, its fraction is the moment of the noon.
const { sin, cos, tan, asin, atan2, sqrt, hypot, PI, floor, min, max, abs } = Math;
const rad = (d) => d * PI / 180, deg = (r) => r * 180 / PI;
export const LINES = Array.from({ length: 14 }, (_, i) => i + 1);

export class Sunpath {
  constructor(D) {
    this.D = D;
    const c = D.constants, a = rad(c.azimuth_x), f = rad(c.lat);
    this.sf = sin(f); this.cf = cos(f);
    // the wall's axes in east, north, up
    this.ex = [sin(a), cos(a)]; this.ey = [sin(a - PI / 2), cos(a - PI / 2)];
    this.noon = tan(a - PI / 2);                    // noon line: X = Mx + noon * My
    this.eps = sin(rad(c.obliquity)); this.e2 = 2 * c.ecc; this.peri = rad(c.peri); this.rate = rad(c.rate); this.c0 = sin(-this.peri);
    this.S = LINES.map((j) => D.lines[j]);
    this.B = new Set(D.campaigns.B);
  }
  /** Declination of the Sun t days from the spring equinox. */
  dec(t) { const L = this.rate * t; return asin(this.eps * sin(L + this.e2 * (sin(L - this.peri) - this.c0))); }
  /** Depth Y of the wall at (x, z). */
  depth(x, z) {
    const w = this.D.wall, u = (x - w.x0) / w.step, v = (z - w.z0) / w.step;
    const i = min(max(floor(u), 0), w.nx - 2), j = min(max(floor(v), 0), w.nz - 2), a = min(max(u - i, 0), 1), b = min(max(v - j, 0), 1), k = j * w.nx + i, q = w.values;
    return this.D.constants.plane_b * z + w.unit_m * ((q[k] * (1 - a) + q[k + 1] * a) * (1 - b) + (q[k + w.nx] * (1 - a) + q[k + w.nx + 1] * a) * b);
  }
  /** The light at the wall point P came from a Sun of this true declination, at this hour (days from noon). */
  sun(M, x, y, z) {
    const dx = x - M[0], dy = y - M[1], dz = z - M[2], n = 1 / sqrt(dx * dx + dy * dy + dz * dz);
    const e = -(dx * this.ex[0] + dy * this.ey[0]) * n, no = -(dx * this.ex[1] + dy * this.ey[1]) * n, u = dz * n;
    const sd = no * this.cf + u * this.sf, d = asin(min(1, max(-1, sd))), H = atan2(-e, u * this.cf - no * this.sf);
    const cd = cos(d), sa = this.sf * sd + this.cf * cd * cos(H), alt = asin(sa), g = deg(alt);
    const R = rad(1.02 / tan(rad(g + 10.3 / (g + 5.11))) / 60);
    return [d - R * (this.sf - sa * sd) / (cos(alt) * cd), H / (2 * PI)];
  }
  /** Distances light - paint (mm, across the line) at every sample of line j on the day t. */
  residuals(M, j, t, out) {
    const s = this.S[j - 1], n = s.x.length, h = 5e-4, r = out || new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const [d, H] = this.sun(M, s.x[i], s.y[i], s.z[i]), e = this.sun(M, s.x[i] + h * s.n[0], s.y[i] + h * s.g[i], s.z[i] + h * s.n[1])[0];
      r[i] = (d - this.dec(t + H)) * h * 1000 / (d - e);           // + : the light runs on the side of the line's normal (above)
    }
    return r;
  }
  rmsOf(r) { let q = 0; for (const v of r) q += v * v; return sqrt(q / r.length); }
  /** All lines: {rms, line: [mm], r: [Float64Array]} for a mirror and a day for every line. */
  misfit(M, days) {
    const r = LINES.map((j) => this.residuals(M, j, days[j - 1])), line = r.map((v) => this.rmsOf(v));
    return { r, line, rms: sqrt(line.reduce((a, v) => a + v * v, 0) / 14) };
  }
  /** Days of the two campaigns: `step` days from line to line, one pause in each, starting moments tA and tB. */
  days({ step = 3, pauses = [15, 13], t }) {
    const o = [0, 1, 2, 3], d = new Array(14);
    this.D.campaigns.A.forEach((j, i) => { d[j - 1] = t[0] + (i < 4 ? o[i] * step : (i - 1) * step + pauses[0]); });
    this.D.campaigns.B.forEach((j, i) => { d[j - 1] = t[1] + (i < 4 ? o[i] * step : (i - 1) * step + pauses[1]); });
    return d;
  }
  /** Height z of the light of day t at the place x of the wall, from a first guess. NaN where it does not reach the wall. */
  heightAt(M, t, x, z) {
    for (let k = 0; k < 12; k++) {
      const f = (q) => { const [d, H] = this.sun(M, x, this.depth(x, q), q); return d - this.dec(t + H); };
      const a = f(z), b = f(z + 1e-3), s = -a * 1e-3 / (b - a);
      if (!Number.isFinite(s)) return NaN;
      z += min(max(s, -0.4), 0.4);
      if (abs(s) < 2e-6) return z;
      if (abs(z) > 12) return NaN;
    }
    return z;
  }
  /** Path of the light of day t across the wall: [[x, z, hour from noon]] */
  path(M, t, x0, x1, n, z = 0) {
    const out = [];
    for (let i = 0; i <= n; i++) {
      const x = x0 + (x1 - x0) * i / n;
      z = this.heightAt(M, t, x, Number.isFinite(z) ? z : 0);
      if (Number.isFinite(z)) out.push([x, z, 24 * this.sun(M, x, this.depth(x, z), z)[1]]);
    }
    return out;
  }
  noonX(M) { return M[0] + this.noon * M[1]; }
  /**
   * The best values of the free quantities, by Levenberg-Marquardt. `make(p)` gives {M, days} for the vector p. Every `thin`-th sample,
   * every line one weight. Returns {p, rms} on all samples.
   */
  fit(make, p, scale, { thin = 4, rounds = 30 } = {}) {
    const S = this.S, n = p.length;
    const res = (q) => {
      const { M, days } = make(q), out = [];
      for (let j = 0; j < 14; j++) {
        const s = S[j], m = Math.ceil(s.x.length / thin), w = 1 / sqrt(m), h = 5e-4;
        for (let i = 0; i < s.x.length; i += thin) {
          const [d, H] = this.sun(M, s.x[i], s.y[i], s.z[i]), e = this.sun(M, s.x[i] + h * s.n[0], s.y[i] + h * s.g[i], s.z[i] + h * s.n[1])[0];
          const v = (d - this.dec(days[j] + H)) * h * 1000 / (d - e) * w;
          out.push(Number.isFinite(v) ? v : 1e3);
        }
      }
      return out;
    };
    const sum = (r) => { let q = 0; for (const v of r) q += v * v; return q; };
    let r = res(p), e = sum(r), lam = 1e-3; p = [...p];
    for (let k = 0; k < rounds; k++) {
      const J = scale.map((s, i) => { const q = [...p]; q[i] += 1e-4 * s; const v = res(q); return v.map((a, l) => (a - r[l]) / 1e-4); });
      const A = J.map((a) => J.map((b) => { let q = 0; for (let l = 0; l < a.length; l++) q += a[l] * b[l]; return q; })), g = J.map((a) => { let q = 0; for (let l = 0; l < a.length; l++) q += a[l] * r[l]; return q; });
      let gain = 0;
      for (let tries = 0; tries < 8; tries++) {
        const s = solve(A.map((row, i) => row.map((v, l) => (i === l ? v * (1 + lam) + 1e-12 : v))), g), q = p.map((v, i) => v - s[i] * scale[i]), rq = res(q), eq = sum(rq);
        if (eq < e) { gain = 1 - eq / e; p = q; r = rq; e = eq; lam = max(lam * 0.2, 1e-9); break; }
        lam *= 8;
      }
      if (gain < 1e-7) break;
    }
    const { M, days } = make(p);
    return { p, M, days, rms: this.misfit(M, days).rms };
  }
}

function solve(A, b) {
  const n = b.length, m = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let k = c; for (let r = c + 1; r < n; r++) if (abs(m[r][c]) > abs(m[k][c])) k = r;
    [m[c], m[k]] = [m[k], m[c]];
    for (let r = c + 1; r < n; r++) { const f = m[r][c] / m[c][c]; for (let i = c; i <= n; i++) m[r][i] -= f * m[c][i]; }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) { let s = m[r][n]; for (let i = r + 1; i < n; i++) s -= m[r][i] * x[i]; x[r] = s / m[r][r]; }
  return x;
}
