import { useEffect, useRef, type ReactNode } from 'react';
import { play } from './sound';

/** พลุและสปอตไลต์เต็มจอ อยู่หลังป้ายรายชื่อเสมอ */
export function Party({ close, children }: { close: () => void; children: ReactNode }) {
  const box = useRef<HTMLDialogElement>(null), cv = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const d = box.current!; if (!d.open) d.showModal();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const c = cv.current!, g = c.getContext('2d')!, HUE = [44, 210, 335, 160, 18, 275];
    type P = { x: number; y: number; vx: number; vy: number; life: number; max: number; hue: number; up?: number };
    let ps: P[] = [], raf = 0, prev = performance.now(), next = 0, side = 0; const t0 = prev;
    const fit = () => { c.width = innerWidth; c.height = innerHeight; }; fit(); addEventListener('resize', fit);
    const r = (a: number, b: number) => a + Math.random() * (b - a);
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.04, (now - prev) / 1000), w = c.width, h = c.height, k = Math.min(1.5, Math.max(0.7, h / 900)); prev = now;
      if (now > next) {
        next = now + (now - t0 < 9000 ? r(260, 520) : r(1100, 1900)); side++;
        // จอกว้างจุดสองข้างป้าย จอแคบจุดเหนือป้าย
        const x = w > 900 ? (side % 2 ? r(0.06, 0.27) : r(0.73, 0.94)) * w : r(0.12, 0.88) * w, top = h * (w > 900 ? r(0.12, 0.5) : r(0.07, 0.2));
        ps.push({ x, y: h, vx: 0, vy: -(h - top) / 0.75, life: 0, max: 0.75, hue: HUE[side % 6], up: 1 });
      }
      g.globalCompositeOperation = 'destination-out'; g.fillStyle = `rgba(0,0,0,${1 - Math.pow(0.02, dt * 1.6)})`; g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
      const add: P[] = [];
      ps = ps.filter((p) => {
        const x = p.x, y = p.y; p.life += dt;
        if (!p.up) { p.vy += 130 * k * dt; const drag = Math.pow(0.2, dt); p.vx *= drag; p.vy *= drag; }
        p.x += p.vx * dt; p.y += p.vy * dt;
        const a = 1 - p.life / p.max;
        g.strokeStyle = p.up ? 'rgba(255,226,160,.9)' : `hsla(${p.hue},95%,${60 + 25 * a}%,${Math.max(0, a)})`; g.lineWidth = (p.up ? 3 : 2.6 * a + 0.8) * k;
        g.beginPath(); g.moveTo(x, y); g.lineTo(p.x, p.y); g.stroke();
        if (p.life < p.max) return true;
        if (p.up) {
          if (now - t0 < 7000) play('boom');
          const two = r(0, 1) < 0.4 ? (p.hue + 60) % 360 : p.hue;
          for (let i = 0; i < 90; i++) { const q = r(0, 6.283), s = (i % 3 ? r(240, 420) : r(60, 200)) * k; add.push({ x: p.x, y: p.y, vx: Math.cos(q) * s, vy: Math.sin(q) * s, life: 0, max: r(1.1, 2), hue: i % 3 ? p.hue : two }); }
        }
        return false;
      }).concat(add);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); removeEventListener('resize', fit); };
  }, []);
  return (
    <dialog ref={box} className="party" onClose={close} aria-labelledby="win">
      <div className="beams" aria-hidden><i /><i /><i /><i /></div><canvas ref={cv} aria-hidden />
      <div className="card">{children}<button className="gold" autoFocus onClick={() => box.current!.close()}>เยี่ยมเลย</button></div>
    </dialog>
  );
}
