// The film: six shots on one clock. The score runs at 150 bpm because the balance does.
import { FREQ } from './kinematics.js';
export const LENGTH = 35.2;
const c01 = x => Math.min(1, Math.max(0, x)), io = x => x * x * (3 - 2 * x), out = x => 1 - (1 - x) ** 4;
const back = x => { const c = 1.25; return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2; };
const mix = (a, b, t) => { const o = {}; for (const k in a) o[k] = a[k] + ((b[k] ?? a[k]) - a[k]) * t; return o; };
export const ORDER = ['train', 'escape', 'palletBridge', 'bridges', 'balance', 'cock', 'winding', 'glassBack'];
const LAND = i => 10.4 + i * 0.6;
const base = { az: 0, el: 0, dist: 120, x: 0, y: 0, z: 0, fov: 28, roll: 0, sx: 0, sy: 0, ap: 0, light: 0, shadow: 30 };

// t: film time. X: exploded layer offsets, OPEN: movement laid bare. Returns view, layers, colour, sim time, hand offset, fade.
export function frame(t, { X, OPEN, T0, now }) {
  const cut = (a, b) => t >= a && t < b, u = (a, b) => c01((t - a) / (b - a)), L = {};
  if (cut(0, 4.8)) return { v: mix({ ...base, az: 214, el: 46, x: 10, y: -2.6, z: -4, dist: 19, ap: 1.5, fov: 26, roll: -14, light: -50, shadow: 14 }, { az: 186, el: 24, dist: 34, roll: 4, light: 40 }, io(u(0, 4.8))), z: { ...OPEN }, bg: '#171614', T: T0 + t, fade: io(u(0.2, 1.8)) };
  if (cut(4.8, 9.6)) { const k = u(4.8, 9.6); for (const n in X) L[n] = X[n] * (0.55 + 0.6 * out(k)); return { v: mix({ ...base, az: 168, el: 4, dist: 96, z: -30, roll: -10, light: -60, shadow: 80 }, { az: 58, el: 17, dist: 262, z: 8, roll: 0, light: 30 }, io(out(k) * 0.55 + k * 0.45)), z: L, bg: '#e8e5df', T: T0 + t }; }
  if (cut(9.6, 16)) { for (const n in OPEN) L[n] = 0; ORDER.forEach((n, i) => { const k = c01((t - LAND(i) + 0.55) / 0.55); L[n] = k <= 0 ? 200 : 74 * (1 - back(k)); }); return { v: mix({ ...base, az: 236, el: 42, dist: 104, y: 1, roll: 10, light: -80 }, { az: 184, el: 9, dist: 104, y: 3, roll: 0, light: 40 }, io(u(9.6, 16))), z: L, bg: '#262422', T: T0 + t }; }
  if (cut(16, 22.4)) { const k = t - 16; return { v: mix({ ...base, az: 208, el: 38, x: 5.9, y: -8.6, z: -2.3, dist: 27, fov: 24, ap: 1.5, roll: -8, light: -30, shadow: 14 }, { az: 180, el: 24, dist: 21, roll: 6, light: 60 }, io(k / 6.4)), z: { ...OPEN, palletBridge: 200 }, bg: '#6b0d20', slow: 1, T: slowT(T0, k) }; }
  if (cut(22.4, 27.2)) return { v: mix({ ...base, az: 232, el: 14, x: -3, y: 5, z: -2, dist: 40, ap: 0.8, fov: 30, roll: 12, light: -60, shadow: 24 }, { az: 172, el: 40, x: 3, y: -3, dist: 62, ap: 0.3, roll: -4, light: 50 }, io(u(22.4, 27.2))), z: { ...OPEN }, bg: '#262422', T: T0 + t, hot: t - 22.6 };
  const k = u(27.2, 33.2); return { v: mix({ ...base, az: 74, el: 6, y: 5, dist: 84, roll: 8, light: -90 }, { az: -12, el: 7, y: 5.5, dist: 176, sy: 0.1, roll: 0, light: 10 }, out(k)), z: {}, bg: '#262422', T: T0 + t, hands: (now - T0 - t) - 5400 * (1 - out(u(27.2, 31.2))), fade: 1 - io(u(34.2, 35.2)) };
}
// slow motion that slows further through each impulse
function slowT(T0, k) { const b = (Math.ceil(T0 * FREQ * 2) + 4) / (FREQ * 2), p = k / 6.4; const w = p < 0.32 ? -0.075 + 0.066 * (p / 0.32) : p < 0.74 ? -0.009 + 0.021 * ((p - 0.32) / 0.42) : 0.012 + 0.07 * ((p - 0.74) / 0.26); return b + w; }

