// Every sound is synthesised here: the tick, the plucks, the pad and the room they sit in.
const hz = m => 440 * 2 ** ((m - 69) / 12);
export class Sound {
  start() {
    if (this.c) { this.c.resume(); return; }
    const c = this.c = new (window.AudioContext || window.webkitAudioContext)(), n = c.sampleRate;
    this.out = c.createDynamicsCompressor(); this.out.threshold.value = -14; this.out.connect(c.destination);
    const ir = c.createBuffer(2, n * 3.2, n); for (let k = 0; k < 2; k++) { const d = ir.getChannelData(k); let lp = 0; for (let i = 0; i < d.length; i++) { const t = i / n; lp += (Math.random() * 2 - 1 - lp) * (0.75 * Math.exp(-t * 1.1) + 0.05); d[i] = lp * Math.exp(-t * 2.1) * Math.min(1, t * 80); } }
    this.verb = c.createConvolver(); this.verb.buffer = ir; const vg = c.createGain(); vg.gain.value = 0.9; this.verb.connect(vg).connect(this.out);
    this.noise = c.createBuffer(1, n, n); const d = this.noise.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    this.live = this.bus(0.5);
  }
  bus(g, wet = 0.25) { const c = this.c, b = c.createGain(), w = c.createGain(); b.gain.value = g; w.gain.value = wet; b.connect(this.out); b.connect(w).connect(this.verb); return b; }
  env(g, t, a, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  // unlock, impulse, drop: the three sounds inside one tick
  tick(b, t, v = 1, tock = 0, slow = 1) {
    const c = this.c; for (const [o, f, g, q] of [[0, 5200, 0.35, 5], [0.0035, 3900, 0.55, 6], [0.0105, tock ? 6100 : 6900, 1, 7]]) {
      const s = c.createBufferSource(), F = c.createBiquadFilter(), G = c.createGain(); s.buffer = this.noise; s.playbackRate.value = Math.max(0.25, slow); F.type = 'bandpass'; F.frequency.value = f * slow; F.Q.value = q;
      this.env(G, t + o / slow, 0.0006, g * v * 1.5, 0.018 / slow); s.connect(F).connect(G).connect(b); s.start(t + o / slow, Math.random() * 0.8, 0.25 / slow); }
  }
  pluck(b, t, m, v = 0.2, d = 1.4) { // two-operator bell-string
    const c = this.c, o = c.createOscillator(), k = c.createOscillator(), kg = c.createGain(), g = c.createGain(); o.frequency.value = hz(m); k.frequency.value = hz(m) * 3.01;
    kg.gain.setValueAtTime(hz(m) * 1.6, t); kg.gain.exponentialRampToValueAtTime(1, t + 0.25); this.env(g, t, 0.003, v, d); k.connect(kg).connect(o.frequency); o.connect(g).connect(b); o.start(t); k.start(t); o.stop(t + d + 0.1); k.stop(t + d + 0.1);
  }
  pad(b, t, d, ms, v = 0.05) {
    const c = this.c, f = c.createBiquadFilter(), g = c.createGain(); f.type = 'lowpass'; f.frequency.setValueAtTime(260, t); f.frequency.linearRampToValueAtTime(1300, t + d * 0.6); f.frequency.linearRampToValueAtTime(400, t + d + 0.6);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.7); g.gain.setValueAtTime(v, t + d - 0.2); g.gain.linearRampToValueAtTime(0, t + d + 0.9); f.connect(g).connect(b);
    for (const m of ms) for (const x of [-6, 5]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = x; o.connect(f); o.start(t); o.stop(t + d + 1); }
  }
  sub(b, t, m, d, v = 0.3) { const o = this.c.createOscillator(), g = this.c.createGain(); o.frequency.setValueAtTime(hz(m) * 2.2, t); o.frequency.exponentialRampToValueAtTime(hz(m), t + 0.08); this.env(g, t, 0.006, v, d); o.connect(g).connect(b); o.start(t); o.stop(t + d + 0.1); }
  swell(b, t, d, v = 0.12) { const c = this.c, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true; f.type = 'bandpass'; f.Q.value = 1.2; f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(5200, t + d); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + d); g.gain.linearRampToValueAtTime(0.0001, t + d + 0.05); s.connect(f).connect(g).connect(b); s.start(t); s.stop(t + d + 0.1); }
}
