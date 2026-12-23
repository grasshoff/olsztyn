// Deep-zoom viewer of the wall chart (WebGL2): the albedo pyramid relit with the normal pyramid, the relief as a
// depth texture, and the lamp stations of 2017 (photometric normals, reflectance, height) as fine layers. World coordinates are the chart coordinates (X, Z) of
// the panel frame P in metres; the view is a centre (cx, cz) and a scale s in metres per CSS pixel.

const VS = `#version 300 es
in vec2 aPos;
uniform vec4 uRect;   // world rect of the quad: x0, zTop, x1, zBottom
uniform vec3 uView;   // cx, cz, metres per css px
uniform vec2 uSize;   // canvas size in css px
out vec2 vWorld;
void main() {
  vec2 w = vec2(mix(uRect.x, uRect.z, aPos.x), mix(uRect.y, uRect.w, aPos.y));
  vWorld = w;
  vec2 s = (w - uView.xy) / uView.z;
  gl_Position = vec4(2.0 * s.x / uSize.x, 2.0 * s.y / uSize.y, 0.0, 1.0);
}`;

// Shared helpers of the fragment shaders.
const FS_COMMON = `#version 300 es
precision highp float;
in vec2 vWorld;
out vec4 frag;
uniform int uMode;          // 0 colour, 1 relit, 2 shading, 3 specular, 4 normals, 5 depth, 6 fine relief, 7 certainty
uniform vec3 uL;            // light direction in the chart frame (x right, y up, z out of the wall)
uniform float uAmb, uGain, uSpec, uShine, uDepRange, uRelief;   // uRelief: slopes × this, for the shading only
uniform sampler2D uDep; uniform vec4 uDepRect; uniform ivec2 uDepSize; uniform int uHasDep;
vec2 tc(vec4 r) { return vec2((vWorld.x - r.x) / (r.z - r.x), (r.y - vWorld.y) / (r.y - r.w)); }
vec3 toLin(vec3 c) { return pow(max(c, 0.0), vec3(2.2)); }
vec3 toSrgb(vec3 c) { return pow(max(c, 0.0), vec3(1.0 / 2.2)); }
vec3 diverging(float t) {           // t in [-1, 1]: -1 recessed (blue), +1 standing out (red)
  vec3 lo = vec3(0.13, 0.30, 0.62), mid = vec3(0.94, 0.92, 0.86), hi = vec3(0.70, 0.13, 0.10);
  return t < 0.0 ? mix(mid, lo, -t) : mix(mid, hi, t);
}
// relief depth (mm into the wall) by bilinear interpolation over known texels; 1e4 where unknown
float depthAt() {
  vec2 t = tc(uDepRect) * vec2(uDepSize) - 0.5;
  ivec2 i = ivec2(floor(t));
  vec2 f = t - vec2(i);
  float s = 0.0, w = 0.0;
  for (int dy = 0; dy < 2; dy++) for (int dx = 0; dx < 2; dx++) {
    ivec2 q = clamp(i + ivec2(dx, dy), ivec2(0), uDepSize - 1);
    float v = texelFetch(uDep, q, 0).r;
    float ww = (dx == 1 ? f.x : 1.0 - f.x) * (dy == 1 ? f.y : 1.0 - f.y);
    if (v < 5000.0) { s += v * ww; w += ww; }
  }
  return w > 0.05 ? s / w : 1e4;
}
vec3 steeper(vec3 n) { return normalize(vec3(n.xy * uRelief, max(n.z, 0.05))); }
vec3 shade(vec3 albedo, vec3 n) {
  if (uMode >= 6) return albedo * 0.3;             // measured by the lamp stations only
  if (uMode != 4) n = steeper(n);
  float d = max(dot(n, uL), 0.0);
  if (uMode == 0) return albedo;
  if (uMode == 1) return toSrgb(toLin(albedo) * (uAmb + (1.0 - uAmb) * d * uGain));
  if (uMode == 2) return vec3(toSrgb(vec3((uAmb + (1.0 - uAmb) * d / max(uL.z, 0.15)) * 0.21 * uGain)).r);   // the flat wall is a middle grey under any light
  if (uMode == 3) {
    vec3 h = normalize(uL + vec3(0.0, 0.0, 1.0));
    float sp = pow(max(dot(n, h), 0.0), uShine) * uSpec;
    return toSrgb(toLin(albedo) * (uAmb + (1.0 - uAmb) * d * uGain) + vec3(sp));
  }
  if (uMode == 4) return n * 0.5 + 0.5;
  float dep = uHasDep == 1 ? depthAt() : 1e4;
  if (dep > 5000.0) return albedo * 0.35;
  return mix(albedo, diverging(clamp(-dep / uDepRange, -1.0, 1.0)), 0.78);
}
`;

