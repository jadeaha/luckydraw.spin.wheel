// เสียงทั้งหมดสังเคราะห์ในเบราว์เซอร์ จึงไม่มีเรื่องลิขสิทธิ์และไม่ต้องโหลดไฟล์
let ctx: BaseAudioContext | null = null, out: GainNode, hall: ConvolverNode, noise: AudioBuffer, bus: GainNode | null = null;

function setup(c: BaseAudioContext) {
  ctx = c;
  const comp = c.createDynamicsCompressor();
  out = c.createGain(); out.gain.value = 0.7; out.connect(comp).connect(c.destination);
  noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
  const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // เสียงก้องแบบโถงคอนเสิร์ต
  const ir = c.createBuffer(2, c.sampleRate * 2.6, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const x = ir.getChannelData(ch); for (let i = 0; i < x.length; i++) x[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / x.length, 3); }
  hall = c.createConvolver(); hall.buffer = ir; const wet = c.createGain(); wet.gain.value = 0.5; hall.connect(wet).connect(out);
}
export async function unlock() { if (!ctx) setup(new AudioContext()); await (ctx as AudioContext).resume(); }

function env(at: number, dur: number, vol: number, attack = 0.005) {
  const g = ctx!.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  g.connect(bus ?? out);
  return g;
}
function tone(type: OscillatorType, from: number, to: number, at: number, dur: number, vol: number, via?: AudioNode) {
  const o = ctx!.createOscillator(), g = env(at, dur, vol);
  o.type = type; o.frequency.setValueAtTime(from, at); o.frequency.exponentialRampToValueAtTime(to, at + dur);
  if (via) { o.connect(via); via.connect(g); } else o.connect(g);
  o.start(at); o.stop(at + dur + 0.02);
}
function hiss(at: number, dur: number, vol: number, freq: number, q = 1, type: BiquadFilterType = 'bandpass') {
  const s = ctx!.createBufferSource(), f = ctx!.createBiquadFilter();
  s.buffer = noise; f.type = type; f.frequency.value = freq; f.Q.value = q;
  s.connect(f).connect(env(at, dur, vol)); s.start(at, Math.random()); s.stop(at + dur + 0.02);
}
const band = (freq: number, q: number) => { const f = ctx!.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; return f; };
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

const fx = { tick(t: number) { tone('square', 1900, 900, t, 0.035, 0.25); hiss(t, 0.02, 0.3, 4000); } };

// ---------- เครื่องดนตรี ----------
const hz = (n: number) => 440 * 2 ** ((n - 69) / 12);
const dur = (t: number, d: number, v: number, atk: number) => { const g = ctx!.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + atk); g.gain.setValueAtTime(v, t + Math.max(atk, d * 0.7)); g.gain.linearRampToValueAtTime(0, t + d); g.connect(bus ?? out); g.connect(hall); return g; };
function brass(n: number, t: number, d: number, v = 0.09) {
  const f = ctx!.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.8; f.frequency.setValueAtTime(500, t); f.frequency.linearRampToValueAtTime(4200, t + 0.07); f.frequency.linearRampToValueAtTime(2300, t + d);
  f.connect(dur(t, d, v, 0.03));
  [-7, 0, 6].forEach((c) => { const o = ctx!.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(n); o.detune.value = c; o.connect(f); o.start(t); o.stop(t + d); });
}
function choir(n: number, t: number, d: number, v = 0.16) {
  const g = dur(t, d, v, 0.25);
  [[620, 5], [1080, 7], [2600, 8]].forEach(([fq, q]) => { const f = band(fq, q); f.connect(g); [-9, 8].forEach((c) => { const o = ctx!.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(n); o.detune.value = c; o.connect(f); o.start(t); o.stop(t + d); }); });
}
function drum(n: number, t: number, v = 0.7) { tone('sine', hz(n) * 1.5, hz(n), t, 0.8, v); hiss(t, 0.12, v * 0.5, 300, 0.7, 'lowpass'); }
const crash = (t: number, v = 0.3) => { hiss(t, 2.6, v, 6500, 0.4, 'highpass'); hiss(t, 1.2, v * 0.6, 3200, 0.6); };
const bell = (n: number, t: number, v = 0.12) => { tone('sine', hz(n), hz(n), t, 1.4, v); tone('sine', hz(n) * 2.76, hz(n) * 2.76, t, 0.5, v * 0.4); };
const chord = (ns: number[], t: number, d: number, v?: number) => ns.forEach((n) => brass(n, t, d, v));
function crowd(t: number, d: number) {
  const s = ctx!.createBufferSource(), f = band(1150, 0.9); s.buffer = noise; s.loop = true; s.connect(f); f.connect(dur(t, d, 0.17, 0.9)); s.start(t); s.stop(t + d);
  for (let i = 0; i < d * 26; i++) hiss(t + rnd(0.2, d), 0.05, rnd(0.05, 0.2), rnd(900, 2400), 1.5);
}
const win = {
  /** แตรเดินทัพ C–F–G–C จบด้วยคอร์ดใหญ่ */
  brass(t: number) {
    [0, 0.13, 0.26].forEach((d) => { chord([67, 72], t + d, 0.12, 0.1); drum(43, t + d, 0.35); });
    chord([48, 60, 64, 67, 72], t + 0.4, 0.75); drum(36, t + 0.4); crash(t + 0.4);
    chord([53, 60, 65, 69, 77], t + 1.2, 0.5); drum(41, t + 1.2);
    chord([55, 62, 67, 71, 74], t + 1.75, 0.5); drum(43, t + 1.75);
    for (let i = 0; i < 9; i++) drum(43, t + 1.9 + i * 0.05, 0.12 + i * 0.045);
    chord([36, 48, 60, 64, 67, 72, 76, 79], t + 2.35, 3.2, 0.075); [60, 67, 72, 76].forEach((n) => choir(n, t + 2.35, 3.4)); drum(36, t + 2.35, 0.9); crash(t + 2.35, 0.4);
    [84, 88, 91, 96, 91, 96, 100, 103].forEach((n, i) => bell(n, t + 2.5 + i * 0.13)); crash(t + 4, 0.2); crowd(t + 2.3, 5.2);
  },
  /** คอร์ดภาพยนตร์ Bb–C–D พร้อมคอรัสและกลองใหญ่ */
  epic(t: number) {
    const step = (ns: number[], at: number, d: number) => { chord(ns, at, d, 0.06); ns.slice(1).forEach((n) => choir(n + 12, at, d + 0.2, 0.13)); drum(ns[0], at, 0.95); drum(ns[0], at + 0.03, 0.5); };
    step([38, 50, 57, 62, 66], t, 0.95); crash(t, 0.35); [0.5, 0.66, 0.8].forEach((d) => drum(38, t + d, 0.5));
    step([34, 46, 58, 62, 65], t + 1, 0.95); [0.5, 0.66, 0.8].forEach((d) => drum(38, t + 1 + d, 0.55));
    step([36, 48, 60, 64, 67], t + 2, 0.95); for (let i = 0; i < 12; i++) drum(38, t + 2.35 + i * 0.05, 0.15 + i * 0.05);
    step([38, 50, 57, 62, 66, 69, 74], t + 3, 4); crash(t + 3, 0.45); crash(t + 4.6, 0.25);
    [86, 90, 93, 98, 102, 98, 105].forEach((n, i) => bell(n, t + 3.2 + i * 0.16, 0.1)); crowd(t + 3, 5);
  },
};
/** เสียงสั้นเมื่อหมุนต่อเนื่องแล้วยังไม่ถึงครั้งสุดท้าย */
const stab = (t: number) => { chord([60, 64, 67, 72], t, 0.16); chord([48, 60, 64, 67, 72, 76], t + 0.2, 1.1, 0.075); drum(36, t + 0.2); crash(t + 0.2, 0.25); };
const boom = (t: number) => { tone('sine', 110, 38, t, 0.6, 0.45); hiss(t, 0.5, 0.3, 500, 0.6, 'lowpass'); for (let i = 0; i < 12; i++) hiss(t + rnd(0.15, 0.9), 0.03, rnd(0.03, 0.12), rnd(3000, 7000), 2); };

