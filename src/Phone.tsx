import { useEffect, useRef, useState } from 'react';
import { ApiError, BUFFS, ms, rpc, serverNow, store, usePoll, useTick, useWakeLock, type BuffKey, type Phase, type Result, type Row } from './api';
import logo from './assets/logo-white.png';

type Names = { title: string; color: string; allow_walkin: boolean; names: { id: string; name: string; dept: string; taken: boolean }[] };
type Me = {
  now: string; title: string; color: string; phase: Phase; name: string; gives: boolean; hint: string | null; gift_no: number | null;
  current: string | null; proxy: string | null; my_turn: boolean; is_current: boolean; draw_id: string | null; buff_ends_at: string | null; reveal_at: string | null;
  goal: number | null; total: number; used: number; my_points: number; result: Result | null;
  got: { no: number; giver: string; thanks: string | null } | null; went_to: { name: string; thanks: string | null } | null;
  boards: { buffers: Row[]; loved: Row[] } | null;
};

const urlCode = new URLSearchParams(location.search).get('e')?.toUpperCase() ?? null;
if (urlCode) store.set('ld_code', urlCode);
const code = urlCode ?? store.get('ld_code');
const TOKEN = `ld_phone_${code}`;

export default function Phone() {
  const [token, setToken] = useState(() => store.get(TOKEN));
  const save = (t: string | null) => { store.set(TOKEN, t); setToken(t); };
  if (!code) return <main className="phone center"><div className="big">🎁</div><h1>วงล้อแลกของขวัญ</h1><p>สแกน QR บนจอใหญ่เพื่อเข้าร่วม</p></main>;
  return token ? <Play token={token} leave={() => save(null)} /> : <Join done={save} />;
}

function Join({ done }: { done: (t: string) => void }) {
  const [info, setInfo] = useState<Names | null>(null);
  const [q, setQ] = useState('');
  const [pick, setPick] = useState<{ id?: string; name: string } | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const load = () => rpc<Names>('names', { p_code: code }).then((d) => { setInfo(d); setErr(''); }, (e) => setErr(e.message));
  useEffect(() => { void load(); }, []);
  const go = async () => {
    setBusy(true); setErr('');
    try { done(await rpc<string>('join', { p_code: code, p_id: pick!.id ?? null, p_name: pick!.id ? null : pick!.name })); }
    catch (e) { setErr((e as Error).message); setPick(null); void load(); }
    setBusy(false);
  };
  if (!info) return <main className="phone center"><p>{err || 'กำลังโหลดรายชื่อ…'}</p>{err && <button onClick={load}>ลองใหม่</button>}</main>;
  const text = q.trim(), hits = text ? info.names.filter((n) => n.name.toLowerCase().includes(text.toLowerCase())).slice(0, 30) : [];
  const exact = info.names.some((n) => n.name.toLowerCase() === text.toLowerCase());
  return (
    <main className="phone" style={{ '--accent': info.color } as React.CSSProperties}>
      <header><img className="brand" src={logo} alt="AWAY Bangkok Riverside Kene" /><h1>{info.title}</h1><p>พิมพ์ชื่อของคุณเพื่อเข้าร่วม</p></header>
      {pick ? (
        <section className="card center">
          <p>คุณคือ</p><h2>{pick.name}</h2>
          <button className="go" disabled={busy} onClick={go}>ใช่ เข้าร่วมเลย</button>
          <button className="ghost" onClick={() => setPick(null)}>ไม่ใช่ เลือกใหม่</button>
        </section>
      ) : (
        <>
          <label className="field">ชื่อ<input autoFocus value={q} maxLength={60} onChange={(e) => setQ(e.target.value)} placeholder="เช่น สมชาย" /></label>
          {hits.map((n) => (
            <button key={n.id} className="name" disabled={n.taken} onClick={() => setPick(n)}>
              <span>{n.name}</span><small>{n.taken ? 'เข้าร่วมแล้ว' : n.dept}</small>
            </button>
          ))}
          {text && !exact && (info.allow_walkin
            ? <button className="name new" onClick={() => setPick({ name: text })}><span>เข้าร่วมในชื่อ “{text}”</span><small>ถ้าไม่มีชื่อในรายการ</small></button>
            : !hits.length && <p className="note">ไม่พบชื่อนี้ กรุณาแจ้งแอดมิน</p>)}
        </>
      )}
      {err && <p className="err" role="alert">{err}</p>}
    </main>
  );
}

