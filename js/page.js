// Three views of one wall: the reconstruction (story.js), the wall under the light (light.js), data and method (about.html).
import { Pyramid, WallViewer } from './viewer.js';
import { Story } from './story.js';
import { Light } from './light.js';
const $ = (q) => document.querySelector(q), json = async (u) => { const r = await fetch(u, { cache: 'no-cache' }); if (!r.ok) throw new Error(`${u}: ${r.status}`); return r.json(); };
const el = { stage: $('#stage'), gl: $('#gl'), wall: $('#wall'), ov: $('#ov'), meter: $('#meter'), strips: $('#strips'), caption: $('#caption'), play: $('#play'), steps: $('#steps'), light: $('#light'), zoom: $('#zoom'), method: $('#method') };
const tabs = ['story', 'light', 'method']; let tab = null, story, light, timer;

function hash() { clearTimeout(timer); timer = setTimeout(() => history.replaceState(null, '', address()), 250); }
const address = () => `${location.pathname}#${new URLSearchParams(tab === 'story' ? story.state() : tab === 'light' ? light.state() : { view: 'method' })}`;
function show(t) {
  if (t === tab) return; if (tab === 'story') story.leave(); if (tab === 'light') light.leave(); tab = t; document.body.className = t; el.steps.hidden = t !== 'story'; el.light.hidden = t !== 'light'; el.method.hidden = t !== 'method';
  for (const q of tabs) $(`#tab-${q}`).setAttribute('aria-selected', String(q === t)); if (t === 'story') story.enter(); if (t === 'light') light.enter(); if (t === 'method' && !el.method.firstChild.childNodes.length) fetch('about.html').then((r) => r.text()).then((h) => { el.method.firstChild.innerHTML = h; }); hash();
}
async function main() {
  const [D, albedo, normals] = await Promise.all([json('data/story.json'), Pyramid.load('tiles/albedo'), Pyramid.load('tiles/normals')]), viewer = new WallViewer(el.gl, { albedo, normals });
  story = new Story(D, el, hash); light = new Light(viewer, el, hash); globalThis.helio = { story, light, viewer };
  const q = new URLSearchParams(location.hash.slice(1)); if (q.has('step')) story.restore(q); else story.setOpen('days', false); if (q.has('v') || q.has('l') || q.has('m')) light.restore(q);
  tabs.forEach((t, i) => { const b = $(`#tab-${t}`); b.onclick = () => show(t); b.onkeydown = (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { const n = $(`#tab-${tabs[(i + d + 3) % 3]}`); n.focus(); n.click(); } }; });
  show(q.has('v') || q.has('l') || q.has('m') ? 'light' : q.get('view') === 'method' ? 'method' : 'story');
  new ResizeObserver(() => { if (tab === 'story') story.layout(); if (tab === 'light') light.moved(); }).observe(el.stage); viewer.afterRender = () => { if (tab === 'light') light.draw(); };
  $('#link').onclick = async () => { const b = $('#link'); try { await navigator.clipboard.writeText(location.origin + address()); b.textContent = 'Link copied'; } catch { b.textContent = 'Copy it from the address bar'; } setTimeout(() => { b.textContent = 'Link to this view'; }, 1800); };
  json('rti/stations.json').then((l) => light.load(l)).catch((e) => console.warn('patches', e));
}
main().catch((e) => { console.error(e); document.body.append(Object.assign(document.createElement('div'), { className: 'fatal', textContent: `The page could not start: ${e.message}` })); });
