// Scroll choreography, controls, labels, film playback and the frame loop.
import * as THREE from 'three';
import { Stage } from './stage.js';
import { buildWatch } from './watch.js';
import { Sound } from './sound.js';
import { frame, score, TITLES, LENGTH } from './film.js';

const $ = i => document.getElementById(i), clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), io = x => x * x * (3 - 2 * x);
const lerp = (a, b, t) => a + (b - a) * t, still = matchMedia('(prefers-reduced-motion:reduce)').matches;
const wait = p => $('wait').style.transform = `scaleX(${p})`;
const secs = () => { const d = new Date(); return (d.getHours() % 12) * 3600 + d.getMinutes() * 60 + d.getSeconds() + d.getMilliseconds() / 1000; };

// ---------- poses ----------
// Offsets along the axis for every layer, in millimetres.
const X = { glassBack: 64, winding: 46, cock: 38, bridges: 29, balance: 19, palletBridge: 13, escape: 7, train: 0, plate: -10, motion: -21, dial: -32, hands: -44, case: -70, glassFront: -96 };
const OPEN = { glassBack: 200, winding: 190, cock: 180, bridges: 165, balance: 0, palletBridge: 0, escape: 0, train: 0, plate: 0, motion: 0, dial: -170, hands: -180, case: -190, glassFront: -200 };
const ZERO = Object.fromEntries(Object.keys(X).map(k => [k, 0]));
const V = { az: 0, el: 0, dist: 120, x: 0, y: 0, z: 0, fov: 28, roll: 0, sx: 0, sy: 0, ap: 0, light: 0, shadow: 30, tip: 0 };
const K = (u, o, layers = ZERO, glow = 1) => ({ u, v: { ...V, ...o }, layers, glow });
function poses(narrow, asp) {
  const n = narrow, fit = n ? Math.max(1, 0.86 / asp) : Math.max(1, 1.5 / asp), side = n ? { sx: 0, sy: 0.17 } : { sx: 0.2, sy: -0.01 }, mid = n ? side : { sx: 0.175, sy: 0 }, off = n ? side : { sx: innerWidth < 1000 ? 0.31 : 0.25, sy: -0.02 };
  const far = n ? { az: 0, el: 0, tip: 62, y: -13, dist: 455 * Math.max(1, 0.5 / asp), sy: -0.055 } : { dist: 258 * Math.max(1, 1.5 / asp), sy: -0.08, z: 15 };
  return {
    hero: [K(0, { az: -26, el: 9, y: 4.5, dist: 142 * fit, ...side, light: -14 }), K(1, { az: -8, el: 7, y: 4.5, dist: 136 * fit, ...side, light: 10 })],
    apart: [K(0, { az: n ? 0 : 14, el: 6, y: 3, dist: (n ? 190 : 150) * fit, sy: -0.04 }, ZERO, 0.3), K(0.34, { az: 58, el: 13, shadow: 85, light: 20, ...far }, X, 0.3), K(1, { az: 124, el: 17, shadow: 85, light: 50, ...far, ...(n && { tip: 118 }) }, X, 0.3)],
    train: [K(0, { az: 204, el: 26, x: 0, y: -0.5, z: -2, dist: 108 * fit, ...mid, light: -30, ap: 0.12 }, OPEN), K(1, { az: 170, el: 33, x: 0, y: -0.5, z: -2, dist: 102 * fit, ...mid, light: 30, ap: 0.12 }, OPEN)],
    beat: [K(0, { az: 206, el: 36, x: 6, y: -8.2, z: -2.3, dist: 34 * fit, fov: 24, ...off, ap: 1.1, shadow: 14, light: -20 }, { ...OPEN, palletBridge: 175 }), K(1, { az: 184, el: 31, x: 5.8, y: -8.6, z: -2.3, dist: 31 * fit, fov: 24, ...off, ap: 1.1, shadow: 14, light: 40 }, { ...OPEN, palletBridge: 175 })],
    finish: [K(0, { az: 28, el: 8, y: 4.5, dist: 146 * fit, ...side, ...(!n && innerWidth < 1100 && { sx: 0.25 }), ...(n && { sy: 0.24, dist: 205 * fit }), light: 10 }, ZERO, 0.3), K(1, { az: -22, el: 8, y: 4.5, dist: 142 * fit, ...side, ...(!n && innerWidth < 1100 && { sx: 0.25 }), ...(n && { sy: 0.24, dist: 205 * fit }), light: -20 }, ZERO, 0.3)],
  };
}
const blend = (a, b, t) => { const v = {}, l = {}; for (const k in V) v[k] = lerp(a.v[k], b.v[k], t); for (const k in ZERO) l[k] = lerp(a.layers[k], b.layers[k], t); return { v, layers: l, glow: lerp(a.glow, b.glow, t) }; };
const along = (ks, u) => { let i = 0; while (i < ks.length - 2 && u > ks[i + 1].u) i++; return blend(ks[i], ks[i + 1], io(clamp((u - ks[i].u) / (ks[i + 1].u - ks[i].u)))); };

