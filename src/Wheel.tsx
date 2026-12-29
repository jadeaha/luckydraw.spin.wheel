import { useEffect, useRef } from 'react';
import { tick, type SpinSound } from './sound';
import type { Look } from './looks';

// แนวออกแบบ (หมุดตามขอบช่อง แสงเงาคงที่ แกนกลางนูน) ได้แรงบันดาลใจจาก SwiftFortuneWheel (MIT) เขียนใหม่ทั้งหมดบน Canvas
export type Seg = { id: string; label: string };
/** win คือช่องที่สุ่มได้แล้ว วงล้อแค่หมุนไปหยุดที่ช่องนั้น */
export type Spin = { win: number; start: number; end: number; rest: number };

const TAU = Math.PI * 2, W = 1080, H = 1110, CX = 540, CY = 556, R = 455;
const RAINBOW = ['#ff3434', '#ff8a1f', '#fff024', '#2fe05a', '#24b4ff', '#4a3dff', '#c74bff'];
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (a: string, b: string, t: number) => { const x = rgb(a), y = rgb(b); return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * t)).join()})`; };
const light = (hex: string) => { const [r, g, b] = rgb(hex); return r * 0.3 + g * 0.59 + b * 0.11 > 150; };
const layer = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };

function paintFace(c: HTMLCanvasElement, segs: Seg[], look: Look) {
  const f = c.getContext('2d')!, n = segs.length || 1, a = TAU / n;
  const { pal, img } = look;
  f.clearRect(0, 0, W, H); f.save(); f.translate(CX, CY);
  if (img) { f.save(); f.beginPath(); f.arc(0, 0, R, 0, TAU); f.clip(); f.drawImage(img, -R, -R, R * 2, R * 2); f.restore(); }
  segs.forEach((seg, i) => {
    // ช่องสุดท้ายห้ามสีซ้ำกับช่องแรก
    const col = pal[i === n - 1 && i % pal.length === 0 && n > 1 ? pal.length >> 1 : i % pal.length], g = f.createRadialGradient(0, 0, 60, 0, 0, R);
    g.addColorStop(0, mix(col, '#0c1736', 0.32)); g.addColorStop(0.55, col); g.addColorStop(1, mix(col, '#ffffff', 0.14));
    f.beginPath(); f.moveTo(0, 0); f.arc(0, 0, R, i * a, (i + 1) * a); f.fillStyle = g; if (!img) f.fill();
    if (n < 90) { f.strokeStyle = 'rgba(238,243,255,.55)'; f.lineWidth = n < 40 ? 3 : 1.5; f.stroke(); }
    f.save(); f.rotate((i + 0.5) * a); f.textBaseline = 'middle'; f.fillStyle = !img && light(col) ? '#0c1736' : '#fff'; if (img) { f.shadowColor = '#000'; f.shadowBlur = 14; }
    if (/^\d+$/.test(seg.label) && n <= 60) {
      // ตัวเลขตั้งตรงเมื่อช่องอยู่ใต้เข็ม
      const size = Math.max(20, Math.min(118, a * R * 0.62));
      f.translate(R - 34 - size * 0.5, 0); f.rotate(Math.PI / 2); f.textAlign = 'center'; f.font = `600 ${size}px Mitr, sans-serif`; f.fillText(seg.label, 0, 0);
      if (n <= 16) { f.font = `${size * 0.6}px sans-serif`; f.fillText('🎁', 0, size * 1.05); }
    } else {
      f.textAlign = 'right'; const size = Math.max(5, Math.min(48, a * R * 0.6)), font = (px: number) => { f.font = `500 ${px}px Mitr, sans-serif`; };
      // ชื่อยาวย่อตัวอักษรก่อน แล้วค่อยตัดท้าย
      font(size); const w = f.measureText(seg.label).width; if (w > 300) font(Math.max(Math.min(size, 24), size * 300 / w));
      let t = seg.label; while (t.length > 3 && f.measureText(t).width > 300) t = t.slice(0, -2) + '…';
      f.fillText(t, R - 30, 0);
    }
    f.restore();
  });
  f.restore();
}

function paintBack(c: HTMLCanvasElement, base: string) {
  const g = c.getContext('2d')!, dark = mix(base, '#0c1736', 0.6), mid = mix(base, '#0c1736', 0.25);
  g.save(); g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 40; g.shadowOffsetY = 18;
  const rim = g.createLinearGradient(0, CY - 530, 0, CY + 530);
  rim.addColorStop(0, mix(base, '#ffffff', 0.22)); rim.addColorStop(0.5, mid); rim.addColorStop(1, dark);
  g.beginPath(); g.arc(CX, CY, 530, 0, TAU); g.fillStyle = rim; g.fill(); g.restore();
  g.beginPath(); g.arc(CX, CY, R + 12, 0, TAU); g.fillStyle = '#070e22'; g.fill();
}

// แสงเงาอยู่นิ่งขณะหน้าวงล้อหมุน จึงดูเป็นวัตถุจริง
function paintGloss(c: HTMLCanvasElement) {
  const g = c.getContext('2d')!;
  const edge = g.createRadialGradient(CX, CY, R * 0.8, CX, CY, R);
  edge.addColorStop(0, 'rgba(0,0,0,0)'); edge.addColorStop(1, 'rgba(4,10,30,.42)');
  g.beginPath(); g.arc(CX, CY, R, 0, TAU); g.fillStyle = edge; g.fill();
  const shine = g.createLinearGradient(CX - 300, CY - 420, CX + 120, CY + 160);
  shine.addColorStop(0, 'rgba(255,255,255,.26)'); shine.addColorStop(0.6, 'rgba(255,255,255,0)');
  g.fillStyle = shine; g.fill();
  g.save(); g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 26; g.shadowOffsetY = 10;
  const hub = g.createLinearGradient(0, CY - 86, 0, CY + 86);
  hub.addColorStop(0, '#ffe7a8'); hub.addColorStop(0.5, '#f4b942'); hub.addColorStop(1, '#a8752a');
  g.beginPath(); g.arc(CX, CY, 86, 0, TAU); g.fillStyle = hub; g.fill(); g.restore();
  const cap = g.createRadialGradient(CX - 20, CY - 26, 6, CX, CY, 68);
  cap.addColorStop(0, '#3a529c'); cap.addColorStop(1, '#0c1736');
  g.beginPath(); g.arc(CX, CY, 68, 0, TAU); g.fillStyle = cap; g.fill();
}

export default function Wheel({ segs, spin, look, sound }: { segs: Seg[]; spin: Spin | null; look: Look; sound: SpinSound }) {
  const cv = useRef<HTMLCanvasElement>(null), live = useRef({ segs, spin, look, sound });
  live.current = { segs, spin, look, sound };
  useEffect(() => {
    const c = cv.current!, g = c.getContext('2d')!, face = layer(), back = layer(), gloss = layer();
    c.width = W; c.height = H; paintGloss(gloss);
    let raf = 0, faceSig: Seg[] | null = null, lookSig: Look | null = null, fontSig = false, lastSeg = -1, lastTick = 0, kick = 0, vel = 0, idle = Math.random() * TAU, prev = performance.now();

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const { segs, spin, look, sound } = live.current, n = segs.length || 1, a = TAU / n, dt = Math.min(0.05, (now - prev) / 1000); prev = now;
      const fonts = document.fonts.check('600 20px Mitr') && document.fonts.check('500 20px Mitr');
      if (look !== lookSig) { back.getContext('2d')!.clearRect(0, 0, W, H); paintBack(back, look.base); }
      if (segs !== faceSig || fonts !== fontSig || look !== lookSig) { paintFace(face, segs, look); lookSig = look; faceSig = segs; fontSig = fonts; }

      let rot = idle, spinning = false;
      const target = spin ? spin.win : -1;
      if (spin) {
        const t = Math.max(0, Math.min(1, (Date.now() - spin.start) / (spin.end - spin.start)));
        // หยุดตำแหน่งใดก็ได้ภายในช่อง แต่ไม่ใกล้เส้นแบ่งเกินไป
        const end = -Math.PI / 2 - (target + 0.15 + 0.7 * spin.rest) * a;
        rot = end - (3 + (spin.end - spin.start) / 1250) * TAU * Math.pow(1 - t, 3.4); spinning = t < 1; idle = end;
      } else { idle += dt * 0.1; rot = idle; }

      const seg = Math.floor((((-Math.PI / 2 - rot) % TAU) + TAU) % TAU / a);
      if (seg !== lastSeg) {
        // หมุดชนเข็ม: เข็มกระดิกและมีเสียงติ๊ก
        if (lastSeg >= 0 && spinning && now - lastTick > 45) { tick(sound); lastTick = now; vel -= 9; }
        lastSeg = seg;
      }
      vel += (-kick * 420 - vel * 13) * dt; kick = Math.max(-0.55, Math.min(0.4, kick + vel * dt));

      g.clearRect(0, 0, W, H); g.drawImage(back, 0, 0);
      g.save(); g.translate(CX, CY); g.rotate(rot); g.translate(-CX, -CY); g.drawImage(face, 0, 0); g.restore();
      g.save(); g.translate(CX, CY);
      if (target >= 0 && !spinning) {
        const from = rot + target * a;
        g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, R, from + a, from + TAU); g.fillStyle = 'rgba(4,10,30,.55)'; if (n > 1) g.fill();
        g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, R, from, from + a); g.closePath(); g.strokeStyle = `rgba(255,231,168,${0.65 + 0.35 * Math.sin(now / 140)})`; g.lineWidth = 12; g.stroke();
      }
      g.restore(); g.drawImage(gloss, 0, 0);
      g.save(); g.translate(CX, CY);
      const every = Math.ceil(n / 60);
      for (let i = 0; i < n; i += every) {
        const w = rot + i * a, x = Math.cos(w) * (R + 2), y = Math.sin(w) * (R + 2);
        g.beginPath(); g.arc(x, y + 2, 9, 0, TAU); g.fillStyle = 'rgba(0,0,0,.45)'; g.fill();
        g.beginPath(); g.arc(x, y, 8, 0, TAU); g.fillStyle = '#eef3ff'; g.fill();
      }
      // 28 ดวงตำแหน่งเดิม ขาวนวลและทองสลับกับสีรุ้ง 7 สี แล้วเลื่อนสีไปทีละดวง
      const beat = Math.floor(now / (spinning ? 170 : 600));
      for (let i = 0; i < 28; i++) {
        const w = ((i + 0.5) / 28) * TAU, k = (((i - beat) % 28) + 28) % 28, x = Math.cos(w) * 499, y = Math.sin(w) * 499;
        const col = k % 2 ? RAINBOW[(k >> 1) % 7] : k % 4 ? '#f4b942' : '#fffbe8';
        g.globalAlpha = 0.34; g.beginPath(); g.arc(x, y, k % 4 === 2 ? 15 : 22, 0, TAU); g.fillStyle = col; g.fill(); g.globalAlpha = 1;
        g.beginPath(); g.arc(x, y, 12, 0, TAU); g.fillStyle = col; g.fill(); g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 2; g.stroke();
      }
      g.translate(0, -512); g.rotate(kick); g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 14; g.shadowOffsetY = 6;
      g.beginPath(); g.arc(0, 0, 32, Math.PI * 0.86, Math.PI * 0.14); g.lineTo(0, 100); g.closePath(); g.fillStyle = '#eef3ff'; g.fill();
      g.shadowColor = 'transparent'; g.beginPath(); g.arc(0, 0, 14, 0, TAU); g.fillStyle = mix(look.base, '#0c1736', 0.2); g.fill();
      g.restore();
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={cv} className="wheel" role="img" aria-label="วงล้อรายชื่อ" />;
}