function Play({ token, leave }: { token: string; leave: () => void }) {
  useWakeLock();
  useTick();
  const { data: me, error, refresh } = usePoll<Me>(() => rpc('me', { p_token: token }), (d) => (!d ? 2000 : d.my_turn || d.phase === 'buff' ? 1000 : d.phase === 'done' ? 5000 : 1800));
  const [msg, setMsg] = useState('');
  useEffect(() => { if (error?.auth) leave(); }, [error]);
  useEffect(() => { if (me?.my_turn && me.phase !== 'spin') navigator.vibrate?.([200, 100, 200]); }, [me?.my_turn, me?.phase]);
  if (!me) return <main className="phone center"><p>{error?.message ?? 'กำลังเข้าร่วม…'}</p></main>;

  const left = Math.max(0, Math.ceil((ms(me.buff_ends_at) - serverNow()) / 1000));
  const act = async (fn: string, args: object) => { setMsg(''); try { await rpc(fn, { p_token: token, ...args }); await refresh(); return true; } catch (e) { setMsg((e as Error).message); return false; } };
  const turn = me.current && (me.proxy ? `${me.proxy} หมุนแทน ${me.current}` : me.current);

  return (
    <main className={`phone ${me.my_turn && me.phase !== 'done' ? 'turn' : ''}`} style={{ '--accent': me.color } as React.CSSProperties}>
      <header><small>{me.title}</small><h1>{me.name}</h1></header>
      {error && <p className="err" role="status">{error.message}</p>}

      {me.phase === 'setup' && <section className="card center"><div className="big">🎡</div><h2>เข้าร่วมแล้ว</h2><p>รอแอดมินเริ่มงาน เปิดหน้านี้ค้างไว้ได้เลย</p></section>}
      {me.phase === 'ready' && <section className="card center"><p>คิวต่อไป</p><h2>{turn}</h2><p>{me.my_turn ? 'เตรียมตัวเลย! รอแอดมินอนุมัติ' : 'รอแอดมินอนุมัติ แล้วมาช่วยกันส่งบัฟ'}</p></section>}
      {me.phase === 'buff' && (me.my_turn ? (
        <section className="card center">
          <p>{me.proxy ? `คุณหมุนแทน ${me.current}` : 'ถึงคิวคุณแล้ว!'}</p>
          <button className="spin" disabled={left > 0} onClick={() => act('spin', {})}>{left > 0 ? <>เพื่อนกำลังส่งบัฟ<b>{left}</b></> : 'หมุน!'}</button>
          <Bar total={me.total} goal={me.goal} />
        </section>
      ) : <Buffs key={me.draw_id} me={me} token={token} left={left} turn={turn!} refresh={refresh} />)}
      {me.phase === 'spin' && (me.result ? (
        <section className="card center">
          <div className="big">🎉</div><p>{me.result.receiver} ได้ของขวัญจาก</p><h2>{me.result.giver}</h2><p>หมายเลข {me.result.no}</p>
        </section>
      ) : <section className="card center"><div className="big wobble">🎡</div><h2>วงล้อกำลังหมุน</h2><p>ดูที่จอใหญ่เลย!</p></section>)}
      {me.phase === 'done' && <section className="card"><h2>จบงานแล้ว ขอบคุณทุกคน 🎊</h2>{me.boards && <Board title="ราชาบัฟ" rows={me.boards.buffers} />}</section>}
      {msg && <p className="err" role="alert">{msg}</p>}

      {me.got && <Thanks key={me.got.no} got={me.got} send={(m) => act('thank', { p_message: m })} />}
      {me.went_to && <section className="card"><p>ของขวัญของคุณไปอยู่กับ <b>{me.went_to.name}</b></p>{me.went_to.thanks && <blockquote>{me.went_to.thanks}</blockquote>}</section>}
      {me.gives && !me.went_to && <Hint no={me.gift_no} hint={me.hint ?? ''} save={(h) => act('hint', { p_hint: h })} />}
      <footer>คุณส่งบัฟไปแล้ว {me.my_points} แต้ม</footer>
    </main>
  );
}

