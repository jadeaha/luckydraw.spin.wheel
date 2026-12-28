import { useEffect, useRef, useState } from 'react';
import { ApiError, ms, rpc, serverNow, store, usePoll, useTick, type Phase, type Result } from './api';
import logo from './assets/logo-white.png';

type Person = { id: string; name: string; dept: string; gives: boolean; present: boolean; linked: boolean; online: boolean; no: number | null; hint: string | null; drawn: boolean };
type Draw = { round: number; receiver: string; receiver_dept: string; present: boolean; no: number; giver: string; proxy: string | null; at: string; buff: number; thanks: string | null };
type Settings = { buff_seconds: number; spin_seconds: number; wheel_label: 'number' | 'name'; allow_walkin: boolean; color: string };
type State = {
  now: string; title: string; code: string; screen_key: string; settings: Settings; has_logo: boolean; phase: Phase; current_id: string | null; proxy_id: string | null;
  buff_ends_at: string | null; reveal_at: string | null; goal: number | null; total: number; result: Result | null; sounds: { slot: number; label: string }[]; people: Person[]; draws: Draw[];
};
type Act = (action: string, p?: object) => Promise<boolean>;

export default function Admin() {
  const [token, setToken] = useState(() => store.get('ld_admin'));
  const save = (t: string | null) => { store.set('ld_admin', t); setToken(t); };
  return token ? <Panel key={token} token={token} leave={() => save(null)} /> : <Login done={save} />;
}

function Login({ done }: { done: (t: string) => void }) {
  const [code, setCode] = useState(new URLSearchParams(location.search).get('e') ?? ''), [pass, setPass] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  return (
    <main className="admin login">
      <form onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setErr('');
        try { const t = await rpc<string | null>('login', { p_code: code, p_passcode: pass }); t ? done(t) : setErr('รหัสงานหรือรหัสผ่านไม่ถูกต้อง'); } catch (x) { setErr((x as Error).message); }
        setBusy(false);
      }}>
        <img className="brand" src={logo} alt="AWAY Bangkok Riverside Kene" /><h1>แอดมินวงล้อ</h1>
        <label className="field">รหัสงาน<input value={code} onChange={(e) => setCode(e.target.value)} autoCapitalize="characters" required /></label>
        <label className="field">รหัสผ่าน<input type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="current-password" required /></label>
        {err && <p className="err" role="alert">{err}</p>}
        <button className="primary" disabled={busy}>เข้าสู่ระบบ</button>
      </form>
    </main>
  );
}

const TABS = { run: 'ควบคุมงาน', people: 'รายชื่อ', setup: 'ตั้งค่า', result: 'ผลการจับ' };

function Panel({ token, leave }: { token: string; leave: () => void }) {
  const { data: s, error, apply } = usePoll<State>(() => rpc('admin', { p_token: token }), () => 1500);
  const [tab, setTab] = useState<keyof typeof TABS>('run');
  const [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { if (error?.auth) leave(); }, [error]);
  const act: Act = async (action, p = {}) => {
    setBusy(true); setMsg('');
    try { apply(await rpc<State>('admin', { p_token: token, p_action: action, p })); return true; }
    catch (e) { setMsg((e as ApiError).message); return false; }
    finally { setBusy(false); }
  };
  if (!s) return <main className="admin"><p>{error?.message ?? 'กำลังโหลด…'}</p></main>;
  return (
    <main className="admin">
      <header>
        <img className="brand" src={logo} alt="AWAY Bangkok Riverside Kene" /><div className="title"><h1>{s.title}</h1><p>รหัสงาน <b>{s.code}</b> · ออนไลน์ {s.people.filter((p) => p.online).length} คน</p></div>
        <div className="row"><a className="btn" href={`/screen?k=${s.screen_key}`} target="_blank" rel="noreferrer">เปิดจอใหญ่</a><a className="btn" href="/quick" target="_blank" rel="noreferrer">โหมดสุ่มเร็ว</a>
          <button onClick={async () => { await act('logout'); leave(); }}>ออกจากระบบ</button></div>
      </header>
      <nav>{Object.entries(TABS).map(([k, v]) => <button key={k} aria-current={tab === k} onClick={() => setTab(k as keyof typeof TABS)}>{v}</button>)}</nav>
      {(msg || error) && <p className="err" role="alert">{msg || error?.message}</p>}
      {tab === 'run' && <Run s={s} act={act} busy={busy} />}
      {tab === 'people' && <People s={s} act={act} busy={busy} />}
      {tab === 'setup' && <Setup s={s} act={act} busy={busy} />}
      {tab === 'result' && <Results s={s} />}
    </main>
  );
}

