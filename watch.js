// Builds the whole watch. No model files: every part is cut from the numbers in kinematics.js.
import * as THREE from 'three';
import { toCreasedNormals, mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TAU, RAD, MESH, POS, ESC, PSI, C_PB, R_PIN, PHI_M, D_EP, CLUB, stonePoly, gearOutline, meshPhase, solve, rot } from './kinematics.js';

// ---------- 2D shapes from distance fields ----------
// Bridges and the main plate are blended from discs and bars, then traced into outlines.
const disc = (x, y, r) => (px, py) => Math.hypot(px - x, py - y) - r;
const bar = (ax, ay, bx, by, r, r2 = r) => (px, py) => {
  const dx = bx - ax, dy = by - ay, t = Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy) - (r + (r2 - r) * t);
};
const arc = (R, a0, a1, r) => (px, py) => {
  let a = Math.atan2(py, px) / RAD, m = (a0 + a1) / 2; while (a < m - 180) a += 360; while (a > m + 180) a -= 360;
  a = Math.min(a1, Math.max(a0, a)) * RAD; return Math.hypot(px - R * Math.cos(a), py - R * Math.sin(a)) - r;
};
const blend = (k, ...f) => (x, y) => { let d = f[0](x, y); for (let i = 1; i < f.length; i++) { const e = f[i](x, y), h = Math.max(k - Math.abs(d - e), 0) / k; d = Math.min(d, e) - h * h * k / 4; } return d; };
const cut = (k, a, ...f) => (x, y) => { let d = a(x, y); for (const g of f) { const e = -g(x, y), h = Math.max(k - Math.abs(d - e), 0) / k; d = Math.max(d, e) + h * h * k / 4; } return d; };

function trace(f, R, step) {
  const n = Math.ceil(2 * R / step) + 1, v = new Float32Array(n * n), X = i => -R + i * step;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) v[j * n + i] = f(X(i), X(j)) || 1e-9;
  const next = new Map(), pt = new Map();
  const edge = (i, j, h) => { // h: horizontal edge i→i+1, else vertical j→j+1
    const key = (j * n + i) * 2 + (h ? 0 : 1);
    if (!pt.has(key)) { const a = v[j * n + i], b = h ? v[j * n + i + 1] : v[(j + 1) * n + i], t = a / (a - b); pt.set(key, h ? [X(i) + t * step, X(j)] : [X(i), X(j) + t * step]); }
    return key;
  };
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const c = (v[j * n + i] < 0 ? 1 : 0) | (v[j * n + i + 1] < 0 ? 2 : 0) | (v[(j + 1) * n + i + 1] < 0 ? 4 : 0) | (v[(j + 1) * n + i] < 0 ? 8 : 0);
    if (!c || c === 15) continue;
    const b = () => edge(i, j, 1), r = () => edge(i + 1, j, 0), t = () => edge(i, j + 1, 1), l = () => edge(i, j, 0), s = (p, q) => next.set(p, q);
    // inside kept on the left, so outlines run counter-clockwise and holes clockwise
    ({ 1: () => s(b(), l()), 2: () => s(r(), b()), 3: () => s(r(), l()), 4: () => s(t(), r()), 5: () => { s(b(), l()); s(t(), r()); }, 6: () => s(t(), b()), 7: () => s(t(), l()),
       8: () => s(l(), t()), 9: () => s(b(), t()), 10: () => { s(r(), b()); s(l(), t()); }, 11: () => s(r(), t()), 12: () => s(l(), r()), 13: () => s(b(), r()), 14: () => s(l(), b()) })[c]();
  }
  const loops = [];
  while (next.size) {
    const s0 = next.keys().next().value, L = []; let k = s0;
    while (next.has(k)) { L.push(pt.get(k)); const q = next.get(k); next.delete(k); k = q; }
    const O = []; for (const p of L) { const q = O.at(-1); if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > step * 0.55) O.push(p); }
    if (O.length > 8) loops.push(O.map(p => new THREE.Vector2(...p)));
  }
  const solid = loops.filter(l => THREE.ShapeUtils.area(l) > 0).map(l => new THREE.Shape(l));
  for (const h of loops.filter(l => THREE.ShapeUtils.area(l) < 0)) {
    const s = solid.find(s => THREE.ShapeUtils.isClockWise(s.getPoints()) === false && insidePoly(h[0], s.getPoints())); if (s) s.holes.push(new THREE.Path(h));
  }
  return solid;
}
const insidePoly = (p, q) => { let r = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i].y > p.y) !== (q[j].y > p.y) && p.x < (q[j].x - q[i].x) * (p.y - q[i].y) / (q[j].y - q[i].y) + q[i].x) r = !r; return r; };

// ---------- surface finishes, as normal maps ----------
function normalMap(size, fn, mm) {
  const d = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const [a, b] = fn((x + 0.5) / size, (y + 0.5) / size), i = (y * size + x) * 4;
    d[i] = 127.5 + 127.5 * a; d[i + 1] = 127.5 + 127.5 * b; d[i + 2] = 127.5 + 127.5 * Math.sqrt(Math.max(0, 1 - a * a - b * b)); d[i + 3] = 255;
  }
  const t = new THREE.DataTexture(d, size, size); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / mm, 1 / mm);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}
