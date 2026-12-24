// The mechanism of Calibre 56, as plain maths. Units: millimetres, seconds, radians.
// Movement frame: +z points out of the back of the watch, the crown is at +y.
export const TAU = Math.PI * 2, RAD = Math.PI / 180;

// ---------- layout ----------
// Each mesh: wheel teeth, pinion leaves, module (pitch diameter / teeth).
export const MESH = {
  barrel: { n: 84, p: 12, m: 0.18 },   // barrel drives the centre pinion
  centre: { n: 80, p: 10, m: 0.14 },   // centre wheel drives the third pinion
  third:  { n: 75, p: 10, m: 0.13 },   // third wheel drives the fourth pinion
  fourth: { n: 80, p: 8,  m: 0.11 },   // fourth wheel drives the escape pinion
};
const cd = g => (g.n + g.p) * g.m / 2; // centre distance
const C = [0, 0], F = [0, -8.5];
const dCT = cd(MESH.centre), dTF = cd(MESH.third);
const ty = -(F[1] ** 2 + dCT ** 2 - dTF ** 2) / (2 * Math.abs(F[1]));
const T = [Math.sqrt(dCT ** 2 - ty ** 2), ty];
const at = (o, d, deg) => [o[0] + d * Math.cos(deg * RAD), o[1] + d * Math.sin(deg * RAD)];
const B = at(C, cd(MESH.barrel), 60);
const E = at(F, cd(MESH.fourth), 200);
const BAL = [-10, -2.5];
export const ESC = { teeth: 15, R: 2.7 };
export const D_EP = ESC.R / Math.cos(30 * RAD);              // escape wheel to pallet arbor
const dEB = Math.hypot(BAL[0] - E[0], BAL[1] - E[1]);
const u = [(BAL[0] - E[0]) / dEB, (BAL[1] - E[1]) / dEB];
const P = [E[0] + u[0] * D_EP, E[1] + u[1] * D_EP];
export const C_PB = dEB - D_EP;                              // pallet arbor to balance staff
export const PSI = Math.atan2(u[1], u[0]) - Math.PI / 2;     // turns the pallet frame into the movement frame
export const POS = { centre: C, third: T, fourth: F, barrel: B, escape: E, pallet: P, balance: BAL };

// ---------- gear outlines ----------
// Wheels have radial flanks and a pointed-arch addendum, pinions have slimmer rounded leaves,
// which is how watch gearing is cut (cycloidal family, not involute).
export function gearOutline(n, m, pinion = false) {
  const r = n * m / 2, p = TAU / n, pts = [];
  const ht = p * (pinion ? 0.19 : 0.225), a = m * (pinion ? 0.72 : 1.15), root = r - m * (pinion ? 1.45 : 1.25);
  const prof = [[-1, root], [-1, r], [-0.8, r + a * 0.42], [-0.45, r + a * 0.82], [0, r + a], [0.45, r + a * 0.82], [0.8, r + a * 0.42], [1, r], [1, root]];
  for (let i = 0; i < n; i++) for (const [k, rr] of prof) {
    const t = i * p + k * ht;
    pts.push([rr * Math.cos(t), rr * Math.sin(t)]);
  }
  return pts;
}
// Rotation that puts a gap of gear B where gear A has a tooth.
export function meshPhase(pa, na, a, pb, nb) {
  const beta = Math.atan2(pb[1] - pa[1], pb[0] - pa[0]);
  const ua = (beta - a) * na / TAU;
  return beta + Math.PI - (0.5 - ua) * TAU / nb;
}