// ---------- labels ----------
const APART = [['glassBack', 'Sapphire back', 0, 18, 8.4], ['winding', 'Winding wheels', 4, 12, 5.8], ['cock', 'Balance cock', -11, 12, 6.5], ['bridges', 'Bridges', 3, 16, 5], ['balance', 'Balance and hairspring', -10, -7.6, 4], ['escape', 'Escape wheel and lever', -4.5, -12.8, 2.4], ['train', 'Barrel and gear train', 4.3, 15, 2], ['plate', 'Main plate', 0, -17.4, -1], ['motion', 'Motion works', 0, 8.4, -2.5], ['dial', 'Enamel dial', 0, -17.4, -3.8], ['hands', 'Hands', -6, 9, -5], ['case', 'Case', 0, -21, 0], ['glassFront', 'Crystal', 0, 18, -7]];
const GEARS = [['barrel', 'Barrel, 84 teeth', 'one turn in 7 hours', 0, 7.4], ['centre', 'Centre wheel, 80 teeth', 'one hour', -5, 0.8], ['third', 'Third wheel, 75 teeth', '7½ minutes', 4.4, -1.2], ['fourth', 'Fourth wheel, 80 teeth', 'one minute', 1.6, -3.9], ['escape', 'Escape wheel, 15 teeth', 'six seconds', -2.2, -1.4]];
const tags = [...APART.map(a => ({ s: 'apart', t: a[1], a })), ...GEARS.map(a => ({ s: 'train', t: a[1], d: a[2], a }))].map(o => { const e = document.createElement('div'), l = document.createElement('i'), s = document.createElement('span'); s.textContent = o.t; if (o.d) { const m = document.createElement('small'); m.textContent = o.d; s.append(m); } e.append(l, s); $('tags').append(e); return { ...o, e, l, x: s }; });

// ---------- finishes ----------
const OPT = {
  Case: { Steel: ['#dcd9d4', 0.12], 'Rose gold': ['#efc3ad', 0.12], 'Black steel': ['#3a3836', 0.2] },
  Dial: { Porcelain: ['#f3f1ec', '#24211e', '#b0122e'], Charcoal: ['#2b2927', '#e9e5dd', '#ff6b78'], Ruby: ['#6b0d20', '#f6e9e4', '#ffc7b8'] },
  Hands: { Blued: ['#5a83e4', 0.2], Steel: ['#e4e1dc', 0.12], Gold: ['#f0d29b', 0.13] },
  Movement: { Steel: ['#c4c0ba', 0.27], Gilt: ['#ecd2a4', 0.26], Black: ['#4a4744', 0.3] },
};
const SW = { Blued: '#2c4d9e', Steel: '#b9b5af', Gold: '#d9b36b', Gilt: '#d9b36b', Black: '#33302d', 'Rose gold': '#d79c82', 'Black steel': '#33302d' };
$('opts').innerHTML = Object.entries(OPT).map(([g, o]) => `<fieldset><legend>${g}</legend><div class="row">${Object.entries(o).map(([n, v], i) => `<label><input type="radio" id="${g}-${i}" name="${g}" value="${n}"${i ? '' : ' checked'}><i style="background:${SW[n] || v[0]}"></i>${n}</label>`).join('')}</div></fieldset>`).join('') + '<button type="button" id="flip">Turn it over</button>';