const hash = (a, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
const stripes = () => normalMap(512, (x, y) => { const s = (x * 2) % 1; return [(s - 0.5) * 0.44 + (hash(Math.floor((x * 0.35 + y) * 512) % 512) - 0.5) * 0.05, (hash(Math.floor((x * 0.35 + y) * 512) % 512, 3) - 0.5) * 0.12]; }, 5.2);
const pearls = () => { const k = 8; return normalMap(1024, (x, y) => {
  let best = -1, r = [0, 0]; const gx = x * k, gy = y * k;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const cx = Math.floor(gx) + i, cy = Math.floor(gy) + j, dx = gx - cx - 0.5, dy = gy - cy - 0.5, q = Math.hypot(dx, dy), o = ((cy % k + k) % k) * 100 + (cx % k + k) % k; if (q < 0.78 && o > best) { best = o; const w = Math.sin(q * 46); r = [dx * 0.13 + dx / (q + 0.01) * w * 0.06, dy * 0.13 + dy / (q + 0.01) * w * 0.06]; } }
  return r; }, 9.6); };

const tilt = (t, a) => { t.rotation = a; return t; };

export async function buildWatch() {
  // ---------- materials ----------
  const metal = (color, roughness, o = {}) => new THREE.MeshStandardMaterial({ color, metalness: 1, roughness, ...o });
  const M = {
    bridge: metal('#c4c0ba', 0.27, { normalMap: tilt(stripes(), 0.6), normalScale: new THREE.Vector2(1, 1) }),
    plate: metal('#a5a19b', 0.3, { normalMap: pearls(), normalScale: new THREE.Vector2(1, 1) }),
    bevel: metal('#eeebe6', 0.1), steel: metal('#d9d6d1', 0.16), satin: metal('#bdb9b3', 0.36),
    brass: metal('#ebd3a6', 0.2), gilt: metal('#f0d9ab', 0.12), rose: metal('#ecbda6', 0.14),
    blue: metal('#4169c9', 0.16), spring: metal('#5f82d6', 0.22), dark: metal('#3a3733', 0.4),
    ruby: new THREE.MeshPhysicalMaterial({ color: '#8f0422', roughness: 0.05, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02, emissive: '#5c0014', emissiveIntensity: 0.14 }),
    glass: new THREE.MeshPhysicalMaterial({ color: '#000000', roughness: 0.02, metalness: 0, transparent: true, opacity: 0.07, depthWrite: false, envMapIntensity: 1.5, specularIntensity: 1, ior: 1.77 }),
    caseM: metal('#dcd9d4', 0.12), hands: metal('#5a83e4', 0.2),
    dial: new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.32, metalness: 0, clearcoat: 0.45, clearcoatRoughness: 0.05, envMapIntensity: 0.85 }),
    engrave: new THREE.MeshStandardMaterial({ color: '#c9973f', metalness: 1, roughness: 0.3, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
  };

  // ---------- helpers ----------
  let count = 0;
  const layers = {}, root = new THREE.Group(), mv = new THREE.Group(); mv.rotation.y = Math.PI; root.add(mv);
  const layer = n => layers[n] ||= mv.add(new THREE.Group()).children.at(-1);
  const soft = (g, a = 0.55) => toCreasedNormals(g, a);
  const add = (parent, geo, mat, x = 0, y = 0, z = 0, part = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = mat !== M.glass && mat !== M.engrave; parent.add(m); if (part) count++; return m; };
  const sh = pts => new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1])));
  const ext = (shape, z0, h, b = 0.06, cs = 40) => soft(new THREE.ExtrudeGeometry(shape, { depth: h - 2 * b, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 1, curveSegments: cs }).translate(0, 0, z0 + b));
  const lathe = (p, seg = 64, a = 0.5) => soft(new THREE.LatheGeometry(p.map(q => new THREE.Vector2(Math.max(q[0], 1e-4), q[1])), seg).rotateX(Math.PI / 2), a);
  const cyl = (r, z0, h, seg = 32, c = Math.min(0.05, h / 4)) => lathe([[0, z0], [r - c, z0], [r, z0 + c], [r, z0 + h - c], [r - c, z0 + h], [0, z0 + h]], seg);
  const ringHole = (s, r) => { const p = new THREE.Path(); p.absarc(0, 0, r, 0, TAU, true); s.holes.push(p); return s; };
  const spokes = (s, n, r0, r1, w) => { // crossed-out wheel
    for (let i = 0; i < n; i++) {
      const a0 = i * TAU / n, a1 = a0 + TAU / n, p = new THREE.Path(), oi = Math.asin(w / r0), oo = Math.asin(w / r1);
      p.absarc(0, 0, r1, a0 + oo, a1 - oo, false); p.absarc(0, 0, r0, a1 - oi, a0 + oi, true); p.closePath(); s.holes.push(p);
    } return s; };
  const arbor = (g, prof, mat = M.steel) => add(g, lathe(prof), mat, 0, 0, 0, false);
  const pivot = (g, z0, z1, r = 0.26) => arbor(g, [[0, z0 - 0.55], [0.1, z0 - 0.5], [0.1, z0 - 0.02], [r, z0], [r, z1], [0.1, z1 + 0.02], [0.1, z1 + 0.5], [0, z1 + 0.55]]);
  const jewel = (g, x, y, z, up = 1, r = 0.78) => { // ruby bearing in a gold setting
    const s = up, k = p => s > 0 ? p : p.map(([a, b]) => [a, -b]).reverse();
    add(g, lathe(k([[r * 0.8, -0.35], [r + 0.2, -0.35], [r + 0.2, 0.05], [r + 0.12, 0.1], [r, 0.05], [r * 0.95, -0.02], [r * 0.8, -0.02]]), 40), M.gilt, x, y, z);
    add(g, lathe(k([[0.13, -0.3], [r * 0.97, -0.3], [r * 0.97, 0], [r * 0.8, 0.05], [0.42, 0.02], [0.2, -0.1], [0.13, -0.16]]), 40, 0.9), M.ruby, x, y, z); jewels++;
  }; let jewels = 0;
  const screwGeo = (() => { const s = new THREE.Shape(); const w = 0.13, R = 0.72, a = Math.asin(w / R);
    s.absarc(0, 0, R, a, Math.PI - a, false); s.lineTo(-R * Math.cos(a), w); const t = new THREE.Shape(); t.absarc(0, 0, R, Math.PI + a, TAU - a, false);
    return mergeGeometries([ext(s, 0.12, 0.3, 0.06, 16), ext(t, 0.12, 0.3, 0.06, 16), cyl(0.7, 0, 0.16, 24)].map(g => { g.clearGroups?.(); return g; })); })();
  const screw = (g, x, y, z, a = 0, s = 1, mat = M.blue) => { const m = add(g, screwGeo, mat, x, y, z); m.rotation.z = a; m.scale.setScalar(s); return m; };
  const plateOf = (g, sdf, z0, h, mat, b = 0.16, R = 18, step = 0.17) => { for (const s of trace(sdf, R, step)) add(g, ext(s, z0, h, b), [mat, M.bevel]); };

  // ---------- gear train ----------
  const train = layer('train'), hot = {}, S0 = solve(0), G = {};
  const own = (m, k) => { const c = m.clone(); c.emissive = new THREE.Color('#ff9a3c'); c.emissiveIntensity = 0; (hot[k] ||= []).push(c); return c; };
  const wheelMesh = (key, group, z, h, spokesN, mat) => {
    const { n, m } = MESH[key], r = n * m / 2, s = spokes(sh(gearOutline(n, m)), spokesN, r * 0.22, r * 0.8, r * 0.045 + 0.05); ringHole(s, 0.2);
    add(group, ext(s, z, h, 0.035, 18), [mat, mat]);
  };
  const pinionMesh = (key, group, z, h) => add(group, ext(sh(gearOutline(MESH[key].p, MESH[key].m, true)), z, h, 0.04), M.steel);
  const spin = (key, parent = train) => { const g = new THREE.Group(); g.position.set(...POS[key], 0); parent.add(g); G[key] = g; return g; };

  { // barrel: toothed drum with an open lid, so the mainspring shows
    const g = spin('barrel'), { n, m } = MESH.barrel, mat = own(M.brass, 'barrel');
    add(g, ext(ringHole(sh(gearOutline(n, m)), 6.3), 1.0, 0.6, 0.05), [mat, mat]);
    add(g, lathe([[6.3, 1.0], [6.9, 1.0], [6.9, 3.5], [6.8, 3.6], [6.4, 3.6], [6.3, 3.5], [6.3, 1.0]], 128), mat, 0, 0, 0, false);
    const lid = spokes(sh(Array.from({ length: 128 }, (_, i) => [6.35 * Math.cos(i * TAU / 128), 6.35 * Math.sin(i * TAU / 128)])), 6, 1.7, 5.5, 0.38);
    add(g, ext(lid, 3.12, 0.3, 0.06, 24), [mat, M.gilt]); add(g, cyl(6.32, 0.98, 0.2, 96), mat, 0, 0, 0, false);
    const pts = []; for (let i = 0; i <= 900; i++) { const s = i / 900, a = s * TAU * 11, r = 1.3 + 4.7 * s; pts.push([r, a]); }
    add(g, ribbon(pts.map(([r, a]) => [r * Math.cos(a), r * Math.sin(a)]), 0.17, 1.3, 1.7), M.satin);
    pivot(g, 0.5, 3.8, 1.2);
  }
  function ribbon(c, t, z, h) { // a flat strip on edge that follows a curve
    const n = c.length, pos = [], nor = [], idx = [];
    for (let i = 0; i < n; i++) {
      const a = c[Math.max(i - 1, 0)], b = c[Math.min(i + 1, n - 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (b[1] - a[1]) / l, ny = -(b[0] - a[0]) / l, [x, y] = c[i], o = t / 2;
      const V = (s, zz, N) => { pos.push(x + nx * o * s, y + ny * o * s, zz); nor.push(...N); };
      V(1, z, [nx, ny, 0]); V(1, z + h, [nx, ny, 0]); V(1, z + h, [0, 0, 1]); V(-1, z + h, [0, 0, 1]); V(-1, z + h, [-nx, -ny, 0]); V(-1, z, [-nx, -ny, 0]); V(-1, z, [0, 0, -1]); V(1, z, [0, 0, -1]);
      if (i) for (let k = 0; k < 8; k += 2) { const p = (i - 1) * 8 + k, q = i * 8 + k; idx.push(p, q, p + 1, p + 1, q, q + 1); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.setIndex(idx); return g;
  }
  { const g = spin('centre'); wheelMesh('centre', g, 0.28, 0.32, 5, own(M.brass, 'centre')); pinionMesh('barrel', g, 0.75, 1.1); pivot(g, 0.1, 4.0, 0.5); }
  { const g = spin('third'); wheelMesh('third', g, 2.2, 0.3, 5, own(M.brass, 'third')); pinionMesh('centre', g, 0.14, 0.7); pivot(g, 0.05, 4.0); }
  { const g = spin('fourth'); wheelMesh('fourth', g, 1.0, 0.26, 5, own(M.brass, 'fourth')); pinionMesh('third', g, 1.95, 0.9); pivot(g, 0.05, 4.0); arbor(g, [[0, -4.9], [0.17, -4.9], [0.17, 0], [0, 0]]); }

  // ---------- escapement ----------
  const esc = layer('escape');
  { const g = spin('escape', esc), pts = [];
    for (let i = 14; i >= 0; i--) for (const [a, r] of [...CLUB]) { const t = (a + 24 * i) * RAD; pts.push([r * ESC.R * Math.sin(t), r * ESC.R * Math.cos(t)]); }
    const s = spokes(sh(pts.reverse()), 4, 0.62, 1.68, 0.16), mat = own(M.steel, 'escape'); ringHole(s, 0.2);
    add(g, ext(s, 2.2, 0.32, 0.03, 24), [mat, mat]); pinionMesh('fourth', g, 0.75, 0.8); pivot(g, 0.05, 4.0, 0.22); }
  const fork = new THREE.Group(); fork.position.set(...POS.pallet, 0); esc.add(fork);
  { const [A, X] = [stonePoly(-1), stonePoly(1)], mid = q => [(q[2][0] + q[3][0]) / 2 * 0.62 + (q[0][0] + q[1][0]) / 2 * 0.38, (q[2][1] + q[3][1]) / 2 * 0.62 + (q[0][1] + q[1][1]) / 2 * 0.38], a = mid(A), b = mid(X);
    const slot = q => (x, y) => { let d = -9; for (let i = 0; i < 4; i++) { const p = q[i], r = q[(i + 1) % 4], l = Math.hypot(r[0] - p[0], r[1] - p[1]); d = Math.max(d, ((r[1] - p[1]) * (x - p[0]) - (r[0] - p[0]) * (y - p[1])) / l * W); } return d - 0.012; };
    const W = Math.sign(THREE.ShapeUtils.area(A.map(p => new THREE.Vector2(...p))));
    const bal = s => rot([[0, C_PB]], s * PHI_M)[0], bl = bal(1), br = bal(-1);
    const body = blend(0.35, disc(0, 0, 0.62), bar(0, 0, a[0], a[1], 0.4, 0.36), bar(0, 0, b[0], b[1], 0.4, 0.36), bar(0, 0, 0, 4.5, 0.3, 0.24), bar(0, 4.55, 0.62, 5.25, 0.2, 0.2), bar(0, 4.55, -0.62, 5.25, 0.2, 0.2), bar(-0.4, 4.95, 0.4, 4.95, 0.25));
    const horn = (x, y) => { const c = x > 0 ? bl : br; return Math.hypot(x - c[0], y - c[1]) - (R_PIN + 0.2); };
    const notch = (x, y) => Math.max(Math.abs(x) - 0.19, 4.94 - y);
    for (const s of trace(cut(0.001, body, horn, notch, slot(A), slot(X), disc(0, 0, 0.18)), 6, 0.045)) add(fork, ext(s, 2.14, 0.4, 0.05), [M.satin, M.bevel]);
    for (const q of [A, X]) { add(fork, ext(sh(W > 0 ? q : [...q].reverse()), 2.08, 0.52, 0.02), M.ruby); jewels++; }
    pivot(fork, 0.05, 2.95, 0.2);
  }
  const pc = layer('palletBridge'), wp = (x, y) => { const [q] = rot([[x, y]], PSI); return [q[0] + POS.pallet[0], q[1] + POS.pallet[1]]; };
  { const a = wp(3.7, -0.4), b = [0, 0]; const s = blend(1, disc(...POS.pallet, 1.0), bar(...POS.pallet, ...a, 0.55, 0.8), disc(...a, 1.15));
    plateOf(pc, cut(0.001, s, disc(...POS.pallet, 0.6)), 2.95, 0.5, M.satin, 0.08, 18, 0.12); add(pc, cyl(0.8, 0, 2.95), M.satin, ...a, 0); screw(pc, ...a, 3.4, 0.6, 0.85); jewel(pc, ...POS.pallet, 3.4, 1, 0.45); }

  // ---------- balance ----------
  const bl = layer('balance'), bal = spin('balance', bl), [BX, BY] = POS.balance;
  { const rim = sh(Array.from({ length: 160 }, (_, i) => [5.05 * Math.cos(i * TAU / 160), 5.05 * Math.sin(i * TAU / 160)])); spokes(rim, 3, 0.8, 4.42, 0.24);
    add(bal, ext(rim, 3.55, 0.75, 0.08, 60), [M.rose, M.rose]);
    const head = new THREE.CylinderGeometry(0.27, 0.27, 0.42, 18).rotateZ(Math.PI / 2);
    for (let i = 0; i < 18; i++) { if (i % 6 === 0) continue; const a = i * TAU / 18, m = add(bal, head, M.gilt, 5.2 * Math.cos(a), 5.2 * Math.sin(a), 3.93); m.rotation.z = a; }
    add(bal, ringLathe(0.3, 1.45, 2.85, 0.28), M.steel); pivot(bal, 1.0, 5.7, 0.3);
    const pin = add(bal, cyl(0.165, 2.1, 0.9, 20, 0.02), M.ruby); const d = rot([[0, -R_PIN]], PSI)[0]; pin.position.set(d[0], d[1], 0); jewels++; }
  function ringLathe(a, b, z, h) { return lathe([[a, z], [b - 0.05, z], [b, z + 0.05], [b, z + h - 0.05], [b - 0.05, z + h], [a, z + h]], 64); }
  // hairspring: rebuilt each frame, because it breathes
  const HS = { n: 520, turns: 11, r0: 0.62, r1: 3.45, mesh: null };
  const hsCurve = th => { const c = []; for (let i = 0; i <= HS.n; i++) { const s = i / HS.n, a = 0.7 + HS.turns * TAU * s + th * (1 - s), r = HS.r0 + (HS.r1 - HS.r0) * s; c.push([r * Math.cos(a), r * Math.sin(a)]); } return c; };
  HS.mesh = add(bl, ribbon(hsCurve(0), 0.055, 4.75, 0.42), M.spring, BX, BY, 0); HS.mesh.frustumCulled = false;
  const breathe = th => { const c = hsCurve(th), p = HS.mesh.geometry.attributes.position, nn = HS.mesh.geometry.attributes.normal, o = 0.0275;
    for (let i = 0; i <= HS.n; i++) { const a = c[Math.max(i - 1, 0)], b = c[Math.min(i + 1, HS.n)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (b[1] - a[1]) / l, ny = -(b[0] - a[0]) / l, [x, y] = c[i];
      for (let k = 0; k < 8; k++) { const s = k < 3 || k === 7 ? 1 : -1; p.setXY(i * 8 + k, x + nx * o * s, y + ny * o * s); if (k < 2) nn.setXY(i * 8 + k, nx, ny); else if (k === 4 || k === 5) nn.setXY(i * 8 + k, -nx, -ny); } }
    p.needsUpdate = nn.needsUpdate = true; };

  // ---------- bridges, cock, main plate ----------
  const br = layer('bridges'), [bx, by] = POS.barrel, [tx, ty] = POS.third, [fx, fy] = POS.fourth, [ex, ey] = POS.escape, KW = [0, 13.73];
  const polar = (r, a) => [r * Math.cos(a * RAD), r * Math.sin(a * RAD)], rimFeet = [polar(15.2, 22), polar(15.2, 128), polar(15.4, -28), polar(15.6, -114)];
  const barrelBr = cut(0.8, blend(2.4, arc(15.2, 18, 130, 1.55), disc(bx, by, 2.9), bar(bx, by, 0, 0, 1.15, 1.0), disc(0, 0, 1.75), bar(bx, by, ...rimFeet[0], 1.1), bar(bx, by, ...KW, 1.5), disc(...KW, 2.5), bar(bx, by, ...polar(15, 68), 1.0)), disc(0, 0, 0.9));
  plateOf(br, cut(0.001, barrelBr, disc(bx, by, 1.3)), 4.1, 1.15, M.bridge);
  const trainBr = blend(2.2, disc(tx, ty, 1.55), disc(fx, fy, 1.55), disc(ex, ey, 1.5), bar(tx, ty, fx, fy, 0.95), bar(fx, fy, ex, ey, 0.95), bar(tx, ty, ...rimFeet[2], 1.0, 1.2), disc(...rimFeet[2], 1.6), bar(ex, ey, ...rimFeet[3], 1.0, 1.2), disc(...rimFeet[3], 1.6), bar(fx, fy, ...polar(15.4, -72), 0.9, 1.2), disc(...polar(15.4, -72), 1.5));
  plateOf(br, cut(0.4, trainBr, disc(tx, ty, 0.95), disc(fx, fy, 0.95), disc(ex, ey, 0.85)), 4.1, 1.15, M.bridge);
  for (const [x, y] of [...rimFeet, polar(15.4, -72), polar(15.2, 75)]) add(br, cyl(1.15, 0, 4.1), M.satin, x, y, 0);
  jewel(br, 0, 0, 5.22, 1, 0.72); jewel(br, tx, ty, 5.22); jewel(br, fx, fy, 5.22); jewel(br, ex, ey, 5.22, 1, 0.68);

  const ck = layer('cock'), foot = polar(15, 147);
  plateOf(ck, cut(0.001, cut(1.2, blend(2.6, disc(BX, BY, 2.0), bar(BX, BY, ...foot, 1.0, 1.7), arc(15, 139, 156, 1.6)), disc(-12.1, 3.1, 0.75)), disc(BX, BY, 1.0)), 5.9, 1.1, M.bridge);
  add(ck, ext(trace(arc(15, 140, 155, 1.4), 18, 0.2)[0], 0, 5.9, 0.1), [M.satin, M.bevel]);
  jewel(ck, BX, BY, 6.98, 1, 0.8); { const m = add(ck, lathe([[1.15, 6.95], [1.6, 6.95], [1.6, 7.2], [1.5, 7.28], [1.15, 7.28], [1.15, 6.95]], 48), M.steel, BX, BY, 0); }
  add(ck, new THREE.BoxGeometry(2.1, 0.32, 0.2), M.steel, BX + 2.1, BY + 1.0, 7.12).rotation.z = 0.45; // regulator index
  add(ck, new THREE.BoxGeometry(0.45, 0.45, 1.5), M.steel, BX + 3.45 * Math.cos(0.7), BY + 3.45 * Math.sin(0.7), 5.4).rotation.z = 0.7; // hairspring stud

  // winding works, on top of the bridge
  const rt = layer('winding'), ratchet = new THREE.Group(), crownW = new THREE.Group(); ratchet.position.set(bx, by, 0); crownW.position.set(...KW, 0); rt.add(ratchet, crownW);
  add(ratchet, ext(ringHole(sh(gearOutline(48, 0.2)), 0.7), 5.35, 0.5, 0.09), [M.satin, M.bevel]); screw(ratchet, 0, 0, 5.8, 0.4, 1.7);
  add(crownW, ext(ringHole(sh(gearOutline(28, 0.2)), 0.7), 5.35, 0.5, 0.09), [M.satin, M.bevel]); screw(crownW, 0, 0, 5.8, 1.1, 1.3);
  crownW.rotation.z = meshPhase(POS.barrel, 48, 0, KW, 28);
  add(rt, ext(trace(blend(0.6, bar(10.2, 10.2, 9.0, 8.6, 0.55, 0.22), disc(10.2, 10.2, 0.8)), 14, 0.1)[0], 5.35, 0.4, 0.06), [M.satin, M.bevel]); screw(rt, 10.2, 10.2, 5.7, 0.2, 0.9); // click
  for (const [i, [x, y]] of [rimFeet[0], rimFeet[1], rimFeet[2], rimFeet[3], polar(15.4, -72)].entries()) screw(rt, x, y, 5.22, i * 1.3 + 0.3, 1.15);
  screw(rt, ...polar(15.1, 143.5), 6.97, 0.9, 1.05); screw(rt, ...polar(15.1, 151.5), 6.97, 2.1, 1.05);
  { // gold-filled engraving on the barrel bridge
    await document.fonts?.load('600 40px Archivo').catch(() => {});
    const c = document.createElement('canvas'); c.width = c.height = 2048; const q = c.getContext('2d'); q.translate(1024, 1024); q.fillStyle = '#fff'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.font = '600 50px Archivo, sans-serif';
    const k = 2048 / 36, curve = (txt, r, mid, sp) => { let a = mid + (txt.length - 1) * sp / 2; for (const ch of txt) { q.save(); q.rotate(-(a - 90) * RAD); q.translate(0, -r * k); q.fillText(ch, 0, 0); q.restore(); a -= sp; } };
    curve('CALIBRE 56', 15.8, 63.5, 2.75); curve('16 JEWELS', 15.3, 114.5, 2.4);
    const t = new THREE.CanvasTexture(c); t.anisotropy = 8; M.engrave.alphaMap = t; add(br, new THREE.PlaneGeometry(36, 36), M.engrave, 0, 0, 5.262, false);
  }
  const pl = layer('plate');
  const plateS = cut(0.8, disc(0, 0, 17.4), cut(1.2, disc(BX, BY, 5.75), bar(BX, BY, ...polar(18, 215), 1.0), disc(BX, BY, 1.7), bar(BX, BY, 0, 4, 0.9)), cut(1.2, disc(bx, by, 5.6), bar(bx, by, 0, 0, 1.3), bar(bx, by, ...polar(18, 100), 1.0), bar(bx, by, ...polar(18, 20), 1.0), disc(bx, by, 2.1)), cut(1, disc(-3.2, -11.6, 3.4), disc(fx, fy, 1.9), bar(ex, ey, -4, -16, 0.9), disc(ex, ey, 1.4), bar(ex, ey, fx, fy, 0.9)));
  plateOf(pl, cut(0.001, plateS, disc(0, 0, 0.8), disc(fx, fy, 0.85)), -1.6, 1.6, M.plate, 0.12);
  for (const [x, y] of [[bx, by], [BX, BY], [ex, ey], [tx, ty]]) jewel(pl, x, y, -1.58, -1, 0.7);
  jewel(pl, ...POS.pallet, -0.02, 1, 0.42); jewel(pl, 0, 0, -0.02, 1, 0.66); jewel(pl, fx, fy, -0.02, 1, 0.62);
  add(pl, cyl(0.55, 0, 5.2).rotateX(-Math.PI / 2), M.steel, 0, 17.2, 0.9); // winding stem
  add(pl, ext(sh(gearOutline(14, 0.2)), 0, 1.4, 0.06).rotateX(-Math.PI / 2), M.steel, 0, 15.6, 2.8);

  // ---------- dial side: its own frame, +z towards the reader ----------
  const face = n => { const g = layer(n), f = new THREE.Group(); f.rotation.y = Math.PI; g.add(f); return f; };
  const mo = face('motion'), cannon = new THREE.Group(), minuteW = new THREE.Group(), hourW = new THREE.Group(); minuteW.position.set(0, 4.8, 0); mo.add(cannon, minuteW, hourW);
  add(cannon, ext(sh(gearOutline(12, 0.2, true)), 1.8, 0.8, 0.04), M.steel); add(cannon, cyl(0.55, 1.6, 3.9), M.steel, 0, 0, 0, false);
  { const s = spokes(sh(gearOutline(36, 0.2)), 4, 1.15, 2.8, 0.25); add(minuteW, ext(s, 1.95, 0.3, 0.04), M.brass); add(minuteW, ext(sh(gearOutline(10, 0.192, true)), 2.3, 1.0, 0.04), M.steel); add(minuteW, cyl(0.3, 1.5, 2.1), M.steel, 0, 0, 0, false);
    const h = spokes(sh(gearOutline(40, 0.192)), 4, 1.3, 3.0, 0.25); add(hourW, ext(h, 2.75, 0.32, 0.04), M.brass); add(hourW, cyl(0.85, 2.7, 2.0), M.brass, 0, 0, 0, false); }
  const mp0 = meshPhase([0, 0], 12, 0, [0, 4.8], 36), hp0 = meshPhase([0, 4.8], 10, mp0, [0, 0], 40);

  const dl = face('dial'), dialG = [];
  const dialS = blend(1.2, (x, y) => Math.abs(Math.hypot(x, y) - 14.75) - 2.6, (x, y) => Math.abs(Math.hypot(x - fx, y - fy) - 4.35) - 1.1);
  for (const s of trace(cut(0.001, dialS, (x, y) => 17.33 - Math.hypot(x, y)), 18, 0.12)) { const g = ext(s, 3.55, 0.5, 0.1); const uv = g.attributes.uv, p = g.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / 36 + 0.5, p.getY(i) / 36 + 0.5); dialG.push(add(dl, g, [M.dial, M.dial])); }
  for (let i = 0; i < 3; i++) { const a = [40, 140, -65][i]; screw(dl, ...polar(13.3, a), 3.9, a, 0.6); add(dl, cyl(0.5, 1.6, 2), M.brass, ...polar(14.6, a), 0); }
  const paintC = document.createElement('canvas'); paintC.width = paintC.height = 2048; const dialT = new THREE.CanvasTexture(paintC); dialT.colorSpace = THREE.SRGBColorSpace; dialT.anisotropy = 8; M.dial.map = dialT;
  const paintDial = (base, ink, accent) => {
    const q = paintC.getContext('2d'), k = 2048 / 36; q.setTransform(1, 0, 0, 1, 0, 0); q.fillStyle = base; q.fillRect(0, 0, 2048, 2048); q.setTransform(k, 0, 0, k, 1024, 1024); q.strokeStyle = q.fillStyle = ink; q.textAlign = 'center'; q.textBaseline = 'middle';
    const tick = (cx, cy, a, r0, r1, w) => { q.lineWidth = w; q.beginPath(); q.moveTo(cx + r0 * Math.sin(a), cy - r0 * Math.cos(a)); q.lineTo(cx + r1 * Math.sin(a), cy - r1 * Math.cos(a)); q.stroke(); };
    for (let i = 0; i < 60; i++) tick(0, 0, i * TAU / 60, i % 5 ? 16.35 : 16.1, 16.95, i % 5 ? 0.09 : 0.26);
    q.lineWidth = 0.07; q.beginPath(); q.arc(0, 0, 16.95, 0, TAU); q.stroke();
    q.font = '500 2.5px Archivo, sans-serif'; q.fontStretch = 'expanded';
    for (let h = 1; h <= 12; h++) { if (h === 6) continue; const a = h * TAU / 12; q.fillText(String(h), 14.25 * Math.sin(a), -14.25 * Math.cos(a) + 0.12); }
    for (let i = 0; i < 60; i++) tick(0, 8.5, i * TAU / 60, i % 5 ? 4.95 : 4.6, 5.25, i % 5 ? 0.06 : 0.12);
    q.font = '500 0.95px Archivo, sans-serif'; for (let i = 1; i <= 4; i++) { const a = i * TAU / 4; q.fillStyle = i === 4 ? accent : ink; q.fillText(String(i * 15), 3.95 * Math.sin(a), 8.5 - 3.95 * Math.cos(a) + 0.05); }
    dialT.needsUpdate = true;
  };
  const hd = face('hands'), hand = (len, w, z, tail, ringR) => { const g = new THREE.Group(); hd.add(g);
    const s = cut(0.05, blend(0.5, bar(0, 0, 0, len * 0.55, w * 0.55, w), bar(0, len * 0.55, 0, len, w, 0.07), disc(0, 0, ringR), bar(0, 0, 0, -tail, w * 0.6)), bar(0, len * 0.4, 0, len * 0.72, w * 0.2, w * 0.42), disc(0, 0, ringR * 0.45));
    for (const q of trace(s, 16, 0.09)) add(g, ext(q, z, 0.24, 0.07), M.hands); return g; };
  const hourH = hand(9.6, 0.62, 4.62, 2.2, 1.25), minH = hand(14.9, 0.5, 5.08, 2.8, 1.1);
  add(minH, cyl(0.62, 5.2, 0.35), M.steel);
  const secH = new THREE.Group(); secH.position.set(fx, fy, 0); hd.add(secH);
  for (const q of trace(blend(0.3, bar(0, -1.5, 0, 4.9, 0.14, 0.05), disc(0, 0, 0.5), disc(0, -1.5, 0.3)), 6, 0.05)) add(secH, ext(q, 4.5, 0.16, 0.04), M.hands); add(secH, cyl(0.22, 4.5, 0.35), M.steel, 0, 0, 0, false);

  // ---------- case ----------
  const cs = layer('case');
  add(cs, lathe([[17.75, -3.4], [17.5, -5.2], [18.05, -6.6], [18.5, -7.2], [19.1, -7.35], [19.6, -7.1], [19.95, -6.5], [20.0, -5.6], [20.0, -5.25], [20.55, -4.9], [21.0, -4.1], [21.25, -2.6], [21.35, 0.4], [21.25, 3.6], [21.0, 5.3], [20.55, 6.3], [20.0, 6.65], [20.0, 7.0], [19.9, 7.9], [19.5, 8.6], [18.9, 8.95], [18.4, 8.8], [18.0, 8.2], [17.75, 7.0], [17.75, -3.4]], 200, 0.35), M.caseM);
  add(cs, cyl(1.5, 0, 3.6).rotateX(-Math.PI / 2), M.caseM, 0, 20.6, 0.9); add(cs, new THREE.TorusGeometry(5.0, 0.62, 28, 120, 300 * RAD).rotateZ(-60 * RAD), M.caseM, 0, 27.4, 0.9);
  for (const s of [-1, 1]) add(cs, new THREE.SphereGeometry(0.85, 24, 16), M.caseM, s * 2.5, 23.05, 0.9);
  const crown = new THREE.Group(); crown.position.set(0, 24.0, 0.9); cs.add(crown);
  { const p = Array.from({ length: 144 }, (_, i) => { const a = i * TAU / 144, r = 2.0 + (i % 4 < 2 ? 0.14 : -0.02); return [r * Math.cos(a), r * Math.sin(a)]; }); add(crown, ext(sh(p), 0, 2.5, 0.22).rotateX(-Math.PI / 2), M.caseM); add(crown, new THREE.SphereGeometry(1.85, 40, 12, 0, TAU, 0, Math.PI / 2).scale(1, 0.25, 1), M.caseM, 0, 2.42, 0, false); }
  const dome = (r, z, h, t) => { const o = [], n = 14; for (let i = 0; i <= n; i++) { const x = r * i / n; o.push([x, z + h * (1 - (x / r) ** 2)]); } for (let i = n; i >= 0; i--) { const x = r * i / n; o.push([x, z - t + h * (1 - (x / r) ** 2)]); } return lathe(o.reverse(), 96, 0.7); };
  for (const [g, z, h] of [[face('glassFront'), 7.0, 1.15], [layer('glassBack'), 8.4, 0.45]]) { add(g, dome(18.1, z, h, 0.5), M.glass).renderOrder = 5; add(g, lathe([[17.95, z - 0.55], [18.3, z - 0.55], [18.3, z + 0.02], [17.95, z + 0.02], [17.95, z - 0.55]], 160), M.bevel); }

  // ---------- motion ----------
  const ph = {}; // starting angles that make every pair of gears mesh
  ph.barrel = 0; ph.centreP = meshPhase(POS.barrel, 84, 0, POS.centre, 12);
  ph.centre = 0; ph.third = meshPhase(POS.centre, 80, 0, POS.third, 10); ph.fourth = meshPhase(POS.third, 75, ph.third, POS.fourth, 10); ph.escape = meshPhase(POS.fourth, 80, ph.fourth, POS.escape, 8);
  G.centre.children[1].rotation.z = ph.centreP; // the pinion is keyed to its wheel at this angle
  const escWheel = G.escape.children[0], escPin = G.escape.children[1];
  function update(T, handShift = 0, wind = 0) {
    const s = solve(T); G.barrel.rotation.z = s.barrel; G.centre.rotation.z = s.centre; G.third.rotation.z = ph.third + s.third; G.fourth.rotation.z = ph.fourth + s.fourth;
    escWheel.rotation.z = PSI - s.alpha * RAD; escPin.rotation.z = ph.escape + s.escape; fork.rotation.z = PSI + s.phi; bal.rotation.z = s.theta; breathe(s.theta);
    const t = s.Te + handShift, m = TAU * t / 3600; cannon.rotation.z = -m; minuteW.rotation.z = mp0 + m / 3; hourW.rotation.z = hp0 - m / 12; minH.rotation.z = -m; hourH.rotation.z = -m / 12; secH.rotation.z = -TAU * t / 60;
    ratchet.rotation.z = -wind; crownW.rotation.z = meshPhase(POS.barrel, 48, 0, KW, 28) + wind * 48 / 28; crown.rotation.y = wind * 3;
    return s;
  }
  return { root, mv, layers, M, hot, update, paintDial, count, jewels, POS };
}