const FS_BASE = FS_COMMON + `
uniform sampler2D uAlb; uniform vec4 uAlbRect;
uniform sampler2D uNrm; uniform vec4 uNrmRect; uniform int uHasNrm;
void main() {
  vec3 a = texture(uAlb, tc(uAlbRect)).rgb;
  vec3 n = vec3(0.0, 0.0, 1.0);
  if (uHasNrm == 1) n = normalize(texture(uNrm, tc(uNrmRect)).rgb * 2.0 - 1.0);
  frag = vec4(shade(a, n), 1.0);
}`;

// A lamp station: reflectance (al), normals with their error (nr), height and fine relief (hd), as written by `helio rti`.
// nr: R, G = 0.5 + 0.5·sign(n)·√|n| of n_x, n_y; B = (1 + 254·error / 20°)/255, 0 = no data. hd: R·256 + G = height over the
// plane of the targets, -40 … +40 mm; B = 0.5 + 0.5·sign·√ of the fine relief (±1 mm).
const FS_STATION = FS_COMMON + `
uniform sampler2D uAl; uniform sampler2D uNr; uniform sampler2D uHd; uniform vec4 uTileRect; uniform ivec2 uTileSize;
uniform mat3 uStMap; uniform vec3 uStOf, uStTo, uStX, uStZ; uniform vec2 uStMid;       // the station's colour carried to that of the chart, in logarithms
uniform float uFineRange;   // mm
float dec(float v) { float q = v * 2.0 - 1.0; return sign(q) * q * q; }
vec3 rainbow(float t) {     // certain: pale; uncertain: gold to red
  return t < 0.5 ? mix(vec3(0.93, 0.95, 0.97), vec3(0.95, 0.76, 0.31), t * 2.0) : mix(vec3(0.95, 0.76, 0.31), vec3(0.62, 0.12, 0.10), t * 2.0 - 1.0);
}
void main() {
  // bilinear over the texels that hold data: the border of the station and the sphere do not bleed in
  vec2 t = tc(uTileRect) * vec2(uTileSize) - 0.5;
  ivec2 i = ivec2(floor(t)); vec2 f = t - vec2(i);
  vec3 al = vec3(0.0), hd = vec3(0.0); vec2 nn = vec2(0.0); float er = 0.0, w = 0.0;
  for (int dy = 0; dy < 2; dy++) for (int dx = 0; dx < 2; dx++) {
    ivec2 q = clamp(i + ivec2(dx, dy), ivec2(0), uTileSize - 1);
    vec3 b = texelFetch(uNr, q, 0).rgb;
    if (b.b < 0.5 / 255.0) continue;
    float ww = (dx == 1 ? f.x : 1.0 - f.x) * (dy == 1 ? f.y : 1.0 - f.y);
    vec3 z = texelFetch(uHd, q, 0).rgb;
    al += ww * toLin(texelFetch(uAl, q, 0).rgb);
    nn += ww * vec2(dec(b.r), dec(b.g));
    er += ww * (b.b * 255.0 - 1.0) / 254.0 * 20.0;
    hd += ww * vec3((z.r * 255.0 * 256.0 + z.g * 255.0) / 65535.0 * 80.0 - 40.0, dec(z.b), 0.0);
    w += ww;
  }
  if (w < 0.5) discard;
  al /= w; nn /= w; er /= w; hd /= w;
  vec3 n = vec3(nn, sqrt(max(1.0 - dot(nn, nn), 0.0025)));
  vec3 albedo = toSrgb(exp(uStMap * (log(max(al, 1e-4)) - uStOf) + uStTo + uStX * (vWorld.x - uStMid.x) + uStZ * (vWorld.y - uStMid.y)));
  vec3 c;
  if (uMode == 5) c = mix(albedo, diverging(clamp(hd.x / uDepRange, -1.0, 1.0)), 0.78);
  else if (uMode == 6) c = diverging(clamp(hd.y / uFineRange, -1.0, 1.0));
  else if (uMode == 7) c = rainbow(clamp(er / 20.0, 0.0, 1.0)) * (0.45 + 0.55 * albedo.g);
  else c = shade(albedo, normalize(n));
  frag = vec4(c, 1.0);
}`;

