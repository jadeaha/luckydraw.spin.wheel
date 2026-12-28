// เสียงทั้งหมดสังเคราะห์ในเบราว์เซอร์ จึงไม่มีเรื่องลิขสิทธิ์และไม่ต้องโหลดไฟล์
let ctx: AudioContext | null = null, out: GainNode, noise: AudioBuffer;

export async function unlock() {
  if (!ctx) {
    ctx = new AudioContext();
    const comp = ctx.createDynamicsCompressor();
    out = ctx.createGain(); out.gain.value = 0.8; out.connect(comp).connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  await ctx.resume();
}

function env(at: number, dur: number, vol: number, attack = 0.005) {
  const g = ctx!.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  g.connect(out);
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

const fx = {
  tick(t: number) { tone('square', 1900, 900, t, 0.035, 0.25); hiss(t, 0.02, 0.3, 4000); },
  clap(t: number) { for (let i = 0; i < 28; i++) hiss(t + rnd(0, 0.9), 0.05, rnd(0.1, 0.35), rnd(900, 2200), 1.5); },
  laugh(t: number) {
    const base = rnd(190, 330);
    for (let i = 0; i < 7; i++) { const at = t + i * 0.145, p = base * (1.25 - i * 0.05); hiss(at, 0.05, 0.15, 1800); tone('sawtooth', p * 1.15, p * 0.85, at + 0.02, 0.11, 0.9, band(850, 2.5)); }
  },
  tada(t: number) {
    [523, 659, 784].forEach((f) => tone('sawtooth', f, f, t, 0.18, 0.18));
    [523, 659, 784, 1047].forEach((f) => tone('sawtooth', f, f, t + 0.22, 1.1, 0.18));
    fx.clap(t + 0.3); fx.clap(t + 0.8); fx.laugh(t + 0.9);
  },
};
export type Sfx = keyof typeof fx;
export function play(name: Sfx) { if (ctx?.state === 'running') fx[name](ctx.currentTime + 0.01); }
