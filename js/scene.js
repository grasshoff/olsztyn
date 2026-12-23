// The camera of the page: from the front, where the wall fills the width, to an oblique view of the wall with the mirror before it.
// World: X along the wall, Y into the wall, Z up (metres). The picture of the wall is a canvas of its own; css() carries it into the same view.
const { sin, cos, exp, log } = Math;
const mix = (a, b, k) => a + (b - a) * k;

export class Camera {
  constructor() { this.k = 0; this.front = null; this.oblique = null; }
  /** Views {tx, ty, tz, az, el, dist, scale, cx, cy}: the target, the direction of sight, the distance, pixels per metre at the target, its place on the screen. */
  views(front, oblique) { this.front = front; this.oblique = oblique; this.set(this.k); }
  /** Completes a view (target, direction, distance): the scale and the place on the screen at which the points fill the box. */
  fit(v, pts, box) {
    const k = this.k, keep = [this.front, this.oblique]; this.front = this.oblique = { ...v, scale: 1, cx: 0, cy: 0 }; this.set(0); const q = pts.map((p) => this.project(...p)); [this.front, this.oblique] = keep; this.k = k;
    const x = q.map((p) => p[0]), y = q.map((p) => p[1]), a = Math.min(...x), b = Math.max(...x), c = Math.min(...y), d = Math.max(...y), scale = Math.min(box.w / (b - a), box.h / (d - c));
    return { ...v, scale, cx: box.x + box.w / 2 - scale * (a + b) / 2, cy: box.y + box.h / 2 - scale * (c + d) / 2 };
  }
  set(k) {
    this.k = k;
    const a = this.front, b = this.oblique, v = {};
    for (const q of ['tx', 'ty', 'tz', 'az', 'el', 'cx', 'cy']) v[q] = mix(a[q], b[q], k);
    for (const q of ['dist', 'scale']) v[q] = exp(mix(log(a[q]), log(b[q]), k));
    this.v = v; this.f = v.dist * v.scale;
    const A = v.az, E = v.el;
    this.F = [sin(A) * cos(E), cos(A) * cos(E), -sin(E)];
    this.R = [cos(A), -sin(A), 0];
    this.U = [sin(A) * sin(E), cos(A) * sin(E), cos(E)];
  }
  /** Screen place of a point, and its distance along the line of sight. */
  project(x, y, z) {
    const { v, F, R, U, f } = this, dx = x - v.tx, dy = y - v.ty, dz = z - v.tz, w = v.dist + dx * F[0] + dy * F[1] + dz * F[2];
    return [v.cx + f * (dx * R[0] + dy * R[1]) / w, v.cy - f * (dx * U[0] + dy * U[1] + dz * U[2]) / w, w];
  }
  /** CSS transform of a canvas that shows the plane of the wall from (x0, z1), s metres per pixel. */
  css(x0, z1, s) {
    const { v, F, R, U, f } = this, dx = x0 - v.tx, dy = -v.ty, dz = z1 - v.tz;
    const w = [F[0] * s, -F[2] * s, v.dist + dx * F[0] + dy * F[1] + dz * F[2]];
    const a = [R[0] * s, 0, dx * R[0] + dy * R[1]], b = [U[0] * s, -U[2] * s, dx * U[0] + dy * U[1] + dz * U[2]];
    const H = [0, 1, 2].map((i) => [v.cx * w[i] + f * a[i], v.cy * w[i] - f * b[i], w[i]].map((q) => q / w[2]));
    const n = (q) => q.toFixed(10);
    return `matrix3d(${n(H[0][0])},${n(H[0][1])},0,${n(H[0][2])},${n(H[1][0])},${n(H[1][1])},0,${n(H[1][2])},0,0,1,0,${n(H[2][0])},${n(H[2][1])},0,${n(H[2][2])})`;
  }
}