function compile(gl, vs, fs) {
  const mk = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) + '\n' + src);
    return s;
  };
  const p = gl.createProgram();
  gl.attachShader(p, mk(gl.VERTEX_SHADER, vs));
  gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
  gl.bindAttribLocation(p, 0, 'aPos');
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(p, i);
    u[info.name] = gl.getUniformLocation(p, info.name);
  }
  return { p, u };
}

/** A tile pyramid written by `helio pyramid`: <base>/<level>/<col>_<row>.<ext>, info.json beside it. */
export class Pyramid {
  constructor(base, info) {
    this.base = base.replace(/\/$/, '');
    this.query = info.version ? `?v=${info.version}` : '';   // tiles are cached a day: a new computation has a new address
    this.info = info;
    this.T = info.tile;
    this.levels = info.levels;
    this.maxLevel = info.levels.length - 1;
  }
  static async load(base) {
    const r = await fetch(base.replace(/\/$/, '') + '/info.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error('no pyramid at ' + base);
    return new Pyramid(base, await r.json());
  }
  url(L, c, r) {
    return `${this.base}/${L}/${c}_${r}.${this.info.format}${this.query}`;
  }
  /** World rect [x0, zTop, x1, zBottom] of tile (L, c, r). */
  rect(L, c, r) {
    const lv = this.levels[L], p = lv.pixel_m, T = this.T;
    const tw = Math.min(T, lv.width - c * T), th = Math.min(T, lv.height - r * T);
    const x0 = this.info.x0 + c * T * p, zt = this.info.z1 - r * T * p;
    return [x0, zt, x0 + tw * p, zt - th * p];
  }
  /** Tile of level L that contains world point (x, z). */
  tileAt(L, x, z) {
    const lv = this.levels[L], p = lv.pixel_m, T = this.T;
    const c = Math.floor((x - this.info.x0) / p / T), r = Math.floor((this.info.z1 - z) / p / T);
    return [Math.min(Math.max(c, 0), lv.cols - 1), Math.min(Math.max(r, 0), lv.rows - 1)];
  }
  /** Finest level whose texels are no smaller than `metresPerDevicePx` would need (texel <= device pixel). */
  levelFor(metresPerDevicePx) {
    for (let L = 0; L <= this.maxLevel; L++) if (this.levels[L].pixel_m <= metresPerDevicePx * 1.0) return L;
    return this.maxLevel;
  }
  extent() {
    const lv = this.levels[this.maxLevel];
    return [this.info.x0, this.info.z1, this.info.x0 + lv.width * lv.pixel_m, this.info.z1 - lv.height * lv.pixel_m];
  }
}

/** Texture cache with a bounded number of parallel loads and LRU eviction. */
class TextureCache {
  constructor(gl, onLoad, max = 360, parallel = 8) {
    this.gl = gl;
    this.onLoad = onLoad;
    this.max = max;
    this.parallel = parallel;
    this.map = new Map();
    this.queue = [];
    this.active = 0;
    this.frame = 0;
  }
  get(url) {
    const e = this.map.get(url);
    if (e) e.used = this.frame;
    return e && e.tex ? e : null;
  }
  want(url, priority, mipmap) {
    const e = this.map.get(url);
    if (e) { e.used = this.frame; return; }
    this.map.set(url, { tex: null, used: this.frame, loading: false, mipmap });
    this.queue.push({ url, priority });
  }
  pump() {
    this.queue.sort((a, b) => a.priority - b.priority);
    while (this.active < this.parallel && this.queue.length) {
      const { url } = this.queue.shift();
      const e = this.map.get(url);
      if (!e || e.loading || e.tex) continue;
      if (e.used < this.frame - 1) { this.map.delete(url); continue; } // no longer wanted
      e.loading = true;
      this.active++;
      fetch(url)
        .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(r.status))))
        .then((b) => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }))
        .then((bmp) => {
          const gl = this.gl;
          const tex = gl.createTexture();
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          if (e.mipmap) {
            gl.generateMipmap(gl.TEXTURE_2D);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
          } else {
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          }
          bmp.close();
          e.tex = tex;
          e.used = this.frame;
        })
        .catch(() => { e.failed = true; })
        .finally(() => {
          e.loading = false;
          this.active--;
          this.onLoad();
          this.pump();
        });
    }
  }
  evict(keep = new Set()) {
    if (this.map.size <= this.max) return;
    const items = [...this.map.entries()].filter(([u, e]) => e.tex && !keep.has(u)).sort((a, b) => a[1].used - b[1].used);
    for (const [u, e] of items) {
      if (this.map.size <= this.max) break;
      if (e.used >= this.frame) continue;
      this.gl.deleteTexture(e.tex);
      this.map.delete(u);
    }
  }
}