const spinning = {
  tick() {}, chime() {}, off() {},
  drum(t: number, d: number) { for (let x = 0; x < d; x += 0.058) { const p = x / d; hiss(t + x, 0.07, 0.3 + 0.9 * p * p + Math.random() * 0.12, 1900, 0.7); if (Math.round(x / 0.058) % 8 === 0) tone('sine', 130, 70, t + x, 0.14, 0.3 + 0.5 * p); } },
  tense(t: number, d: number) {
    const line = [0, 0, 3, 0, 5, 3, 0, -2];
    for (let x = 0, i = 0; x < d - 0.15; i++) { const p = x / d, gap = 0.3 - 0.15 * p, n = 45 + line[i % 8] + Math.floor(p * 5) * 1; brass(n, t + x, gap * 0.9, 0.1 + 0.08 * p); if (i % 2 === 0) drum(33, t + x, 0.25 + 0.3 * p); hiss(t + x, 0.03, 0.06 + 0.1 * p, 8000, 1, 'highpass'); x += gap; }
    choir(69, t + d * 0.55, d * 0.45, 0.07); choir(70, t + d * 0.75, d * 0.25, 0.07);
  },
};
export type SpinSound = keyof typeof spinning; export type WinSound = keyof typeof win;
const on = () => ctx?.state === 'running';
let live: GainNode | null = null, taps = 0, step = 0;
export function hush() { clearInterval(taps); if (live) { live.gain.setTargetAtTime(0, ctx!.currentTime, 0.04); live = null; } }
function on_bus(run: () => void) { hush(); bus = live = ctx!.createGain(); bus.connect(out); try { run(); } finally { bus = null; } }
export function spinSound(k: SpinSound, d: number) { if (on()) on_bus(() => spinning[k](ctx!.currentTime + 0.02, d)); }
export function tick(k: SpinSound) {
  if (!on()) return; const t = ctx!.currentTime + 0.005;
  if (k === 'tick') fx.tick(t); else if (k === 'chime') bell([72, 76, 79, 84, 81, 79, 88, 84][step++ % 8], t, 0.16);
}
export function winSound(k: WinSound, last: boolean) { if (on()) on_bus(() => (last ? win[k] : stab)(ctx!.currentTime + 0.02)); }
export function play(_: 'boom') { if (on()) boom(ctx!.currentTime + 0.01); }
export function preview(k: SpinSound | WinSound) {
  if (k in win) return winSound(k as WinSound, true);
  spinSound(k as SpinSound, 3); let n = 0; taps = window.setInterval(() => { tick(k as SpinSound); if (++n > 16) clearInterval(taps); }, 140);
}
