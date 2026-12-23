// The gallery in the frame of the wall: X right along the wall, Y into it, Z up (metres) -> three.js (X, Z, -Y).
import * as T from '../vendor/three.module.js';
import { clamp, ease, mix } from './film.js';
export { T };
const D = window.PLATFORM, G = D.gallery;
export const V = (x, y, z) => new T.Vector3(x, z, -y);
const load = (src) => new Promise((ok, no) => new T.TextureLoader().load(src, (t) => { t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; ok(t); }, undefined, no));
export async function gallery(canvas, { ghost = true } = {}) {
  const rend = new T.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true }); rend.setPixelRatio(Math.min(2, devicePixelRatio || 1)); rend.setClearColor(0xf4efe2);
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(38, 2, .05, 80); const stage = canvas.parentElement;
  const [today, elev] = await Promise.all([load('assets/wall_today.jpg'), load('assets/wall_elevation.jpg')]);
  const plane = (x0, x1, z0, z1, mat, y) => { const m = new T.Mesh(new T.PlaneGeometry(x1 - x0, z1 - z0), mat); m.position.copy(V((x0 + x1) / 2, y, (z0 + z1) / 2)); scene.add(m); return m; };
  const wall = plane(-5.8, 2.6, -3.42, 1.14, new T.MeshBasicMaterial({ map: elev, transparent: true }), .004);
  const side = new T.MeshBasicMaterial({ color: 0xd8cbb4, transparent: true }); const flank = [plane(-9, -5.8, -3.42, 1.14, side, .004), plane(2.6, 8, -3.42, 1.14, side, .004)];
  const panel = plane(-5.5, 2.2, -.38, 1.12, new T.MeshBasicMaterial({ map: today, transparent: true }), 0);
  const blank = plane(-5.26, 1.84, -.31, 1.11, new T.MeshBasicMaterial({ color: 0xe4dccb, transparent: true, opacity: 0 }), -.006);
  // today's floor and window side, drawn as a ghost
  const ghosts = new T.Group(); scene.add(ghosts); const fmat = new T.MeshBasicMaterial({ color: 0xb9ab8c, transparent: true, opacity: .34, side: T.DoubleSide, depthWrite: false }), emat = new T.LineBasicMaterial({ color: 0x8a7d62, transparent: true, opacity: .75 });
  const fl = new T.Mesh(new T.PlaneGeometry(14, 3.323), fmat); fl.rotation.x = -Math.PI / 2; fl.position.copy(V(-.5, -1.66, G.floor_z)); ghosts.add(fl);
  const box = (x0, x1, z0, z1) => { const g = new T.BoxGeometry(x1 - x0, z1 - z0, .57), m = new T.Mesh(g, new T.MeshBasicMaterial({ color: 0xc9bda2, transparent: true, opacity: .16, depthWrite: false })); m.position.copy(V((x0 + x1) / 2, G.pier_y - .285, (z0 + z1) / 2)); const e = new T.LineSegments(new T.EdgesGeometry(g), emat); e.position.copy(m.position); ghosts.add(m, e); };
  if (ghost) { const op = [[-4.45, -1.51], ...G.openings]; box(-7.5, 7.5, G.floor_z, G.sill_z); let x = -5.01; for (const [a, b] of op) { box(x, a, G.sill_z, G.ceiling_z); x = b; } box(x, x + .56, G.sill_z, G.ceiling_z); }
  const labs = []; const label = (text, x, y, z, cls = '') => { const e = document.createElement('div'); e.className = 'lab ' + cls; e.innerHTML = text; e.style.opacity = 0; stage.append(e); const o = { e, p: V(x, y, z), a: 0, set(x, y, z) { this.p.copy(V(x, y, z)); } }; labs.push(o); return o; };
  const look = new T.Vector3();
  const render = ([p, q]) => { const w = stage.clientWidth, h = stage.clientHeight; if (rend.domElement.width !== Math.round(w * rend.getPixelRatio()) || rend.domElement.height !== Math.round(h * rend.getPixelRatio())) rend.setSize(w, h, false); cam.aspect = w / h; cam.fov = w / h < 1.5 ? 56 : 38; cam.updateProjectionMatrix(); cam.position.copy(V(...p)); look.copy(V(...q)); cam.lookAt(look); cam.updateMatrixWorld(); rend.render(scene, cam);
    for (const l of labs) { const v = l.p.clone().project(cam); l.e.style.opacity = v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05 ? l.a : 0; l.e.style.left = (v.x + 1) / 2 * w + 'px'; l.e.style.top = (1 - v.y) / 2 * h + 'px'; } };
  return { scene, cam, rend, wall, panel, blank, flank, ghosts, fmat, emat, label, render, load, plane };
}
export const CAMS = (keys) => (t) => { let i = keys.findIndex((k) => t < k[0]); if (i < 0) return keys[keys.length - 1].slice(1); if (i === 0) return keys[0].slice(1); const a = keys[i - 1], b = keys[i], u = ease((t - a[0]) / (b[0] - a[0])); return [0, 1].map((j) => a[j + 1].map((v, k) => mix(v, b[j + 1][k], u))); };
// a flat stripe on the wall from p to q (X, Z), of a given width
export function stripe(scene, col, w, y = -.012) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(18), 3)); const m = new T.Mesh(g, new T.MeshBasicMaterial({ color: col, transparent: true, side: T.DoubleSide })); m.frustumCulled = false; scene.add(m);
  return { m, set(p, q, u = 1, width = w, a = 1) { m.visible = u > .001 && a > .003; if (!m.visible) return; const e = [mix(p[0], q[0], clamp(u)), mix(p[1], q[1], clamp(u))], L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, nx = -(q[1] - p[1]) / L * width / 2, nz = (q[0] - p[0]) / L * width / 2, c = [[p[0] + nx, p[1] + nz], [p[0] - nx, p[1] - nz], [e[0] + nx, e[1] + nz], [e[0] + nx, e[1] + nz], [p[0] - nx, p[1] - nz], [e[0] - nx, e[1] - nz]], P = g.attributes.position; c.forEach(([x, z], i) => P.setXYZ(i, x, z, -y)); P.needsUpdate = true; m.material.opacity = a; } }; }
export function beam(scene, col, r = .011) { const m = new T.Mesh(new T.CylinderGeometry(1, 1, 1, 10, 1, true), new T.MeshBasicMaterial({ color: col, transparent: true, opacity: .75, depthWrite: false })); scene.add(m); const up = new T.Vector3(0, 1, 0);
  return { m, set(a, b, alpha = 1, rr = r) { m.visible = alpha > .003; if (!m.visible) return; const d = b.clone().sub(a), L = d.length(); m.position.copy(a).addScaledVector(d, .5); m.quaternion.setFromUnitVectors(up, d.normalize()); m.scale.set(rr, L, rr); m.material.opacity = .75 * alpha; } }; }
