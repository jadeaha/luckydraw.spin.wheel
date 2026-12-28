import { useEffect, useRef, useState } from 'react';
import logo from './assets/logo-white.png';
import { play, unlock } from './sound';
import Wheel, { type Seg, type Spin } from './Wheel';

// ข้อมูลทั้งหมดอยู่ในเบราว์เซอร์เครื่องนี้ ไม่ส่งออกไปที่ใด
type Win = { id: string; name: string };
type Saved = { text: string; full: string; rounds: number; history: Win[] };
const KEY = 'spin_wheel', MAX = 200, SPIN = 5000, HOLD = 2200, COLOR = '#2f55b8';
const SAMPLE = 'กานต์ ขวัญ จูน ชมพู่ ต้น ตาล นัท นุ่น บอล บีม ปอ ปาล์ม แป้ง ฝน พลอย ฟ้า ฟิล์ม มายด์ มิว เมย์ แมน โม ยุ้ย เล็ก วิว ส้ม หนึ่ง หมิว อ้อม อาร์ม ออม เอก แอน โอ๊ต ไอซ์ เจน แนน โจ้ กิ๊ฟ ก้อง'.split(' ');

/** สุ่มแบบโอกาสเท่ากันทุกตัว (ตัดเศษที่ทำให้เอียงทิ้ง) */
function pick(n: number) {
  const box = new Uint32Array(1), limit = Math.floor(2 ** 32 / n) * n;
  do crypto.getRandomValues(box); while (box[0] >= limit);
  return box[0] % n;
}
const parse = (t: string) => t.split(/[\n,\t]+/).map((x) => x.trim().slice(0, 60)).filter(Boolean).slice(0, MAX);
const clamp = (v: string, lo: number) => Math.max(lo, Math.min(MAX, Math.round(+v) || lo));
const toSegs = (names: string[]): Seg[] => names.map((label, i) => ({ id: `${i}:${label}`, label }));

