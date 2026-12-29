import { useEffect, useRef, useState } from 'react';
import { LOOKS, SPINS, TIMES, WINS, shrink, type Conf } from './looks';
import { hush, preview, unlock } from './sound';

const pie = (p: string[]) => `conic-gradient(${p.map((c, i) => `${c} ${(i * 100) / p.length}% ${((i + 1) * 100) / p.length}%`).join()})`;
export function Settings({ conf, set, close }: { conf: Conf; set: (c: Conf) => void; close: () => void }) {
  const box = useRef<HTMLDialogElement>(null), pick = useRef<HTMLInputElement>(null), [err, setErr] = useState('');
  useEffect(() => { const d = box.current!; if (!d.open) d.showModal(); return hush; }, []);
  const hear = (k: string) => void unlock().then(() => preview(k as never));
  const load = async (f?: File) => { if (!f) return; setErr(''); try { set({ ...conf, img: await shrink(f), look: 'img' }); } catch { setErr('เปิดรูปนี้ไม่ได้ ลองใช้ไฟล์ .jpg หรือ .png'); } };
  return (
    <dialog ref={box} className="import set" onClose={close} aria-labelledby="set">
      <div className="row"><h2 id="set">ปรับแต่ง</h2><button className="light" onClick={() => box.current!.close()}>เสร็จแล้ว</button></div>
      <section><h3>หมุน 1 ครั้งใช้เวลา</h3><div className="pick">{TIMES.map((t) => <button key={t} aria-pressed={conf.time === t} onClick={() => set({ ...conf, time: t })}>{t} วินาที</button>)}</div></section>
      <section><h3>แบบวงล้อ</h3><div className="looks">
        {Object.entries(LOOKS).map(([k, v]) => <button key={k} aria-pressed={conf.look === k} onClick={() => set({ ...conf, look: k })}><i style={{ background: pie(v.look.pal), borderColor: v.look.base }} />{v.name}</button>)}
        <button aria-pressed={conf.look === 'img'} onClick={() => (conf.img && conf.look !== 'img' ? set({ ...conf, look: 'img' }) : pick.current!.click())}><i className="pic" style={conf.img ? { backgroundImage: `url(${conf.img})` } : {}}>{!conf.img && '+'}</i>{conf.img ? 'รูปของคุณ' : 'ใส่รูปเอง'}</button>
      </div>
        {conf.look === 'img' && <div className="row"><p className="note">ชื่อจะแสดงทับบนรูป</p><button className="light" onClick={() => pick.current!.click()}>เปลี่ยนรูป</button></div>}
        {err && <p className="err" role="alert">{err}</p>}
        <input ref={pick} hidden type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ''; }} />
      </section>
      <section><h3>เสียงขณะหมุน <small>กดเพื่อฟัง</small></h3><div className="pick">{Object.entries(SPINS).map(([k, n]) => <button key={k} aria-pressed={conf.spin === k} onClick={() => { set({ ...conf, spin: k as Conf['spin'] }); hear(k); }}>{n}</button>)}</div></section>
      <section><h3>เสียงแสดงความยินดี <small>กดเพื่อฟัง</small></h3><div className="pick">{Object.entries(WINS).map(([k, n]) => <button key={k} aria-pressed={conf.win === k} onClick={() => { set({ ...conf, win: k as Conf['win'] }); hear(k); }}>{n}</button>)}</div></section>
    </dialog>
  );
}