function Run({ s, act, busy }: { s: State; act: Act; busy: boolean }) {
  useTick();
  const cur = s.people.find((p) => p.id === s.current_id), proxy = s.people.find((p) => p.id === s.proxy_id);
  const givers = s.people.filter((p) => p.gives), left = Math.max(0, Math.ceil((ms(s.buff_ends_at) - serverNow()) / 1000));
  const waiting = givers.filter((p) => !p.drawn && p.id !== s.current_id);
  const undo = s.draws.length > 0 && <button className="danger" disabled={busy} onClick={() => confirm(`ย้อนผลล่าสุดของ ${s.draws.at(-1)!.receiver} แล้วให้หมุนใหม่?`) && act('undo')}>ย้อนผลล่าสุด</button>;
  return (
    <section className="panel run">
      {s.phase === 'setup' && <>
        <h2>ก่อนเริ่มงาน</h2>
        <ul><li>รายชื่อ {s.people.length} คน ส่งของขวัญ {givers.length} ชิ้น</li><li>เข้าร่วมด้วยมือถือแล้ว {s.people.filter((p) => p.linked).length} คน</li><li>คนส่งของที่ยังไม่มา {givers.filter((p) => !p.present).length} คน (จะมีตัวแทนหมุนให้)</li></ul>
        <button className="primary" disabled={busy || givers.length < 2} onClick={() => confirm('เริ่มจับของขวัญ? หลังเริ่มจะเปลี่ยนคนที่ส่งของขวัญไม่ได้') && act('start')}>เริ่มจับของขวัญ</button>
      </>}
      {s.phase === 'ready' && cur && <>
        <p>คิวต่อไป</p><h2>{cur.name}</h2><p>{cur.present ? (cur.linked ? 'อยู่ในห้อง กดหมุนเองจากมือถือ' : 'อยู่ในห้องแต่ไม่ได้สแกน QR แอดมินกดหมุนให้') : 'ไม่ได้มางาน ระบบจะสุ่มตัวแทนหมุนให้'}</p>
        <button className="primary" disabled={busy} onClick={() => act('approve')}>อนุมัติให้หมุน</button>
        <div className="row"><button disabled={busy || !waiting.length} onClick={() => act('pick')}>สุ่มคนอื่น</button>
          <select value="" aria-label="เลือกคนหมุน" onChange={(e) => act('pick', { id: e.target.value })}><option value="" disabled>เลือกคนเอง…</option>{waiting.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          <button disabled={busy} onClick={() => act('update', { id: cur.id, present: !cur.present })}>{cur.present ? 'ทำเครื่องหมายว่าไม่อยู่' : 'ทำเครื่องหมายว่ามาแล้ว'}</button>{undo}</div>
      </>}
      {s.phase === 'buff' && cur && <>
        <p>{left > 0 ? `เปิดรับบัฟอีก ${left} วินาที` : 'หมดเวลาบัฟ รอกดหมุน'}</p><h2>{cur.name}</h2>
        <p>{proxy ? `ตัวแทนหมุน: ${proxy.name}` : cur.linked && cur.present ? 'หมุนเองจากมือถือ' : 'แอดมินกดหมุนให้'} · บัฟ {s.total} / {s.goal}</p>
        <button className="primary" disabled={busy || left > 0} onClick={() => act('spin')}>หมุนแทน</button>
        <div className="row"><button disabled={busy} onClick={() => act('proxy')}>{proxy ? 'สุ่มตัวแทนใหม่' : 'สุ่มตัวแทนหมุน'}</button><button disabled={busy} onClick={() => act('cancel')}>ยกเลิกรอบนี้</button></div>
      </>}
      {s.phase === 'spin' && (s.result ? <>
        <p>{s.result.receiver} ได้ของขวัญหมายเลข {s.result.no}</p><h2>จาก {s.result.giver}</h2>
        <button className="primary" disabled={busy} onClick={() => act('next')}>{waiting.length ? 'คนต่อไป' : 'จบงาน แสดงสรุป'}</button><div className="row">{undo}</div>
      </> : <h2>วงล้อกำลังหมุน…</h2>)}
      {s.phase === 'done' && <><h2>จับครบทุกชิ้นแล้ว 🎉</h2><p>ดูและดาวน์โหลดสรุปได้ที่แท็บผลการจับ</p><div className="row">{undo}</div></>}
      <p className="muted">จับแล้ว {s.draws.length} จาก {givers.length} ชิ้น</p>
    </section>
  );
}

/** วางจาก Excel ได้: ชื่อ | แผนก | ส่งของขวัญ | คำใบ้ */
export function parseRows(text: string) {
  return text.split(/\r?\n/).map((l) => l.split(l.includes('\t') ? '\t' : ',').map((c) => c.trim().replace(/^"|"$/g, '')))
    .filter((c, i) => c[0] && !(i === 0 && /^(ชื่อ|name)/i.test(c[0]) && /แผนก|dept/i.test(c[1] ?? '')))
    .map((c) => ({ name: c[0], dept: c[1] ?? '', gives: !/^(ไม่|no|n|0|false|x)/i.test(c[2] ?? ''), hint: c[3] ?? '' }));
}

function People({ s, act, busy }: { s: State; act: Act; busy: boolean }) {
  const [text, setText] = useState(''), [q, setQ] = useState('');
  const rows = parseRows(text), early = s.phase === 'setup';
  const list = s.people.filter((p) => (p.name + p.dept + (p.no ?? '')).toLowerCase().includes(q.toLowerCase()));
  return (
    <section className="panel">
      {early && <details open={!s.people.length}>
        <summary>นำเข้ารายชื่อ</summary>
        <p>คัดลอกจาก Excel หรือ Google Sheets มาวาง เรียงคอลัมน์ <b>ชื่อ, แผนก, ส่งของขวัญ (ใช่/ไม่), คำใบ้</b> ใส่แค่ชื่อก็ได้ ชื่อที่มีอยู่แล้วจะถูกอัปเดต</p>
        <textarea rows={7} value={text} onChange={(e) => setText(e.target.value)} placeholder={'สมชาย ใจดี\tแผนกต้อนรับ\tใช่\nสมหญิง แสนสุข\tแม่บ้าน\tใช่'} />
        <div className="row"><button className="primary" disabled={busy || !rows.length} onClick={async () => { if (await act('import', { rows })) setText(''); }}>นำเข้า {rows.length} ชื่อ</button>
          <label className="btn">เลือกไฟล์ CSV<input hidden type="file" accept=".csv,.txt,text/csv" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setText((await f.text()).replace(/^\uFEFF/, '')); e.target.value = ''; }} /></label></div>
      </details>}
      <label className="field">ค้นหา<input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ชื่อ แผนก หรือหมายเลข" /></label>
      <div className="scroll"><table>
        <thead><tr><th>หมายเลข</th><th>ชื่อ</th><th>แผนก</th><th>ส่งของ</th><th>มางาน</th><th>มือถือ</th><th>คำใบ้</th><th /></tr></thead>
        <tbody>{list.map((p) => (
          <tr key={p.id} className={p.drawn ? 'drawn' : ''}>
            <td>{p.no !== null && <input key={p.no} className="no" type="number" min={1} defaultValue={p.no} aria-label={`หมายเลขของ ${p.name}`} onBlur={async (e) => { const el = e.target; if (+el.value !== p.no && !(+el.value > 0 && await act('update', { id: p.id, no: +el.value }))) el.value = String(p.no); }} />}</td>
            <td>{p.name}{p.drawn && <small> ได้ของแล้ว</small>}</td><td>{p.dept}</td>
            <td><input type="checkbox" checked={p.gives} disabled={!early || busy} aria-label={`${p.name} ส่งของขวัญ`} onChange={() => act('update', { id: p.id, gives: !p.gives })} /></td>
            <td><input type="checkbox" checked={p.present} disabled={busy} aria-label={`${p.name} มางาน`} onChange={() => act('update', { id: p.id, present: !p.present })} /></td>
            <td>{p.linked ? <button className="small" disabled={busy} title="ใช้เมื่อเปลี่ยนเครื่องหรือเลือกชื่อผิด" onClick={() => confirm(`ปลดมือถือของ ${p.name}?`) && act('update', { id: p.id, unlink: true })}>{p.online ? '🟢' : '⚪'} ปลดเครื่อง</button> : '–'}</td>
            <td>{p.hint}</td>
            <td>{early && <button className="small danger" disabled={busy} aria-label={`ลบ ${p.name}`} onClick={() => confirm(`ลบ ${p.name}?`) && act('remove', { id: p.id })}>ลบ</button>}</td>
          </tr>))}</tbody>
      </table></div>
      {!s.people.length && <p className="muted">ยังไม่มีรายชื่อ</p>}
    </section>
  );
}

