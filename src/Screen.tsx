import QRCode from 'qrcode';
import { useEffect, useRef, useState } from 'react';
import { BUFFS, ms, rpc, serverNow, usePoll, useTick, useWakeLock, type Phase, type Result, type Row } from './api';
import logo from './assets/logo-white.png';
import { Board } from './Phone';
import Wheel, { type Seg } from './Wheel';
import { play, playClip, unlock, type Sfx } from './sound';

type State = {
  now: string; title: string; code: string; phase: Phase; settings: { color: string; buff_seconds: number }; online: number; joined: string[] | null;
  gifts_total: number; round: number; current: { name: string; dept: string } | null; proxy: string | null; draw_id: string | null; gift_id: string | null;
  goal: number | null; buff_ends_at: string | null; spin_at: string | null; reveal_at: string | null; wheel: Seg[]; total: number;
  counts: Record<string, number>; top: Row[]; result: Result | null; boards: { buffers: Row[]; loved: Row[] } | null; thanks: { from: string; to: string; message: string }[] | null;
};

const key = new URLSearchParams(location.search).get('k') ?? '';

export default function Screen() {
  useWakeLock();
  const [on, setOn] = useState(false);
  const { data: s, error } = usePoll<State>(key ? () => rpc('screen', { p_key: key }) : null, (d) => (d?.phase === 'buff' || d?.phase === 'spin' ? 500 : 900));
  const [assets, setAssets] = useState<{ logo: string | null; sounds: string[] }>({ logo: null, sounds: [] });
  const wake = s?.phase;
  // โหลดใหม่ตอนเริ่มแต่ละรอบ เผื่อแอดมินเพิ่งเปลี่ยนโลโก้หรือเสียง
  useEffect(() => { if (key && (wake === 'setup' || wake === 'ready')) rpc<typeof assets | null>('assets', { p_key: key }).then((a) => a && setAssets(a), () => {}); }, [wake]);
  if (!key || error?.auth) return <main className="stage center"><h1>เปิดจอใหญ่จากหน้าแอดมิน</h1></main>;
  if (!s) return <main className="stage center"><p>{error?.message ?? 'กำลังเปิดจอ…'}</p></main>;
  const lit = s.phase === 'spin' && s.goal !== null && s.total >= s.goal;
  return (
    <main className={`stage ${lit ? 'magic' : ''}`} style={{ '--accent': s.settings.color } as React.CSSProperties}>
      <header className="marquee">
        <img src={assets.logo ?? logo} alt="" /><h1>{s.title}</h1>
        {s.phase !== 'setup' && s.phase !== 'done' && <span>รอบ {s.round} / {s.gifts_total}</span>}
      </header>
      {s.phase === 'setup' ? <Lobby s={s} /> : s.phase === 'done' ? <Finale s={s} /> : <Game s={s} clips={assets.sounds} />}
      {error && <p className="offline" role="status">สัญญาณขาด กำลังเชื่อมต่อใหม่…</p>}
      {!on && <button className="sound" onClick={async () => { await unlock(); play('boing'); setOn(true); document.documentElement.requestFullscreen?.().catch(() => {}); }}>🔊 กดเพื่อเปิดเสียงและเต็มจอ</button>}
    </main>
  );
}

function Qr({ code }: { code: string }) {
  const [src, setSrc] = useState('');
  useEffect(() => { void QRCode.toDataURL(`${location.origin}/?e=${code}`, { margin: 2, width: 640 }).then(setSrc); }, [code]);
  return src ? <img className="qr" src={src} alt="QR สำหรับเข้าร่วม" /> : null;
}

function Lobby({ s }: { s: State }) {
  return (
    <section className="lobby">
      <div><Qr code={s.code} /><p>{location.host}/?e={s.code}</p></div>
      <div>
        <h2>สแกนเพื่อร่วมสนุก</h2>
        <p className="lead">เลือกชื่อตัวเอง แล้วเตรียมส่งบัฟให้เพื่อน</p>
        <p className="count"><b>{s.online}</b> คนเข้าร่วม · ของขวัญ <b>{s.gifts_total}</b> ชิ้น</p>
        <div className="chips">{s.joined?.map((n) => <span key={n}>{n}</span>)}</div>
      </div>
    </section>
  );
}