// ---------- lever escapement ----------
export const LIFT = 26 * RAD, R_PIN = 1.1, AMPL = 275 * RAD, FREQ = 2.5; // 2.5 Hz is 18,000 beats an hour
export const leverFromBalance = th => -Math.atan2(R_PIN * Math.sin(th), C_PB - R_PIN * Math.cos(th));
export const PHI_M = -leverFromBalance(LIFT);
// club tooth: [degrees ahead of the toe, radius / R]
export const CLUB = [[-4.4, 0.75], [0, 1], [-4, 1.034], [-6.4, 0.93], [-9.4, 0.82], [-13, 0.75]];
export function toothPoly(alphaDeg) {
  return CLUB.map(([a, r]) => { const t = (alphaDeg + a) * RAD; return [r * ESC.R * Math.sin(t), r * ESC.R * Math.cos(t) - D_EP]; });
}
const reach = PHI_M * D_EP * Math.sin(30 * RAD);
export function stonePoly(side) { // -1 entry, +1 exit, in the pallet frame with the lever centred
  const s = Math.sin(30 * RAD), c = Math.cos(30 * RAD), R = ESC.R;
  const e = [side * s, c], t = [c, -side * s];
  const Tn = [side * R * s, R * c - D_EP], dr = 13 * RAD, f = [e[0] * Math.cos(dr) + t[0] * Math.sin(dr), e[1] * Math.cos(dr) + t[1] * Math.sin(dr)];
  const w = 0.3, lock = reach - 0.05, rel = 0.034 * R - reach + 0.02, h = 0.95;
  const A = [Tn[0] + e[0] * lock, Tn[1] + e[1] * lock], Q = [Tn[0] + e[0] * rel + t[0] * w, Tn[1] + e[1] * rel + t[1] * w];
  return [A, Q, [Q[0] + f[0] * h, Q[1] + f[1] * h], [A[0] + f[0] * h, A[1] + f[1] * h]];
}
export const rot = (pts, a) => { const c = Math.cos(a), s = Math.sin(a); return pts.map(([x, y]) => [x * c - y * s, x * s + y * c]); };
const inside = (p, poly) => { let r = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) r = !r; } return r; };
const orient = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
export function overlap(p, q) {
  for (const a of p) if (inside(a, q)) return true;
  for (const a of q) if (inside(a, p)) return true;
  for (let i = 0; i < p.length; i++) for (let j = 0; j < q.length; j++) {
    const a = p[i], b = p[(i + 1) % p.length], c = q[j], d = q[(j + 1) % q.length];
    if (orient(a, b, c) * orient(a, b, d) < 0 && orient(c, d, a) * orient(c, d, b) < 0) return true;
  }
  return false;
}
const STONES = [stonePoly(-1), stonePoly(1)];
export function blocked(alpha, phi) {
  const s = STONES.map(q => rot(q, phi));
  const base = ((alpha % 24) + 24) % 24;
  for (let j = -3; j <= 2; j++) { const t = toothPoly(base + 24 * j); if (overlap(t, s[0]) || overlap(t, s[1])) return true; }
  return false;
}
// The escape wheel always pushes forward. For every lever position, let it turn until a tooth
// touches a stone. What comes out is lock, recoil, impulse and drop, with nothing animated by hand.
const STEP = 0.02, N = 160;
function push(alpha, phi, max) {
  let g = 0;
  while (blocked(alpha, phi) && g++ < 400) alpha -= STEP;
  for (g = 0; g < max / STEP && !blocked(alpha + STEP, phi); g++) alpha += STEP;
  return alpha;
}
export const escapement = (() => {
  let a = push(-34, PHI_M, 24);
  const run = (from, to) => { const a0 = a, tab = [0]; for (let i = 1; i <= N; i++) { a = push(a, from + (to - from) * i / N, 0.7); tab.push(a - a0); } return tab; };
  const settle = () => { run(PHI_M, -PHI_M); a = push(a, -PHI_M, 24); run(-PHI_M, PHI_M); a = push(a, PHI_M, 24); };
  settle();
  const start = a, A = run(PHI_M, -PHI_M), Bt = run(-PHI_M, PHI_M);
  return { start, A, B: Bt, total: A[N] + Bt[N] };
})();
const look = (tab, x) => { const f = Math.min(Math.max(x, 0), 1) * N, i = Math.min(Math.floor(f), N - 1); return tab[i] + (tab[i + 1] - tab[i]) * (f - i); };

// Everything that moves, for a time T in seconds since midnight or noon.
export function solve(T) {
  const osc = T * FREQ, k = Math.round(osc * 2), even = ((k % 2) + 2) % 2 === 0;
  const theta = AMPL * Math.sin(TAU * (osc - Math.floor(osc)));
  const phi = leverFromBalance(Math.min(Math.max(theta, -LIFT), LIFT));
  const x = even ? (PHI_M - phi) / (2 * PHI_M) : (phi + PHI_M) / (2 * PHI_M);
  const { A, B, total, start } = escapement;
  const alpha = Math.floor(k / 2) * total + (even ? 0 : A[N]) + look(even ? A : B, x);
  const Te = alpha / 60;                       // the escape wheel turns 60 degrees a second
  return { theta, phi, beat: k, inLift: Math.abs(theta) < LIFT, alpha: alpha + start, Te,
    centre: TAU * Te / 3600, third: -TAU * Te / 450, fourth: TAU * Te / 60, escape: -TAU * Te / 6, barrel: -TAU * Te / 25200, hour: TAU * Te / 43200 };
}