const toData = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = no; r.readAsDataURL(b); });

function Setup({ s, act, busy }: { s: State; act: Act; busy: boolean }) {
  const [f, setF] = useState({ title: s.title, ...s.settings }), [ok, setOk] = useState(''), [pass, setPass] = useState('');
  const done = async (label: string, p: Promise<boolean>) => { setOk(''); if (await p) setOk(label); };
  return (
    <section className="panel">
      <h2>หน้าตาและจังหวะ</h2>
      <div className="grid">
        <label className="field">ชื่องาน<input value={f.title} maxLength={80} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
        <label className="field">สีหลัก<input type="color" value={f.color} onChange={(e) => setF({ ...f, color: e.target.value })} /></label>
        <label className="field">เวลาส่งบัฟ (วินาที)<input type="number" min={3} max={60} value={f.buff_seconds} onChange={(e) => setF({ ...f, buff_seconds: +e.target.value })} /></label>
        <label className="field">เวลาหมุน (วินาที)<input type="number" min={3} max={20} value={f.spin_seconds} onChange={(e) => setF({ ...f, spin_seconds: +e.target.value })} /></label>
        <label className="field">บนวงล้อแสดง<select value={f.wheel_label} onChange={(e) => setF({ ...f, wheel_label: e.target.value as Settings['wheel_label'] })}><option value="number">หมายเลขของขวัญ</option><option value="name">ชื่อคนส่งของขวัญ</option></select></label>
        <label className="check"><input type="checkbox" checked={f.allow_walkin} onChange={(e) => setF({ ...f, allow_walkin: e.target.checked })} />คนที่ไม่มีในรายชื่อกรอกชื่อเข้าร่วมเองได้</label>
      </div>
      <div className="row"><button className="primary" disabled={busy} onClick={() => done('บันทึกแล้ว', act('settings', f))}>บันทึก</button>
        <button disabled={busy} onClick={() => setF({ ...f, buff_seconds: 7, spin_seconds: 5 })}>ใช้โหมดเร็ว</button>
        <label className="btn">{s.has_logo ? 'เปลี่ยนโลโก้' : 'ใส่โลโก้'}<input hidden type="file" accept="image/png,image/jpeg,image/webp" onChange={async (e) => { const x = e.target.files?.[0]; e.target.value = ''; if (x) await done('บันทึกโลโก้แล้ว', act('settings', { logo: await toData(x) })); }} /></label>
        {s.has_logo && <button disabled={busy} onClick={() => act('settings', { logo: '' })}>เอาโลโก้ออก</button>}<span role="status">{ok}</span></div>
      <h2>เสียงพากย์ตอนประกาศผล</h2>
      <p>อัดหรือเลือกไฟล์ได้ 6 เสียง ระบบสุ่มเปิดครั้งละ 1 เสียง กรุณาขออนุญาตเจ้าของเสียงก่อน</p>
      <div className="sounds">{[1, 2, 3, 4, 5, 6].map((n) => <Clip key={n} slot={n} label={s.sounds.find((x) => x.slot === n)?.label} act={act} busy={busy} />)}</div>
      <h2>ซ้อมและรหัสผ่าน</h2>
      <div className="row">
        <button className="danger" disabled={busy} onClick={() => confirm('ล้างผลการจับ บัฟ และการ์ดขอบคุณทั้งหมด? รายชื่อยังอยู่') && done('ล้างผลแล้ว', act('reset'))}>ล้างผลซ้อม</button>
        <button className="danger" disabled={busy} onClick={() => confirm('ล้างผลทั้งหมด และให้ทุกคนสแกน QR ใหม่?') && done('ล้างผลและมือถือแล้ว', act('reset', { devices: true }))}>ล้างผลและมือถือทุกเครื่อง</button>
      </div>
      <form className="row" onSubmit={(e) => { e.preventDefault(); void done('เปลี่ยนรหัสผ่านแล้ว', act('passcode', { passcode: pass })); setPass(''); }}>
        <input type="password" autoComplete="new-password" minLength={10} maxLength={72} required placeholder="รหัสผ่านใหม่ อย่างน้อย 10 ตัว" aria-label="รหัสผ่านใหม่" value={pass} onChange={(e) => setPass(e.target.value)} /><button disabled={busy}>เปลี่ยนรหัสผ่าน</button>
      </form>
    </section>
  );
}

