import { useEffect, useRef } from 'react';
import { ms, serverNow, type Phase } from './api';
import { play } from './sound';

// แนวออกแบบ (ฐานตั้ง หมุดตามขอบช่อง แสงเงาคงที่ แกนกลางนูน) ได้แรงบันดาลใจจาก SwiftFortuneWheel (MIT) เขียนใหม่ทั้งหมดบน Canvas
export type Seg = { id: string; label: string };
export type WheelState = {
  phase: Phase; settings: { color: string }; draw_id: string | null; gift_id: string | null; goal: number | null; total: number;
  spin_at: string | null; reveal_at: string | null; wheel: Seg[]; result: unknown;
};

const TAU = Math.PI * 2, W = 1080, H = 1200, CX = 540, CY = 548, R = 455;
const seed = (id: string) => (parseInt(id.replace(/-/g, '').slice(0, 7), 16) % 1000) / 1000;
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (a: string, b: string, t: number) => { const x = rgb(a), y = rgb(b); return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * t)).join()})`; };
const light = (hex: string) => { const [r, g, b] = rgb(hex); return r * 0.3 + g * 0.59 + b * 0.11 > 150; };
const layer = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };

function paintFace(c: HTMLCanvasElement, segs: Seg[], accent: string) {
  const f = c.getContext('2d')!, n = segs.length || 1, a = TAU / n;
  const pal = [accent, '#f4b942', '#1b2c66', '#8fc1f2', '#1f7f8c', '#eef3ff', '#5b6fd6', '#f08a5d'];
  f.clearRect(0, 0, W, H); f.save(); f.translate(CX, CY);
  segs.forEach((seg, i) => {
    // ช่องสุดท้ายห้ามสีซ้ำกับช่องแรก
    const col = pal[i === n - 1 && i % pal.length === 0 && n > 1 ? 3 : i % pal.length], g = f.createRadialGradient(0, 0, 60, 0, 0, R);
    g.addColorStop(0, mix(col, '#0c1736', 0.32)); g.addColorStop(0.55, col); g.addColorStop(1, mix(col, '#ffffff', 0.14));
    f.beginPath(); f.moveTo(0, 0); f.arc(0, 0, R, i * a, (i + 1) * a); f.fillStyle = g; f.fill();
    if (n < 90) { f.strokeStyle = 'rgba(238,243,255,.55)'; f.lineWidth = n < 40 ? 3 : 1.5; f.stroke(); }
    f.save(); f.rotate((i + 0.5) * a); f.textBaseline = 'middle'; f.fillStyle = light(col) ? '#0c1736' : '#fff';
    if (/^\d+$/.test(seg.label) && n <= 60) {
      // ตัวเลขตั้งตรงเมื่อช่องอยู่ใต้เข็ม
      const size = Math.max(20, Math.min(118, a * R * 0.62));
      f.translate(R - 34 - size * 0.5, 0); f.rotate(Math.PI / 2); f.textAlign = 'center'; f.font = `600 ${size}px Mitr, sans-serif`; f.fillText(seg.label, 0, 0);
      if (n <= 16) { f.font = `${size * 0.6}px sans-serif`; f.fillText('🎁', 0, size * 1.05); }
    } else {
      f.textAlign = 'right'; f.font = `500 ${Math.max(11, Math.min(48, a * R * 0.6))}px Mitr, sans-serif`;
      let t = seg.label; while (t.length > 3 && f.measureText(t).width > 300) t = t.slice(0, -2) + '…';
      f.fillText(t, R - 30, 0);
    }
    f.restore();
  });
  f.restore();
}

function paintBack(c: HTMLCanvasElement, accent: string, lit: boolean) {
  const g = c.getContext('2d')!, base = lit ? '#d9982a' : accent, dark = mix(base, '#0c1736', 0.6), mid = mix(base, '#0c1736', 0.25);
  g.clearRect(0, 0, W, H);
  const post = g.createLinearGradient(CX - 170, 0, CX + 170, 0);
  post.addColorStop(0, dark); post.addColorStop(0.45, mid); post.addColorStop(1, dark);
  g.fillStyle = post; g.beginPath(); g.moveTo(CX - 100, CY + 420); g.lineTo(CX + 100, CY + 420); g.lineTo(CX + 165, 1130); g.lineTo(CX - 165, 1130); g.fill();
  [[300, 1112], [350, 1138], [400, 1164]].forEach(([w, y], i) => { g.fillStyle = [mid, mix(base, '#0c1736', 0.42), dark][i]; g.beginPath(); g.roundRect(CX - w, y, w * 2, 28, 6); g.fill(); });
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
  g.font = '68px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('🎁', CX, CY + 5);
}

export default function Wheel({ s, turbo, ducks }: { s: WheelState; turbo: boolean; ducks: boolean }) {
  const cv = useRef<HTMLCanvasElement>(null), live = useRef({ s, turbo, ducks });
  live.current = { s, turbo, ducks };
  useEffect(() => {
    const c = cv.current!, g = c.getContext('2d')!, face = layer(), back = layer(), gloss = layer();
    c.width = W; c.height = H; paintGloss(gloss);
    let raf = 0, faceSig = '', backSig = '', lastSeg = -1, lastTick = 0, kick = 0, vel = 0, idle = Math.random() * TAU, prev = performance.now();

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const { s, turbo, ducks } = live.current, n = s.wheel.length || 1, a = TAU / n, dt = Math.min(0.05, (now - prev) / 1000); prev = now;
      const lit = s.phase === 'spin' && s.goal !== null && s.total >= s.goal;
      const fs = s.settings.color + s.wheel.map((w) => w.id + w.label).join() + document.fonts.check('600 20px Mitr') + document.fonts.check('500 20px Mitr'), bs = s.settings.color + lit;
      if (fs !== faceSig) { paintFace(face, s.wheel, s.settings.color); faceSig = fs; }
      if (bs !== backSig) { paintBack(back, s.settings.color, lit); backSig = bs; }

      let rot = idle, spinning = false;
      const target = s.phase === 'spin' ? s.wheel.findIndex((w) => w.id === s.gift_id) : -1;
      if (target >= 0) {
        const len = ms(s.reveal_at) - ms(s.spin_at), t = Math.max(0, Math.min(1, (serverNow() - ms(s.spin_at)) / len));
        // หยุดตำแหน่งใดก็ได้ภายในช่อง แต่ไม่ใกล้เส้นแบ่งเกินไป
        const end = -Math.PI / 2 - (target + 0.15 + 0.7 * seed(s.draw_id!)) * a, turns = (turbo ? 11 : 7) * TAU;
        rot = end - turns * Math.pow(1 - t, 3.4); spinning = t < 1; idle = end;
      } else { idle += dt * (s.phase === 'buff' ? 0.25 : 0.1); rot = idle; }

      const seg = Math.floor((((-Math.PI / 2 - rot) % TAU) + TAU) % TAU / a);
      if (seg !== lastSeg) {
        // หมุดชนเข็ม: เข็มกระดิกและมีเสียงติ๊ก
        if (lastSeg >= 0 && spinning && now - lastTick > 45) { play(ducks ? 'quack' : 'tick'); lastTick = now; vel -= 9; }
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
      for (let i = 0; i < 28; i++) {
        const w = ((i + 0.5) / 28) * TAU, on = (i + Math.floor(now / (spinning ? 110 : 500))) % 2 === 0, x = Math.cos(w) * 499, y = Math.sin(w) * 499;
        if (on) { g.beginPath(); g.arc(x, y, 21, 0, TAU); g.fillStyle = 'rgba(255,225,140,.28)'; g.fill(); }
        g.beginPath(); g.arc(x, y, 11, 0, TAU); g.fillStyle = on ? '#fffbe8' : '#c4994e'; g.fill();
      }
      g.translate(0, -512); g.rotate(kick); g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 14; g.shadowOffsetY = 6;
      g.beginPath(); g.arc(0, 0, 32, Math.PI * 0.86, Math.PI * 0.14); g.lineTo(0, 100); g.closePath(); g.fillStyle = '#eef3ff'; g.fill();
      g.shadowColor = 'transparent'; g.beginPath(); g.arc(0, 0, 14, 0, TAU); g.fillStyle = mix(s.settings.color, '#0c1736', 0.2); g.fill();
      g.restore();
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={cv} className="wheel" role="img" aria-label="วงล้อของขวัญ" />;
}