export const TITLES = [[1.6, 4.5, 'Listen.'], [5.6, 9.3, '118 parts'], [10.2, 15.6, 'Every one drawn in code'], [16.6, 19.1, 'Five beats a second'], [19.4, 22.1, 'This is one of them'], [22.9, 24.8, 'Seven hours a turn'], [25.0, 27.0, 'to six seconds'], [29.6, 34.6, 'Calibre 56', 1]];

export function score(s, t0) {
  const b = s.bus(0.85, 0.3), tk = s.bus(0.55, 0.12), at = x => t0 + x;
  for (let i = 1; i < 176; i++) { const t = i * 0.2; if (t > 15.95 && t < 22.35) continue; s.tick(tk, at(t), t < 4.8 ? 0.35 + 0.65 * Math.min(1, t / 2) : i % 4 === 0 ? 0.75 : 0.4, i % 2); }
  const CH = [[50, 57, 62, 65, 69, 76], [46, 53, 62, 65, 70, 74], [41, 53, 60, 65, 69, 76], [48, 55, 60, 64, 67, 74]], prog = [0, 0, 1, 2, 3, 0, 1, 1, 2, 3]; let n = 0;
  const bar = (t, d, c, busy, v = 1) => { s.pad(b, at(t), d, c.slice(0, 4).map(m => m + (m < 50 ? 12 : 0)), 0.028 * v); s.sub(b, at(t), c[0] - 12, d * 0.8, 0.34 * v); if (busy) for (let i = 0; i < d / 0.2 - 0.5; i++) { const m = [2, 4, 5, 3, 4, 2, 5, 4][i % 8]; s.pluck(b, at(t + i * 0.2), c[m] + (i % 8 === 6 ? 12 : 0), (i % 4 ? 0.06 : 0.1) * v, 1.1); } };
  s.pad(b, at(1.6), 3, [50, 57, 62], 0.02); s.swell(b, at(3.4), 1.4, 0.1);
  bar(4.8, 2.4, CH[0], 1); bar(7.2, 2.4, CH[1], 1); bar(9.6, 3.2, CH[2], 1); bar(12.8, 3.2, CH[3], 1);
  ORDER.forEach((_, i) => { const t = 10.4 + i * 0.6; s.tick(b, at(t), 1.6, 1, 0.5); s.pluck(b, at(t), 69 + [0, 3, 5, 7, 10, 12, 15, 17][i], 0.16, 2.2); s.sub(b, at(t), 38, 0.18, 0.22); });
  s.swell(b, at(14.6), 1.4, 0.12); s.sub(b, at(16), 26, 4, 0.55); s.pad(b, at(16), 6, [38, 50, 57, 64], 0.034); s.tick(b, at(18.1), 1.4, 0, 0.22); s.tick(b, at(19.5), 1.5, 1, 0.3); s.tick(b, at(20.7), 1.6, 0, 0.18); s.pluck(b, at(20.7), 81, 0.12, 3.4); s.swell(b, at(21.2), 1.2, 0.12);
  bar(22.4, 2.4, CH[1], 1, 1.1); bar(24.8, 2.4, CH[3], 1, 1.1);
  const D = [50, 57, 62, 66, 69, 76]; bar(27.2, 4, D, 1, 1.15); s.pad(b, at(31.2), 3, [50, 57, 62, 66, 73], 0.03); [62, 69, 74, 78, 81, 86].forEach((m, i) => s.pluck(b, at(31.2 + i * 0.2), m, 0.12, 3.5)); s.sub(b, at(31.2), 26, 3.5, 0.4);
  return () => { const T = s.c.currentTime; for (const x of [b, tk]) { x.gain.cancelScheduledValues(T); x.gain.setTargetAtTime(0, T, 0.08); setTimeout(() => x.disconnect(), 600); } };
}