function Game({ s, clips }: { s: State; clips: string[] }) {
  useTick(100);
  const left = Math.max(0, Math.ceil((ms(s.buff_ends_at) - serverNow()) / 1000));
  const pct = s.goal ? Math.min(100, (s.total / s.goal) * 100) : 0;
  const level = pct >= 100 ? 'มหัศจรรย์!' : pct >= 50 ? 'ห้องเดือด!' : 'อุ่นเครื่อง';
  const since = s.phase === 'spin' ? serverNow() - ms(s.reveal_at) : -1;
  const showGiver = !!s.result && since > (s.result.hint ? 3500 : 1200);
  const [bits, setBits] = useState<{ id: number; icon: string; x: number; d: number }[]>([]);
  const seen = useRef<{ draw: string | null; counts: Record<string, number> }>({ draw: null, counts: {} }), uid = useRef(0);

  // บัฟใหม่ที่เพิ่มจากรอบถามก่อนหน้า ลอยขึ้นจอและมีเสียง
  useEffect(() => {
    if (seen.current.draw !== s.draw_id) seen.current = { draw: s.draw_id, counts: {} };
    if (s.phase !== 'buff') return;
    const add: typeof bits = [];
    for (const b of BUFFS) {
      const n = (s.counts[b.k] ?? 0) - (seen.current.counts[b.k] ?? 0);
      if (n <= 0) continue;
      play(b.k as Sfx);
      for (let i = 0; i < Math.min(n * (b.k === 'duck' ? 3 : 1), 10); i++) add.push({ id: uid.current++, icon: b.icon, x: 4 + Math.random() * 90, d: Math.random() * 0.6 });
    }
    seen.current.counts = s.counts;
    if (add.length) { setBits((o) => [...o, ...add].slice(-70)); const ids = new Set(add.map((a) => a.id)); setTimeout(() => setBits((o) => o.filter((b) => !ids.has(b.id))), 4000); }
  }, [s]);

  useEffect(() => { if (s.phase === 'ready') play('boing'); if (s.phase === 'buff' && serverNow() < ms(s.buff_ends_at)) play('drum'); }, [s.phase, s.draw_id]);
  useEffect(() => { if (s.result && !showGiver) play('drum'); }, [!!s.result]);
  useEffect(() => {
    if (!showGiver || since > 8000) return;
    play('tada'); if (pct >= 100) play('firework');
    if (clips.length) setTimeout(() => void playClip(clips[Math.floor(Math.random() * clips.length)]), 1600);
  }, [showGiver]);

  return (
    <section className="game">
      <Wheel s={s} turbo={(s.counts.turbo ?? 0) > 0} ducks={(s.counts.duck ?? 0) > 0} />
      <aside>
        {s.result ? (
          <div className="reveal" key={s.draw_id}>
            <p>ของขวัญหมายเลข</p><strong>{s.result.no}</strong>
            {s.result.hint && <p className="hint">“{s.result.hint}”</p>}
            {showGiver ? <div className="giver"><p>{s.result.receiver} ได้ของขวัญจาก</p><h2>{s.result.giver}</h2>{s.result.buffers > 0 && <p>รับบัฟ {s.result.buff} แต้ม จากเพื่อน {s.result.buffers} คน</p>}</div> : <p className="who">ของใครกันนะ…</p>}
          </div>
        ) : (
          <>
            <p className="label">{s.phase === 'ready' ? 'คิวต่อไป' : 'ผู้ท้าชิง'}</p>
            <h2 className="player" key={s.current?.name}>{s.current?.name}</h2>
            <p className="dept">{s.proxy ? `${s.proxy} หมุนแทนเพื่อนที่ไม่ได้มา` : s.current?.dept}</p>
            {s.phase !== 'ready' && (
              <div className={`meter ${pct >= 100 ? 'full' : ''}`}>
                <div className="meter-top"><b>{level}</b><span>{s.total} / {s.goal}</span></div>
                <div className="track"><i style={{ width: `${pct}%` }} /></div>
                <ol>{s.top.map((t) => <li key={t.name}><span>{t.name}</span><b>+{t.points}</b></li>)}</ol>
              </div>
            )}
            {s.phase === 'buff' && <p className="timer">{left > 0 ? <>ส่งบัฟอีก <b>{left}</b></> : `${s.proxy ?? s.current?.name} กดหมุนได้เลย!`}</p>}
            {s.phase === 'ready' && <p className="timer">รอแอดมินอนุมัติ</p>}
          </>
        )}
        <div className="mini"><Qr code={s.code} /><span>สแกนเพื่อส่งบัฟ</span></div>
      </aside>
      <div className="bits" aria-hidden>{bits.map((b) => <span key={b.id} style={{ left: `${b.x}%`, animationDelay: `${b.d}s` }}>{b.icon}</span>)}</div>
      {showGiver && since < 12000 && <Confetti big={pct >= 100} key={s.draw_id} />}
    </section>
  );
}

export function Confetti({ big }: { big: boolean }) {
  const [bits] = useState(() => Array.from({ length: big ? 130 : 60 }, () => ({ l: Math.random() * 100, d: Math.random() * 1.6, t: 2.6 + Math.random() * 2.4, r: Math.random() * 720 - 360, c: ['#f4b942', '#eef3ff', '#5a8df0', '#8fc1f2', '#f08a5d'][Math.floor(Math.random() * 5)] })));
  return <div className="confetti" aria-hidden>{bits.map((b, i) => <i key={i} style={{ left: `${b.l}%`, background: b.c, animationDelay: `${b.d}s`, animationDuration: `${b.t}s`, '--r': `${b.r}deg` } as React.CSSProperties} />)}</div>;
}

function Finale({ s }: { s: State }) {
  useEffect(() => { play('tada'); play('firework'); }, []);
  return (
    <section className="finale">
      <Confetti big />
      <h2>ครบทุกชิ้นแล้ว ขอบคุณทุกคน!</h2>
      <div className="boards"><Board title="👑 ราชาบัฟ" rows={s.boards?.buffers ?? []} /><Board title="💛 ขวัญใจมหาชน" rows={s.boards?.loved ?? []} /></div>
      <div className="thanks">{s.thanks?.map((t, i) => <figure key={i}><blockquote>{t.message}</blockquote><figcaption>{t.from} ถึง {t.to}</figcaption></figure>)}</div>
    </section>
  );
}