export class WallViewer {
  constructor(canvas, { albedo, normals, onChange }) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true, alpha: false });
    if (!gl) throw new Error('WebGL2 is not available in this browser');
    this.gl = gl;
    this.alb = albedo;
    this.nrm = normals;
    this.stations = [];
    this.onChange = onChange || (() => {});
    this.base = compile(gl, VS, FS_BASE);
    this.station = compile(gl, VS, FS_STATION);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.cache = new TextureCache(gl, () => this.requestRender());
    this.depth = null;
    this.shading = { mode: 1, L: [-0.5, 0.35, 0.79], amb: 0.12, gain: 1.6, spec: 0.35, shine: 40, depRange: 15, relief: 1, fineRange: 0.3 };
    const [x0, zt, x1, zb] = albedo.extent();
    this.view = { cx: (x0 + x1) / 2, cz: (zt + zb) / 2, s: 0.01 };
    this.pending = false;
    this.stats = { level: 0, tiles: 0 };
    // keep the coarsest levels always at hand as fallback
    for (const P of [albedo, normals]) for (let L = 0; L <= Math.min(2, P.maxLevel); L++) {
      const lv = P.levels[L];
      for (let c = 0; c < lv.cols; c++) for (let r = 0; r < lv.rows; r++) this.cache.want(P.url(L, c, r), -1, P === albedo);
    }
    this.cache.pump();
    this.autoFit = true; // refit the whole wall on resizes until the view is moved by hand or set from a link
    new ResizeObserver(() => {
      if (this.autoFit) this.fitAll(true);
      this.requestRender();
    }).observe(canvas);
  }

  /** Relief as depth texture: Float32Array of metres into the wall (NaN unknown) on the grid. */
  setDepth(dy, grid) {
    const gl = this.gl;
    const mm = new Float32Array(dy.length);
    for (let i = 0; i < dy.length; i++) mm[i] = Number.isFinite(dy[i]) ? dy[i] * 1000 : 1e4;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, grid.width, grid.height, 0, gl.RED, gl.FLOAT, mm);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.depth = { tex, rect: [grid.x0, grid.z1, grid.x0 + grid.width * grid.pixel_m, grid.z1 - grid.height * grid.pixel_m], size: [grid.width, grid.height] };
    this.requestRender();
  }

  /** A lamp station: {id, al, nr, hd (Pyramids), meta}. */
  addStation(st) {
    this.stations.push(st);
    this.requestRender();
  }

  setShading(patch) {
    Object.assign(this.shading, patch);
    this.requestRender();
  }

  size() {
    return [Math.max(this.canvas.clientWidth, 1), Math.max(this.canvas.clientHeight, 1)];   // the layout size: a perspective transform does not count
  }
  worldToScreen(x, z) {
    const [w, h] = this.size();
    return [w / 2 + (x - this.view.cx) / this.view.s, h / 2 - (z - this.view.cz) / this.view.s];
  }
  screenToWorld(px, py) {
    const [w, h] = this.size();
    return [this.view.cx + (px - w / 2) * this.view.s, this.view.cz - (py - h / 2) * this.view.s];
  }
  setView(v, auto = false) {
    if (!auto) this.autoFit = false;
    Object.assign(this.view, v);
    this.view.s = Math.min(Math.max(this.view.s, 0.00001), 0.05);
    this.requestRender();
    this.onChange(this.view);
  }
  zoomAt(px, py, factor) {
    const [x, z] = this.screenToWorld(px, py);
    const s = Math.min(Math.max(this.view.s * factor, 0.00001), 0.05);
    const [w, h] = this.size();
    this.setView({ s, cx: x - (px - w / 2) * s, cz: z + (py - h / 2) * s });
  }
  panBy(dx, dy) {
    this.setView({ cx: this.view.cx - dx * this.view.s, cz: this.view.cz + dy * this.view.s });
  }
  fitRect(x0, z0, x1, z1, margin = 0.04, auto = false) {
    const [w, h] = this.size();
    const s = Math.max((x1 - x0) / w, (z1 - z0) / h) * (1 + margin);
    this.setView({ cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, s }, auto);
  }
  fitAll(auto = false) {
    const [x0, zt, x1, zb] = this.alb.extent();
    this.fitRect(x0, zb, x1, zt, 0.04, auto);
    if (auto) this.autoFit = true;
  }

  requestRender() {
    if (this.pending) return;
    this.pending = true;
    requestAnimationFrame(() => {
      this.pending = false;
      this.render();
    });
  }

  visibleWorld() {
    const [w, h] = this.size();
    const [x0, z1] = this.screenToWorld(0, 0);
    const [x1, z0] = this.screenToWorld(w, h);
    return [x0, z0, x1, z1];
  }

  /** Best loaded texture for world tile region at level L of pyramid P, walking up to coarser levels. */
  bestTile(P, L, x, z, isAlb, priority) {
    const [c, r] = P.tileAt(L, x, z);
    const url = P.url(L, c, r);
    this.cache.want(url, priority, isAlb);
    for (let l = L; l >= 0; l--) {
      const [cc, rr] = P.tileAt(l, x, z);
      const e = this.cache.get(P.url(l, cc, rr));
      if (e) return { tex: e.tex, rect: P.rect(l, cc, rr), level: l };
    }
    return null;
  }

  lightUnit() {
    const L = this.shading.L, n = Math.hypot(L[0], L[1], L[2]) || 1;
    return [L[0] / n, L[1] / n, L[2] / n];
  }

  setCommonUniforms(prog, w, h) {
    const gl = this.gl, u = prog.u, sh = this.shading;
    gl.uniform3f(u.uView, this.view.cx, this.view.cz, this.view.s);
    gl.uniform2f(u.uSize, w, h);
    gl.uniform1i(u.uMode, sh.mode);
    const L = sh.L, n = Math.hypot(L[0], L[1], L[2]) || 1;
    gl.uniform3f(u.uL, L[0] / n, L[1] / n, L[2] / n);
    gl.uniform1f(u.uAmb, sh.amb);
    gl.uniform1f(u.uGain, sh.gain);
    if (u.uSpec) gl.uniform1f(u.uSpec, sh.spec);
    if (u.uShine) gl.uniform1f(u.uShine, sh.shine);
    if (u.uRelief) gl.uniform1f(u.uRelief, sh.relief);
    if (u.uDepRange) gl.uniform1f(u.uDepRange, sh.depRange);
    if (u.uDep) {
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.depth ? this.depth.tex : null);
      gl.uniform1i(u.uDep, 2);
      gl.uniform1i(u.uHasDep, this.depth ? 1 : 0);
      if (this.depth) {
        gl.uniform4f(u.uDepRect, ...this.depth.rect);
        gl.uniform2i(u.uDepSize, ...this.depth.size);
      }
    }
  }

  render() {
    const gl = this.gl;
    const dpr = window.devicePixelRatio || 1;
    const [w, h] = this.size();
    const W = Math.round(w * dpr), H = Math.round(h * dpr);
    if (this.canvas.width !== W || this.canvas.height !== H) {
      this.canvas.width = W;
      this.canvas.height = H;
    }
    gl.viewport(0, 0, W, H);
    gl.clearColor(0.0, 0.09, 0.2, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    this.cache.frame++;
    const mpd = this.view.s / dpr;
    const L = this.alb.levelFor(mpd);
    const Ln = Math.min(L, this.nrm.maxLevel);
    const [vx0, vz0, vx1, vz1] = this.visibleWorld();
    const lv = this.alb.levels[L], p = lv.pixel_m, T = this.alb.T;
    const c0 = Math.max(0, Math.floor((vx0 - this.alb.info.x0) / (T * p)));
    const c1 = Math.min(lv.cols - 1, Math.floor((vx1 - this.alb.info.x0) / (T * p)));
    const r0 = Math.max(0, Math.floor((this.alb.info.z1 - vz1) / (T * p)));
    const r1 = Math.min(lv.rows - 1, Math.floor((this.alb.info.z1 - vz0) / (T * p)));
    const prog = this.base;
    gl.useProgram(prog.p);
    gl.bindVertexArray(this.vao);
    this.setCommonUniforms(prog, w, h);
    const ccx = this.view.cx, ccz = this.view.cz;
    let drawn = 0;
    const needNormals = this.shading.mode !== 0 && this.shading.mode !== 5;
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const rect = this.alb.rect(L, c, r);
        const mx = (rect[0] + rect[2]) / 2, mz = (rect[1] + rect[3]) / 2;
        const prio = Math.hypot(mx - ccx, mz - ccz);
        const a = this.bestTile(this.alb, L, mx, mz, true, prio);
        if (!a) continue;
        const n = needNormals ? this.bestTile(this.nrm, Ln, mx, mz, false, prio) : null;
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, a.tex);
        gl.uniform1i(prog.u.uAlb, 0);
        gl.uniform4f(prog.u.uAlbRect, ...a.rect);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, n ? n.tex : null);
        gl.uniform1i(prog.u.uNrm, 1);
        gl.uniform1i(prog.u.uHasNrm, n ? 1 : 0);
        if (n) gl.uniform4f(prog.u.uNrmRect, ...n.rect);
        gl.uniform4f(prog.u.uRect, ...rect);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        drawn++;
      }
    }
    this.stats = { level: L, normalLevel: Ln, tiles: drawn, texelMm: p * 1000 };
    this.renderStations(w, h, mpd, [vx0, vz0, vx1, vz1]);
    this.cache.pump();
    this.cache.evict();
    if (this.afterRender) this.afterRender();
  }

  renderStations(w, h, mpd, vis) {
    const shown = this.stations.filter((st) => st.visible);
    if (!shown.length) return;
    const gl = this.gl, prog = this.station;
    gl.useProgram(prog.p);
    this.setCommonUniforms(prog, w, h);
    gl.uniform1f(prog.u.uFineRange, this.shading.fineRange);
    for (const st of shown) {
      const [fx0, fzt, fx1, fzb] = st.nr.extent();
      if (fx1 < vis[0] || fx0 > vis[2] || fzt < vis[1] || fzb > vis[3]) continue;
      const q = st.meta.colour;                                       // its map is symmetric: rows or columns, the same
      gl.uniformMatrix3fv(prog.u.uStMap, false, q.map.flat());
      gl.uniform3f(prog.u.uStOf, ...q.of); gl.uniform3f(prog.u.uStTo, ...q.to); gl.uniform3f(prog.u.uStX, ...q.x); gl.uniform3f(prog.u.uStZ, ...q.z);
      gl.uniform2f(prog.u.uStMid, (fx0 + fx1) / 2, (fzt + fzb) / 2);
      const P = st.nr;
      const L = P.levelFor(mpd);
      const lv = P.levels[L], p = lv.pixel_m, T = P.T;
      const c0 = Math.max(0, Math.floor((vis[0] - P.info.x0) / (T * p))), c1 = Math.min(lv.cols - 1, Math.floor((vis[2] - P.info.x0) / (T * p)));
      const r0 = Math.max(0, Math.floor((P.info.z1 - vis[3]) / (T * p))), r1 = Math.min(lv.rows - 1, Math.floor((P.info.z1 - vis[1]) / (T * p)));
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
        const rect = P.rect(L, c, r);
        const mx = (rect[0] + rect[2]) / 2, mz = (rect[1] + rect[3]) / 2;
        const prio = Math.hypot(mx - this.view.cx, mz - this.view.cz) - 1;
        const t = this.bestTriple([st.nr, st.al, st.hd], L, mx, mz, prio);
        if (!t) continue;
        t.tex.forEach((x, k) => { gl.activeTexture([gl.TEXTURE0, gl.TEXTURE1, gl.TEXTURE3][k]); gl.bindTexture(gl.TEXTURE_2D, x); });
        gl.uniform1i(prog.u.uNr, 0); gl.uniform1i(prog.u.uAl, 1); gl.uniform1i(prog.u.uHd, 3);
        gl.uniform4f(prog.u.uTileRect, ...t.rect);
        gl.uniform2i(prog.u.uTileSize, ...t.size);
        gl.uniform4f(prog.u.uRect, ...rect);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    }
  }

  /** The finest level at which all pyramids of a station have the tile loaded (they share one lattice). */
  bestTriple(Ps, L, x, z, priority) {
    const [c, r] = Ps[0].tileAt(L, x, z);
    for (const P of Ps) this.cache.want(P.url(L, c, r), priority, false);
    for (let l = L; l >= 0; l--) {
      const [cc, rr] = Ps[0].tileAt(l, x, z);
      const e = Ps.map((P) => this.cache.get(P.url(l, cc, rr)));
      if (e.every(Boolean)) {
        const lv = Ps[0].levels[l], T = Ps[0].T;
        return { tex: e.map((q) => q.tex), rect: Ps[0].rect(l, cc, rr), size: [Math.min(T, lv.width - cc * T), Math.min(T, lv.height - rr * T)] };
      }
      if (l === 0) for (const P of Ps) this.cache.want(P.url(0, 0, 0), priority - 1, false);
    }
    return null;
  }
}
