import { useState } from 'react';
import { store } from './api';
import logo from './assets/logo-white.png';
import Wheel, { type WheelState } from './Wheel';

const demo: WheelState = {
  phase: 'ready', settings: { color: '#2f55b8' }, draw_id: null, gift_id: null, goal: null, total: 0, spin_at: null, reveal_at: null, result: null,
  wheel: Array.from({ length: 8 }, (_, i) => ({ id: String(i), label: String(i + 1) })),
};

export default function Landing() {
  const [code, setCode] = useState(store.get('ld_code') ?? '');
  return (
    <main className="landing">
      <div className="landing-copy">
        <img className="brand" src={logo} alt="AWAY Bangkok Riverside Kene" />
        <h1>วงล้อแลกของขวัญ</h1>
        <p>หมุนลุ้นของขวัญจากเพื่อนร่วมงาน แล้วช่วยกันส่งบัฟจากมือถือ</p>
        <form className="join" onSubmit={(e) => { e.preventDefault(); location.href = `/?e=${encodeURIComponent(code.trim().toUpperCase())}`; }}>
          <label className="field">รหัสงาน<input value={code} onChange={(e) => setCode(e.target.value)} maxLength={12} autoCapitalize="characters" autoComplete="off" placeholder="ดูจากจอใหญ่" required /></label>
          <button className="gold">เข้าร่วมงาน</button>
        </form>
        <a className="btn outline" href="/quick">สุ่มชื่อแบบเร็ว</a>
        <a className="quiet" href="/admin">สำหรับแอดมิน</a>
      </div>
      <Wheel s={demo} turbo={false} ducks={false} />
    </main>
  );
}