// ---------- start ----------
let stage, W;
try { stage = new Stage($('view')); } catch (e) { $('wait').remove(); $('view').remove(); for (const i of ['sound', 'film1', 'film2', 'finish']) $(i).style.display = 'none'; for (const q of document.querySelectorAll('#beat output,#beat label,#beat input')) q.style.display = 'none'; document.querySelector('#hero p').textContent = 'This page draws a running mechanical watch in 3D, which needs WebGL 2. This browser has it switched off, so only the words are here.'; throw e; }
wait(0.4); await new Promise(r => setTimeout(r, 30));
W = await buildWatch(); stage.scene.add(W.root); wait(0.85);
const { M } = W, goal = [];
const choose = (g, n, now) => { const o = OPT[g][n]; if (g === 'Dial') { W.paintDial(...o); return; } const m = { Case: M.caseM, Hands: M.hands, Movement: M.bridge }[g]; const t = { m, c: new THREE.Color(o[0]), r: o[1] }; if (now) { m.color.copy(t.c); m.roughness = t.r; } else { goal.splice(0, goal.length, ...goal.filter(x => x.m !== m), t); } };
await document.fonts?.load('500 40px Archivo').catch(() => {}); for (const g in OPT) choose(g, Object.keys(OPT[g])[0], 1);
$('opts').addEventListener('change', e => choose(e.target.name, e.target.value));

const snd = new Sound(); let soundOn = false;
$('sound').onclick = () => { soundOn = !soundOn; if (soundOn) snd.start(); $('sound').textContent = soundOn ? 'Sound on' : 'Sound off'; $('sound').setAttribute('aria-pressed', soundOn); };

// ---------- layout ----------
let P, narrow, secsEl = [...document.querySelectorAll('#story section')], box = [], quality = 1, dpr = 1;
function size() {
  const w = innerWidth, h = innerHeight; narrow = w <= 600 || w / h <= 1.1; P = poses(narrow, w / h);
  dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(2.8e6 / (w * h))) * quality; stage.resize(w, h, dpr);
  box = secsEl.map(s => ({ id: s.id, el: s, top: s.offsetTop, end: s.offsetTop + s.offsetHeight - h, bg: new THREE.Color(s.dataset.bg), dark: s.classList.contains('dark') }));
}
size(); addEventListener('resize', size); document.fonts?.ready.then(size);

// ---------- drag ----------
let dx = 0, dy = 0, vx = 0, hold = null, flip = 0, flipNow = 0;
addEventListener('pointerdown', e => { if (e.button || e.target.closest('button,label,input,a,footer') || film) return; hold = { x: e.clientX, y: e.clientY }; $('view').classList.add('held'); });
addEventListener('pointermove', e => { if (!hold) return; const a = (e.clientX - hold.x) * 0.32; dx -= a; vx = -a; if (e.pointerType !== 'touch') dy = clamp(dy + (e.clientY - hold.y) * 0.25, -50, 60); hold = { x: e.clientX, y: e.clientY }; });
for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => { hold = null; $('view').classList.remove('held'); });
$('flip').onclick = () => { flip += 180; dx = 0; $('flip').textContent = flip % 360 ? 'Show the dial' : 'Turn it over'; };

// ---------- slow motion ----------
const rateOf = () => 200 ** -(+$('slow').value); const say = () => { const k = Math.round(1 / rateOf()); $('rate').textContent = k < 2 ? 'Real time' : `${k} times slower`; }; $('slow').addEventListener('input', say); say();

