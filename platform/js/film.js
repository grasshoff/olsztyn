// A film: scenes with a caption each, a time bar, back / play / on. FILMS[id].seek(t) draws any moment; ?film=id&t=12 shows a still.
export const $ = (s, r = document) => r.querySelector(s);
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const ease = (u) => { u = clamp(u); return u * u * (3 - 2 * u); };
export const mix = (a, b, u) => a + (b - a) * u;
export const ramp = (t, a, b) => ease((t - a) / (b - a));
export const FILMS = (window.FILMS = window.FILMS || {});
export const timed = (scenes) => { let s = 0; for (const c of scenes) { c.t0 = s; s += c.d; c.t1 = s; } return scenes; };
export class Film {
  constructor(root, { id, scenes, draw, ratio = 2.4, minH = 230 }) {
    this.root = root; this.scenes = scenes; this.drawFn = draw; this.t = 0; this.playing = false; this.visible = true; this.need = true;
    timed(scenes); const s = this.T = scenes[scenes.length - 1].t1;
    this.stage = $('.stage', root); if (ratio) { const fit = () => { this.stage.style.height = Math.max(minH, Math.min(this.stage.clientWidth / ratio, innerHeight * .68)) + 'px'; this.need = true; }; new ResizeObserver(fit).observe(root); fit(); }
    const cap = document.createElement('div'); cap.className = 'cap'; cap.setAttribute('aria-live', 'polite'); this.stage.after(cap); this.cap = cap;
    const bar = document.createElement('div'); bar.className = 'bar';
    bar.innerHTML = `<button type="button" data-a="back">Back</button><button type="button" class="pri" data-a="play">Play</button><button type="button" data-a="on">On</button><div class="rng"><input type="range" min="0" max="${s}" step="0.02" value="0" aria-label="time in the film"><div class="ticks">${scenes.slice(1).map((c) => `<i style="left:${100 * c.t0 / s}%"></i>`).join('')}</div></div><span class="no"></span>`;
    cap.after(bar); this.bar = bar; this.range = $('input', bar); this.no = $('.no', bar); this.pb = $('[data-a=play]', bar);
    this.range.oninput = () => { this.play(false); this.seek(+this.range.value); };
    $('[data-a=back]', bar).onclick = () => { this.play(false); const i = this.index(); this.seek(this.scenes[Math.max(0, this.t - this.scenes[i].t0 > .6 ? i : i - 1)].t0); };
    $('[data-a=on]', bar).onclick = () => { this.play(false); this.stepTo(this.index() + 1); };
    this.pb.onclick = () => { if (!this.playing && this.t >= this.T - .05) this.seek(0); this.play(!this.playing); };
    new IntersectionObserver((e) => { this.visible = e[0].isIntersecting; this.need = true; }).observe(root);
    FILMS[id] = this;
    const q = new URLSearchParams(location.search); this.still = q.get('film') === id && q.has('t');
    this.seek(this.still ? +q.get('t') : 0);
    let last = performance.now(); const loop = (now) => { const dt = Math.min(.1, (now - last) / 1000); last = now; if (this.playing && this.visible) { this.t = Math.min(this.until ?? this.T, this.t + dt); if (this.t >= (this.until ?? this.T)) this.play(false); this.need = true; } if (this.need && this.visible) { this.need = false; this.paint(); } requestAnimationFrame(loop); }; requestAnimationFrame(loop);
  }
  index(t = this.t) { let i = this.scenes.findIndex((c) => t < c.t1 - 1e-6); return i < 0 ? this.scenes.length - 1 : i; }
  // "On" plays the next scene to its end, so that one press is one step
  stepTo(i) { if (i >= this.scenes.length) return; this.seek(this.scenes[i].t0 + .01); if (matchMedia('(prefers-reduced-motion: reduce)').matches) { this.seek(this.scenes[i].t1 - .05); return; } this.until = this.scenes[i].t1 - .04; this.playing = true; this.pb.textContent = 'Pause'; }
  play(on) { this.playing = on; if (!on || this.until) this.until = undefined; this.pb.textContent = on ? 'Pause' : 'Play'; }
  seek(t) { this.t = clamp(t, 0, this.T); this.need = true; if (this.shown !== undefined) this.paint(); }
  redraw() { this.need = true; }
  paint() {
    const i = this.index(), c = this.scenes[i]; this.range.value = this.t; this.no.textContent = `${i + 1} / ${this.scenes.length}`;
    if (this.shown !== i) { this.shown = i; const tx = typeof c.text === 'function' ? c.text() : c.text; this.cap.innerHTML = `<h3>${c.title}</h3><p>${tx}</p>${c.src ? `<p class="src">${c.src}</p>` : ''}`; }
    this.drawFn(this.t, i, clamp((this.t - c.t0) / c.d), c);
  }
  recaption() { this.shown = -1; this.need = true; }
}
export function fit2d(canvas) { const r = Math.min(2, devicePixelRatio || 1), w = canvas.clientWidth, h = canvas.clientHeight; if (canvas.width !== Math.round(w * r) || canvas.height !== Math.round(h * r)) { canvas.width = Math.round(w * r); canvas.height = Math.round(h * r); } const c = canvas.getContext('2d'); c.setTransform(r, 0, 0, r, 0, 0); return [c, w, h]; }
export const img = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('missing ' + src)); i.src = src; });
export const COL = { A: '#b0291c', B: '#c77d0a', ox: '#002147', gold: '#c9a227' };
