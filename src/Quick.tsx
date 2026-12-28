import { useEffect, useRef, useState } from 'react';
import { store, useWakeLock } from './api';
import logo from './assets/logo-white.png';
import { Confetti } from './Screen';
import { play, unlock } from './sound';
import Wheel, { type Seg, type WheelState } from './Wheel';

// โหมดสุ่มเร็วทำงานในเครื่องนี้เท่านั้น ไม่เกี่ยวกับผลแลกของขวัญในฐานข้อมูล
type Win = { id: string; name: string; at: number };
type Saved = { text: string; rounds: number; remove: boolean; history: Win[] };
const KEY = 'ld_quick', MAX = 200, SPIN = 5000, HOLD = 2600;
const SAMPLE = 'กานต์ ขวัญ จูน ชมพู่ ต้น ตาล นัท นุ่น บอล บีม ปอ ปาล์ม แป้ง ฝน พลอย ฟ้า ฟิล์ม มายด์ มิว เมย์ แมน โม ยุ้ย เล็ก วิว ส้ม หนึ่ง หมิว อ้อม อาร์ม ออม เอก แอน โอ๊ต ไอซ์ เจน แนน โจ้ กิ๊ฟ ก้อง'.split(' ');

/** สุ่มแบบโอกาสเท่ากันทุกตัว (ตัดเศษที่ทำให้เอียงทิ้ง) */
function pick(n: number) {
  const box = new Uint32Array(1), limit = Math.floor(2 ** 32 / n) * n;
  do crypto.getRandomValues(box); while (box[0] >= limit);
  return box[0] % n;
}
const parse = (t: string) => t.split(/[\n,\t]+/).map((x) => x.trim().slice(0, 60)).filter(Boolean).slice(0, MAX);
const clamp = (v: string, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(+v) || lo));

function load(): Saved {
  const base: Saved = { text: '', rounds: 1, remove: true, history: [] };
  try { return { ...base, ...JSON.parse(store.get(KEY) ?? '{}') }; } catch { return base; }
}