function load(): Saved {
  const base: Saved = { text: '', full: '', rounds: 1, history: [] };
  try { return { ...base, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return base; }
}

export default function App() {
  const [open, setOpen] = useState(false);
  return open ? <Spinner back={() => setOpen(false)} /> : (
    <main className="landing">
      <img className="brand" src={logo} alt="AWAY Bangkok Riverside Kene" />
      <h1>วงล้อสุ่มชื่อ</h1>
      <p>ใส่รายชื่อ แล้วหมุนวงล้อหาผู้โชคดี</p>
      <button className="gold start" onClick={() => setOpen(true)}>เริ่มเลย</button>
    </main>
  );
}

function Spinner({ back }: { back: () => void }) {
  const [first] = useState(load);
  const [text, setText] = useState(first.text), [full, setFull] = useState(first.full), [history, setHistory] = useState(first.history);
  const [rounds, setRounds] = useState(String(first.rounds)), [size, setSize] = useState('10');
  const [run, setRun] = useState<{ segs: Seg[]; spin: Spin; no: number; of: number } | null>(null);
  const [last, setLast] = useState<Win | null>(null), [batch, setBatch] = useState<Win[]>([]), [done, setDone] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify({ text, full, rounds: clamp(rounds, 1), history })); } catch { /* โหมดส่วนตัว */ } }, [text, full, rounds, history]);

  const names = parse(text), count = Math.min(clamp(rounds, 1), names.length), busy = !!run;

  const spin = (list: string[], no: number, of: number) => {
    const win = pick(list.length), start = Date.now();
    setLast(null);
    setRun({ segs: toSegs(list), spin: { win, start, end: start + SPIN, rest: Math.random() }, no, of });
    timer.current = window.setTimeout(() => {
      const w = { id: crypto.randomUUID(), name: list[win] }, rest = list.filter((_, i) => i !== win);
      setLast(w); setBatch((b) => [...b, w]); setHistory((h) => [...h, w]); setText(rest.join('\n'));
      play('tada');
      timer.current = window.setTimeout(() => (no < of ? spin(rest, no + 1, of) : setDone(true)), no < of ? HOLD : 900);
    }, SPIN + 100);
  };
  const start = () => { void unlock().catch(() => {}); setBatch([]); spin(names, 1, count); };
  const close = () => { setDone(false); setRun(null); setLast(null); };
  const edit = (t: string) => { setText(t); setFull(t); };
  const generate = () => {
    const pool = [...SAMPLE];
    edit(Array.from({ length: clamp(size, 2) }, (_, i) => (pool.length ? pool.splice(pick(pool.length), 1)[0] : `คนที่ ${i + 1}`)).join('\n'));
  };

  return (
    <main className="spinner">
      <img className="brand" src={logo} alt="AWAY Bangkok Riverside Kene" />
      <div className="wheel-box">
        <Wheel segs={run ? run.segs : toSegs(names)} spin={run?.spin ?? null} color={COLOR} />
        <button className="hub" disabled={busy || !names.length} onClick={start}>{run ? (run.of > 1 ? `${run.no}/${run.of}` : '…') : names.length ? 'หมุน' : 'ใส่ชื่อก่อน'}</button>
      </div>
      <p className="say" role="status">{last ? <>ผู้โชคดี <strong key={last.id}>{last.name}</strong></> : run ? 'กำลังหมุน' : names.length ? `${names.length} ชื่อในวงล้อ` : 'พิมพ์รายชื่อด้านล่าง หรือกดสร้างรายชื่อ'}</p>

      <fieldset disabled={busy}>
        <label className="field">รายชื่อ<textarea rows={6} value={text} onChange={(e) => edit(e.target.value)} placeholder="บรรทัดละ 1 ชื่อ หรือคั่นด้วยจุลภาค" /></label>
        <div className="row">
          <label>สุ่มสร้าง <input type="number" inputMode="numeric" min={2} max={MAX} value={size} onChange={(e) => setSize(e.target.value)} onBlur={() => setSize(String(clamp(size, 2)))} /> ชื่อ</label>
          <button onClick={() => (!text.trim() || confirm('แทนที่รายชื่อเดิม?')) && generate()}>สร้างรายชื่อ</button>
        </div>
        <div className="row">
          <label>หมุนต่อเนื่อง <input type="number" inputMode="numeric" min={1} max={MAX} value={rounds} onChange={(e) => setRounds(e.target.value)} onBlur={() => setRounds(String(clamp(rounds, 1)))} /> ครั้ง</label>
          <button disabled={text === full} onClick={() => setText(full)}>คืนชื่อที่ถูกลบ</button>
        </div>
      </fieldset>

      {history.length > 0 && (
        <section className="history">
          <div className="row"><h2>ประวัติผู้โชคดี</h2><button disabled={busy} onClick={() => confirm('ล้างประวัติทั้งหมด?') && setHistory([])}>ล้างประวัติ</button></div>
          <ol>{history.map((w) => <li key={w.id}>{w.name}</li>)}</ol>
        </section>
      )}
      <button className="back" disabled={busy} onClick={back}>กลับหน้าแรก</button>
      {done && <Winners list={batch} close={close} />}
    </main>
  );
}

function Winners({ list, close }: { list: Win[]; close: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = box.current!; if (!d.open) d.showModal(); }, []);
  return (
    <dialog ref={box} onClose={close} aria-labelledby="win">
      <div className="cup" aria-hidden>🏆</div>
      <h2 id="win">ขอแสดงความยินดีกับ</h2>
      {list.length === 1 ? <strong>{list[0].name}</strong> : <ol>{list.map((w) => <li key={w.id}>{w.name}</li>)}</ol>}
      <button className="gold" autoFocus onClick={() => box.current!.close()}>เยี่ยมเลย</button>
    </dialog>
  );
}