function Bar({ total, goal }: { total: number; goal: number | null }) {
  const pct = Math.min(100, Math.round((total / (goal || 1)) * 100));
  return <div className={`bar ${pct >= 100 ? 'full' : ''}`}><i style={{ width: `${pct}%` }} /><span>บัฟ {total} / {goal}</span></div>;
}

/** รวมการกดแล้วส่งเป็นชุด เพื่อไม่ให้มือถือทั้งห้องยิงคำขอทุกครั้งที่กด */
function Buffs({ me, token, left, turn, refresh }: { me: Me; token: string; left: number; turn: string; refresh: () => void }) {
  const [used, setUsed] = useState(me.used);
  const [note, setNote] = useState('');
  const queue = useRef<Partial<Record<BuffKey, number>>>({}), busy = useRef(false);
  const flush = async () => {
    if (busy.current || !Object.keys(queue.current).length) return;
    const batch = queue.current; queue.current = {}; busy.current = true;
    try { await rpc('buff', { p_token: token, p_draw: me.draw_id, p_counts: batch }); setNote(''); }
    catch (e) {
      setNote((e as Error).message);
      if ((e as ApiError).offline) for (const [k, n] of Object.entries(batch)) queue.current[k as BuffKey] = (queue.current[k as BuffKey] ?? 0) + n;
      else setUsed(me.used);
    }
    busy.current = false; refresh();
  };
  const run = useRef(flush); run.current = flush;
  useEffect(() => { const t = setInterval(() => void run.current(), 900); return () => { clearInterval(t); void run.current(); }; }, []);
  const energy = 10 - used;
  return (
    <section className="card center">
      <p>ส่งบัฟให้</p><h2>{turn}</h2>
      <Bar total={me.total} goal={me.goal} />
      <p className="energy">{left > 0 ? <>พลังเหลือ <b>{energy}</b> · อีก {left} วินาที</> : 'หมดเวลา รอหมุน!'}</p>
      <div className="buffs">
        {BUFFS.map((b) => (
          <button key={b.k} disabled={left <= 0 || b.cost > energy} onClick={() => { queue.current[b.k] = (queue.current[b.k] ?? 0) + 1; setUsed((u) => u + b.cost); navigator.vibrate?.(30); }}>
            <span>{b.icon}</span>{b.name}<small>{b.cost} แต้ม</small>
          </button>
        ))}
      </div>
      {note && <p className="err" role="alert">{note}</p>}
    </section>
  );
}

function Hint({ no, hint, save }: { no: number | null; hint: string; save: (h: string) => Promise<boolean> }) {
  const [v, setV] = useState(hint), [ok, setOk] = useState(false);
  return (
    <section className="card">
      <label className="field">คำใบ้ของขวัญคุณ (หมายเลข {no})
        <input value={v} maxLength={120} placeholder="เช่น กินไม่ได้ แต่เท่" onChange={(e) => { setV(e.target.value); setOk(false); }} /></label>
      <button className="ghost" disabled={v === hint} onClick={async () => setOk(await save(v))}>{ok ? 'บันทึกแล้ว' : 'บันทึกคำใบ้'}</button>
    </section>
  );
}

function Thanks({ got, send }: { got: NonNullable<Me['got']>; send: (m: string) => Promise<boolean> }) {
  const [v, setV] = useState('');
  return (
    <section className="card gift">
      <p>คุณได้ของขวัญหมายเลข {got.no}</p><h2>จาก {got.giver}</h2>
      {got.thanks ? <blockquote>{got.thanks}</blockquote> : (
        <>
          <label className="field">เขียนขอบคุณ<input value={v} maxLength={200} onChange={(e) => setV(e.target.value)} placeholder="ขอบคุณนะ ชอบมาก!" /></label>
          <button disabled={!v.trim()} onClick={() => send(v)}>ส่งการ์ดขอบคุณ</button>
        </>
      )}
    </section>
  );
}

export function Board({ title, rows }: { title: string; rows: Row[] }) {
  return <div className="board"><h3>{title}</h3>{rows.length ? <ol>{rows.map((r, i) => <li key={i}><span>{r.name}</span><b>{r.points}</b></li>)}</ol> : <p>ยังไม่มีคะแนน</p>}</div>;
}