export default function Quick() {
  useWakeLock();
  const [first] = useState(load);
  const [text, setText] = useState(first.text), [rounds, setRounds] = useState(String(first.rounds)), [remove, setRemove] = useState(first.remove);
  const [history, setHistory] = useState(first.history), [size, setSize] = useState('10');
  const [run, setRun] = useState<{ segs: Seg[]; win: number; id: string; at: number; no: number; of: number } | null>(null);
  const [winner, setWinner] = useState<Win | null>(null), [batch, setBatch] = useState<Win[]>([]);
  const timer = useRef(0), stopping = useRef(false), [stopped, setStopped] = useState(false);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => { store.set(KEY, JSON.stringify({ text, rounds: clamp(rounds, 1, MAX), remove, history })); }, [text, rounds, remove, history]);

  const names = parse(text), busy = !!run && !(winner && (run.no >= run.of || stopped));
  const count = remove ? Math.min(clamp(rounds, 1, MAX), names.length) : clamp(rounds, 1, MAX);

  const spin = (list: string[], no: number, of: number) => {
    const win = pick(list.length), id = crypto.randomUUID();
    setWinner(null);
    setRun({ segs: list.map((label, i) => ({ id: `${i}:${label}`, label })), win, id, at: Date.now(), no, of });
    timer.current = window.setTimeout(() => {
      const w = { id, name: list[win], at: Date.now() }, rest = remove ? list.filter((_, i) => i !== win) : list;
      setWinner(w); setBatch((b) => [...b, w]); setHistory((h) => [w, ...h]);
      if (remove) setText(rest.join('\n'));
      play('tada');
      if (no < of && !stopping.current) timer.current = window.setTimeout(() => (stopping.current ? undefined : spin(rest, no + 1, of)), HOLD);
    }, SPIN + 150);
  };
  const start = async () => {
    stopping.current = false; setStopped(false); setBatch([]);
    try { await unlock(); } catch { /* ไม่มีเสียงก็หมุนได้ */ }
    spin(names, 1, count);
  };

  const wheel: Seg[] = run && (busy || winner) ? run.segs : names.map((label, i) => ({ id: `${i}:${label}`, label }));
  const s: WheelState = {
    phase: run ? 'spin' : 'ready', settings: { color: '#2f55b8' }, draw_id: run?.id ?? null, gift_id: run ? run.segs[run.win].id : null, goal: null, total: 0,
    spin_at: run ? new Date(run.at).toISOString() : null, reveal_at: run ? new Date(run.at + SPIN).toISOString() : null, wheel, result: null,
  };
  const edit = (t: string) => { setText(t); setRun(null); setWinner(null); };
  const generate = () => {
    const n = clamp(size, 2, MAX), pool = [...SAMPLE];
    edit(Array.from({ length: n }, (_, i) => (pool.length ? pool.splice(pick(pool.length), 1)[0] : `คนที่ ${i + 1}`)).join('\n'));
  };

  return (
    <main className="quick">
      <header><a href="/" aria-label="กลับหน้าแรก"><img className="brand" src={logo} alt="AWAY Bangkok Riverside Kene" /></a><h1>สุ่มชื่อแบบเร็ว</h1></header>
      <section className="quick-wheel">
        <Wheel s={s} turbo={false} ducks={false} />
        <div className="quick-say" role="status">
          {winner ? <><span>{run!.of > 1 ? `รอบ ${run!.no} จาก ${run!.of} ได้` : 'ผู้โชคดี'}</span><strong key={winner.id}>{winner.name}</strong></>
            : run ? <span>{run.of > 1 ? `กำลังหมุนรอบ ${run.no} จาก ${run.of}` : 'กำลังหมุน'}</span>
              : <span>{names.length ? `พร้อมหมุน ${names.length} ชื่อ` : 'ใส่รายชื่อก่อนหมุน'}</span>}
        </div>
      </section>
      <section className="quick-side">
        {busy ? <button className="gold wide" disabled={stopped || run!.no >= run!.of} onClick={() => { stopping.current = true; setStopped(true); }}>{run!.no >= run!.of ? 'กำลังหมุน' : stopped ? 'จะหยุดหลังรอบนี้' : 'หยุดหลังรอบนี้'}</button>
          : <button className="gold wide" disabled={names.length < 1} onClick={start}>{count > 1 ? `หมุน ${count} รอบติดกัน` : 'หมุน'}</button>}
        {!busy && batch.length > 1 && <div className="box"><h2>ผู้โชคดีชุดนี้</h2><ol>{batch.map((w) => <li key={w.id}>{w.name}</li>)}</ol></div>}
        <fieldset className="box" disabled={busy}>
          <label className="field">รายชื่อ {names.length > 0 && `(${names.length})`}<textarea rows={7} value={text} onChange={(e) => edit(e.target.value)} placeholder={'พิมพ์หรือวาง บรรทัดละ 1 ชื่อ'} /></label>
          <div className="row"><label>สร้างรายชื่อตัวอย่าง <input className="num" type="number" min={2} max={MAX} value={size} onChange={(e) => setSize(e.target.value)} /> ชื่อ</label>
            <button type="button" onClick={() => (!text.trim() || confirm('แทนที่รายชื่อเดิม?')) && generate()}>สร้าง</button></div>
          <label>หมุนติดกัน <input className="num" type="number" min={1} max={MAX} value={rounds} onChange={(e) => setRounds(e.target.value)} onBlur={() => setRounds(String(clamp(rounds, 1, MAX)))} /> รอบ</label>
          <label className="check"><input type="checkbox" checked={remove} onChange={(e) => setRemove(e.target.checked)} />ลบชื่อผู้โชคดีออกจากวงล้อ</label>
        </fieldset>
        <div className="box">
          <div className="row spread"><h2>ประวัติผู้โชคดี</h2>{history.length > 0 && <button className="small" disabled={busy} onClick={() => confirm('ล้างประวัติทั้งหมด?') && (setHistory([]), setBatch([]))}>ล้างประวัติ</button>}</div>
          {history.length ? <ol className="past" reversed>{history.map((w) => <li key={w.id}><span>{w.name}</span><time>{new Date(w.at).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })}</time></li>)}</ol> : <p>ยังไม่มีผู้โชคดี</p>}
        </div>
      </section>
      {winner && <Confetti big={false} key={winner.id} />}
    </main>
  );
}
