import { useCallback, useEffect, useRef, useState } from 'react';

// ตั้งค่าใน .env หรือใน Vercel (ดู .env.example) คีย์ publishable เรียกได้เฉพาะฟังก์ชัน luckydraw_abr_* ที่เปิดไว้
const URL_ = import.meta.env.VITE_SUPABASE_URL;
const KEY = import.meta.env.VITE_SUPABASE_KEY;

export class ApiError extends Error {
  constructor(message: string, public auth: boolean, public offline = false) { super(message); }
}

export async function rpc<T>(fn: string, args: object = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${URL_}/rest/v1/rpc/luckydraw_abr_${fn}`, {
      method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(args),
      signal: AbortSignal.timeout(10000),
    });
  } catch { throw new ApiError('เชื่อมต่อไม่ได้ กำลังลองใหม่', false, true); }
  const text = await res.text();
  let body: any = null;
  try { body = text ? JSON.parse(text) : null; } catch { /* ไม่ใช่ JSON */ }
  if (!res.ok) throw new ApiError(body?.message ?? 'ระบบขัดข้อง กรุณาลองใหม่', res.status === 401, res.status >= 500);
  return body as T;
}

let offset = 0;
export const serverNow = () => Date.now() + offset;
export const ms = (t?: string | null) => (t ? Date.parse(t) : 0);

/** ถามสถานะซ้ำเป็นช่วง ๆ หยุดเมื่อปิดหน้าจอ และคำตอบเก่าไม่ทับคำตอบใหม่ */
export function usePoll<T extends { now: string }>(load: (() => Promise<T>) | null, every: (d: T | null) => number) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const seq = useRef(0), latest = useRef<T | null>(null), fn = useRef(load), gap = useRef(every);
  fn.current = load; gap.current = every;
  const apply = useCallback((d: T) => { seq.current++; latest.current = d; setData(d); setError(null); }, []);
  const refresh = useCallback(async () => {
    if (!fn.current) return;
    const mine = ++seq.current, sent = Date.now();
    try {
      const d = await fn.current();
      if (mine !== seq.current) return;
      offset = Date.parse(d.now) - (sent + Date.now()) / 2;
      latest.current = d; setData(d); setError(null);
    } catch (e) { if (mine === seq.current) setError(e as ApiError); }
  }, []);
  const active = !!load;
  useEffect(() => {
    if (!active) return;
    let timer = 0, live = true;
    const loop = async () => {
      if (!document.hidden) await refresh();
      if (live) timer = window.setTimeout(loop, gap.current(latest.current) * (0.9 + Math.random() * 0.2));
    };
    const wake = () => { if (!document.hidden) void refresh(); };
    void loop();
    document.addEventListener('visibilitychange', wake);
    return () => { live = false; clearTimeout(timer); document.removeEventListener('visibilitychange', wake); };
  }, [active, refresh]);
  return { data, error, refresh, apply };
}

export function useTick(interval = 200) {
  const [, set] = useState(0);
  useEffect(() => { const t = setInterval(() => set((n) => n + 1), interval); return () => clearInterval(t); }, [interval]);
}

export function useWakeLock() {
  useEffect(() => {
    let lock: { release(): Promise<void> } | null = null;
    const get = async () => { try { if (!document.hidden) lock = await (navigator as any).wakeLock?.request('screen'); } catch { /* อุปกรณ์ไม่รองรับ */ } };
    void get();
    document.addEventListener('visibilitychange', get);
    return () => { document.removeEventListener('visibilitychange', get); void lock?.release(); };
  }, []);
}

export const store = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string | null) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* โหมดส่วนตัว */ } },
};

export const BUFFS = [
  { k: 'clap', icon: '👏', name: 'ปรบมือ', cost: 1 },
  { k: 'laugh', icon: '😂', name: 'หัวเราะ', cost: 2 },
  { k: 'duck', icon: '🦆', name: 'เป็ดบุก', cost: 3 },
  { k: 'firework', icon: '🎆', name: 'พลุ', cost: 5 },
  { k: 'turbo', icon: '🚀', name: 'เทอร์โบ', cost: 10 },
] as const;
export type BuffKey = (typeof BUFFS)[number]['k'];
export type Row = { name: string; points: number };
export type Result = { no: number; hint: string; giver: string; giver_dept: string; receiver: string; buff: number; buffers: number };
export type Phase = 'setup' | 'ready' | 'buff' | 'spin' | 'done';