// ---------- film ----------
let film = null; const cap = document.querySelector('#cine p');
function play() { snd.start(); const t0 = snd.c.currentTime + 0.25; film = { t0, stop: score(snd, t0), T0: Math.floor(T), now: secs() }; document.body.classList.add('film'); $('skip').focus({ preventScroll: true }); }
function stop() { if (!film) return; film.stop(); film = null; document.body.classList.remove('film'); shown = null; $('film2').focus({ preventScroll: true }); }
$('film1').onclick = $('film2').onclick = play; $('skip').onclick = stop; addEventListener('keydown', e => { if (e.key === 'Escape') stop(); });
let shown = null;
function caption(t) {
  const c = TITLES.find(c => t >= c[0] && t < c[1]); if (!c) { cap.style.opacity = 0; return; }
  if (shown !== c) { shown = c; cap.textContent = c[2]; cap.className = c[3] ? 'end' : c[0] === 5.6 ? '' : 'side'; }
  const a = clamp((t - c[0]) / 0.9), b = clamp((c[1] - t) / 0.35), e = 1 - (1 - a) ** 4;
  cap.style.opacity = Math.min(clamp(a * 3), b); cap.style.fontStretch = `${lerp(62, 125, e)}%`; cap.style.fontVariationSettings = `"wdth" ${lerp(62, 125, e).toFixed(1)},"wght" ${lerp(300, 520, e).toFixed(0)}`; cap.style.color = t > 4.8 && t < 9.6 ? '#23211f' : '';
}

// ---------- frame ----------
let T = secs(), shift = 0, last = 0, lastBeat = 0, scroll = scrollY, rate = 1, slowN = 0, frames = 0, spent = 0, intro = still || scrollY > 200 ? 1 : 0, cur = 'hero';
const v3 = new THREE.Vector3(), top = new THREE.Color(), bot = new THREE.Color(), F = stage.fin.uniforms;
function setLayers(z) { for (const k in ZERO) { const g = W.layers[k], o = z[k] ?? 0; g.position.z = o; g.visible = Math.abs(o) < 110; } }
function glowGears(t) { ['barrel', 'centre', 'third', 'fourth', 'escape'].forEach((k, i) => { const q = t == null ? 0 : Math.exp(-(((t % 5.6) - 0.5 - i * 0.75) ** 2) * 9); for (const m of W.hot[k]) m.emissiveIntensity = q * 0.85; }); }