function Clip({ slot, label, act, busy }: { slot: number; label?: string; act: Act; busy: boolean }) {
  const [rec, setRec] = useState<MediaRecorder | null>(null), [err, setErr] = useState('');
  const stop = useRef(0);
  const save = async (b: Blob, name: string) => {
    if (b.size > 500_000) return setErr('ไฟล์ใหญ่เกิน 500 KB');
    const data = await toData(b);
    if (!data.startsWith('data:audio/')) return setErr('ต้องเป็นไฟล์เสียง');
    setErr(''); await act('sound', { slot, label: name, data });
  };
  const start = async () => {
    try {
      const st = await navigator.mediaDevices.getUserMedia({ audio: true }), r = new MediaRecorder(st, { audioBitsPerSecond: 64000 }), parts: Blob[] = [];
      r.ondataavailable = (e) => parts.push(e.data);
      r.onstop = () => { clearTimeout(stop.current); st.getTracks().forEach((t) => t.stop()); setRec(null); void save(new Blob(parts, { type: r.mimeType.split(';')[0].replace('video/', 'audio/') }), 'อัดเสียง'); };
      r.start(); setRec(r); setErr(''); stop.current = window.setTimeout(() => r.state === 'recording' && r.stop(), 8000);
    } catch { setErr('ใช้ไมโครโฟนไม่ได้'); }
  };
  return (
    <div className="clip"><b>เสียง {slot}</b><span>{label ?? 'ว่าง'}</span>
      <button className="small" disabled={busy && !rec} onClick={() => (rec ? rec.stop() : start())}>{rec ? '⏹ หยุด (ไม่เกิน 8 วิ)' : '🎙 อัด'}</button>
      <label className="btn small">ไฟล์<input hidden type="file" accept="audio/*" onChange={(e) => { const x = e.target.files?.[0]; e.target.value = ''; if (x) void save(x, x.name); }} /></label>
      {label !== undefined && <button className="small danger" disabled={busy} onClick={() => act('sound', { slot, data: '' })}>ลบ</button>}
      {err && <small className="err">{err}</small>}</div>
  );
}