function draw(ms) {
  const dt = Math.min(0.05, (ms - last) / 1000 || 0.016); last = ms;
  if (film) {
    const t = snd.c.currentTime - film.t0; if (t >= LENGTH) { stop(); return; }
    const f = frame(Math.max(0, t), { X, OPEN, T0: film.T0, now: film.now + t }); setLayers(f.z); W.root.rotation.x = 0; W.update(f.T, f.hands ?? 0); glowGears(f.hot);
    if (stage.w / stage.h < 1.2) f.v.dist *= clamp(1.25 / (stage.w / stage.h), 1, 2.2); else if (t < 4.8 || (t >= 9.6 && t < 27.2)) f.v.sx = 0.17; stage.view(f.v); F.top.value.set(f.bg); F.bot.value.set(f.bg); F.split.value = -1; F.fade.value = f.fade ?? 1; F.glowA.value = f.bg === '#e8e5df' ? 0.3 : 1; caption(t); T = film.T0 + t; stage.render(ms / 1000); return;
  }
  // scroll position → pose
  scroll = still ? scrollY : lerp(scroll, scrollY, 1 - Math.exp(-dt * 11)); const y = scroll, h = stage.h; let i = box.length - 1; while (i > 0 && y < box[i].top) { if (y >= box[i - 1].end) break; i--; }
  const b = box[i]; let pose;
  if (i > 0 && y < b.top) { const a = box[i - 1], k = io(clamp((y - a.end) / (b.top - a.end))); pose = blend(P[a.id].at(-1), P[b.id][0], k); cur = k > 0.5 ? b.id : a.id; }
  else { pose = along(P[b.id], clamp((y - b.top) / Math.max(1, b.end - b.top))); cur = b.id; }
  if (y > box.at(-1).end + h * 1.02) return; // the footer covers the canvas
  const v = pose.v;
  if (intro < 1) { intro = Math.min(1, intro + dt / 2.6); const e = (1 - intro) ** 4; for (const k in ZERO) pose.layers[k] += X[k] * e * 0.8; v.az += 70 * e; v.dist *= 1 + 0.5 * e; v.light -= 90 * e; }
  if (!hold) { dx += vx; vx *= 0.93; const back = cur === 'finish' || cur === 'hero' ? 0.25 : 1.2; dx *= Math.exp(-dt * back); dy *= Math.exp(-dt * back); }
  const show = cur === 'finish' ? flip : Math.round(flip / 360) * 360; flipNow = lerp(flipNow, show, still ? 1 : 1 - Math.exp(-dt * 4.5));
  const idle = still ? 0 : Math.sin(ms / 3400) * 1.6; v.az += dx + flipNow + idle; v.el = clamp(v.el + dy, -80, 85);
  W.root.rotation.x = v.tip * Math.PI / 180; setLayers(pose.layers);
  // time
  const macro = cur === 'beat'; rate = lerp(rate, macro ? rateOf() : 1, 1 - Math.exp(-dt * 5)); const lift = macro && S?.inLift ? 1 / (1 + 3.5 * (1 - rate)) : 1; T += dt * rate * lift;
  const want = secs() - T, d = ((want - shift + 21600) % 43200 + 43200) % 43200 - 21600; shift += macro ? 0 : d * (1 - Math.exp(-dt * 3)); if (shift > 43200) shift -= 43200;
  S = W.update(T, shift); if (S.beat !== lastBeat) { lastBeat = S.beat; if (soundOn && !document.hidden) snd.tick(snd.live, snd.c.currentTime + 0.01, 0.9, S.beat & 1, Math.max(0.25, rate ** 0.3)); }
  glowGears(cur === 'train' && !still ? ms / 1000 : null);
  for (const g of goal) { g.m.color.lerp(g.c, 1 - Math.exp(-dt * 6)); g.m.roughness = lerp(g.m.roughness, g.r, 1 - Math.exp(-dt * 6)); }
  // the next section's colour arrives as a hard edge that travels with the page
  stage.view(v); let k = box.length - 1; while (k > 0 && box[k].top > scrollY + 1) k--; const nx = box[k + 1]; F.top.value.copy(box[k].bg); F.bot.value.copy(nx ? nx.bg : box[k].bg); F.split.value = nx ? 1 - (nx.top - scrollY) / h : -1; F.fade.value = 1; F.glowA.value = pose.glow; $('bar').classList.toggle('dark', box[k].dark);
  label(cur, pose, ms); stage.render(ms / 1000);
}
let S = null;
function label(id, pose, ms) {
  const open = id === 'apart' ? clamp((pose.layers.glassBack - 50) / 14) : id === 'train' ? clamp((pose.layers.bridges - 158) / 7) : 0, bx = box.find(b => b.id === id), inside = scroll >= bx.top - 1 && scroll <= bx.end + 1 ? 1 : 0; let n = 0;
  const list = tags.filter(t => t.s === id);
  for (const t of tags) if (t.s !== id || !open || !inside) t.e.style.opacity = 0;
  if (!open || !inside) return; $('tags').className = id === 'apart' ? 'dark' : '';
  const put = list.map(t => { const a = t.a; if (id === 'apart') v3.set(a[2], a[3], a[4]).applyMatrix4(W.layers[a[0]].matrixWorld); else { const p = W.POS[a[0]]; v3.set(p[0] + a[3], p[1] + a[4], 2.5).applyMatrix4(W.mv.matrixWorld); } v3.project(stage.cam); return { t, x: (v3.x * 0.5 + 0.5) * stage.w, y: (0.5 - v3.y * 0.5) * stage.h }; });
  if (id === 'apart' && !narrow) {
    const up = [], dn = []; put.sort((a, b) => a.x - b.x).forEach(p => (p.t.a[3] > 0 ? up : dn).push(p));
    for (const [g, s] of [[up, -1], [dn, 1]]) { const line = s < 0 ? Math.min(...g.map(p => p.y)) - 34 : Math.max(...g.map(p => p.y)) + 34; const at = [1e9, 1e9, 1e9]; g.reverse().forEach(p => { p.w ||= p.t.x.offsetWidth; const x = Math.min(p.x, stage.w - 10 - p.w); let r = 0; while (r < 2 && x + p.w > at[r] - 14) r++; at[r] = x; p.ly = line + s * r * 24; p.s = s; }); }
    for (const p of put) { const y0 = Math.min(p.y, p.ly), hh = Math.abs(p.ly - p.y); p.t.e.style.cssText = `opacity:${open};transform:translate(${p.x}px,${y0}px)`; p.t.l.style.cssText = `width:1px;height:${hh}px`; p.t.x.style.cssText = `left:${Math.min(-1, stage.w - 10 - p.x - p.w)}px;top:${p.s < 0 ? -20 : hh + 3}px`; }
  } else if (id === 'apart') {
    put.sort((a, b) => a.y - b.y); const e = { '-1': -1e9, 1: -1e9 };
    put.forEach((p, i) => { const s = i % 2 ? 1 : -1, y = Math.max(p.y, e[s] + 20); e[s] = y; const cx = stage.w / 2, edge = s > 0 ? stage.w - 12 : 12, w = p.t.x.offsetWidth, from = edge - s * (w + 6), len = Math.max(0, Math.abs(p.x - from)); p.t.e.style.cssText = `opacity:${open};transform:translate(0,${y}px)`; p.t.l.style.cssText = `height:1px;width:${len}px;left:${Math.min(p.x, from)}px`; p.t.x.style.cssText = `top:-9px;left:${s > 0 ? edge - w : 12}px`; });
  } else {
    if (narrow || stage.w < 1000) { // small windows: a tidy list under the picture; the glow says which wheel is which
      const floor = narrow ? $('train').querySelector('.pin>div').getBoundingClientRect().top : stage.h * 0.74 + 142, x0 = narrow ? Math.max(16, stage.w * 0.04) : stage.w * 0.47, col = narrow ? 0.48 : 0.25; list.forEach((t, i) => { const hot = clamp(W.hot[t.a[0]][0].emissiveIntensity / 0.85); t.e.style.cssText = `opacity:${open * (0.62 + 0.38 * hot)};transform:translate(${x0 + (i % 2) * stage.w * col}px,${floor - 142 + Math.floor(i / 2) * 42}px)`; t.l.style.display = 'none'; t.x.style.cssText = ''; }); return; }
    const at = 26; put.sort((a, b) => a.y - b.y); let e = 0;
    put.forEach((p, i) => { const right = p.t.a[0] === 'barrel' || p.t.a[0] === 'third' || p.t.a[0] === 'fourth', w = p.t.x.offsetWidth, s = right ? 1 : -1, r = Math.min(stage.w * 0.185, stage.h * 0.37), c = stage.w * (0.5 + pose.v.sx); let lx = c + s * (r + at); lx = s > 0 ? Math.min(lx, stage.w - w - 22) : Math.max(lx, w + 10);
      const len = Math.max(0, (lx - p.x) * s), hot = clamp(W.hot[p.t.a[0]][0].emissiveIntensity / 0.85); p.t.e.style.cssText = `opacity:${open * (0.72 + 0.28 * hot)};transform:translate(${p.x}px,${p.y}px)`; p.t.l.style.cssText = `height:1px;width:${len}px;left:${s > 0 ? 0 : -len}px`; p.t.x.style.cssText = `top:-9px;left:${s > 0 ? len + 6 : -len - 6 - w}px`; });
  }
}
let prev = 0;
function loop(ms) {
  requestAnimationFrame(loop); if (document.hidden) return; draw(ms);
  // drop resolution before dropping frames
  if (prev) { spent += Math.min(200, ms - prev); if (++frames === 45) { const a = spent / 45; if (a > 26 && quality > 0.45) { quality *= 0.8; size(); if (quality < 0.6) stage.key.shadow.mapSize.set(1024, 1024); } frames = spent = 0; } } prev = ms;
}
wait(1); $('wait').style.opacity = 0;
if (!window.__hold) requestAnimationFrame(loop);