function Results({ s }: { s: State }) {
  const save = () => {
    // เครื่องหมาย ' กันไม่ให้ Excel ตีความข้อความที่พนักงานพิมพ์เป็นสูตร
    const cell = (v: unknown) => `"${String(v ?? '').replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
    const rows = [['รอบ', 'ผู้รับ', 'แผนก', 'หมายเลขของขวัญ', 'จาก', 'ตัวแทนหมุน', 'มางาน', 'บัฟ', 'ข้อความขอบคุณ'], ...s.draws.map((d) => [d.round, d.receiver, d.receiver_dept, d.no, d.giver, d.proxy, d.present ? 'มา' : 'ไม่ได้มา', d.buff, d.thanks])];
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }));
    a.download = 'ผลแลกของขวัญ.csv'; a.click(); URL.revokeObjectURL(a.href);
  };
  const send = s.draws.filter((d) => !d.present).length;
  return (
    <section className="panel">
      <div className="row"><button className="primary" disabled={!s.draws.length} onClick={save}>ดาวน์โหลดสรุป (เปิดด้วย Excel)</button>{send > 0 && <span>ต้องส่งของตามให้คนที่ไม่ได้มา {send} คน</span>}</div>
      <div className="scroll"><table>
        <thead><tr><th>รอบ</th><th>ผู้รับ</th><th>หมายเลข</th><th>จาก</th><th>ตัวแทนหมุน</th><th>บัฟ</th><th>ขอบคุณ</th></tr></thead>
        <tbody>{s.draws.map((d) => <tr key={d.round}><td>{d.round}</td><td>{d.receiver}{!d.present && <small> ไม่ได้มา</small>}</td><td>{d.no}</td><td>{d.giver}</td><td>{d.proxy}</td><td>{d.buff}</td><td>{d.thanks}</td></tr>)}</tbody>
      </table></div>
      {!s.draws.length && <p className="muted">ยังไม่มีผลการจับ</p>}
    </section>
  );
}
