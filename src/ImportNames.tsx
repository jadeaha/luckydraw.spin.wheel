import { useEffect, useRef, useState, type DragEvent } from 'react';
import { cleanText, readFile, readTable, type Sheet } from './importFile';

export function ImportNames({ max, close, onImport }: { max: number; close: () => void; onImport: (list: string[], add: boolean, unique: boolean) => void }) {
  const box = useRef<HTMLDialogElement>(null), pick = useRef<HTMLInputElement>(null);
  useEffect(() => { const d = box.current!; if (!d.open) d.showModal(); }, []);
  const [tab, setTab] = useState<'file' | 'text'>('file'), [paste, setPaste] = useState(''), [unique, setUnique] = useState(true);
  const [file, setFile] = useState<{ name: string; sheets: Sheet[]; at: number } | null>(null), [picked, setPicked] = useState<number[]>([]), [err, setErr] = useState('');

  const show = (name: string, sheets: Sheet[], at: number) => { setFile({ name, sheets, at }); setPicked(readTable(sheets[at].rows).picked); };
  const open = async (f?: File) => {
    if (!f) return;
    setErr('');
    try { show(f.name, await readFile(f), 0); } catch (e) { setFile(null); setErr((e as Error).message); }
  };
  const drop = (e: DragEvent) => { e.preventDefault(); if (tab === 'file') void open(e.dataTransfer.files[0]); };

  const table = file && readTable(file.sheets[file.at].rows);
  const raw = (tab === 'text' ? paste.split(/\r?\n/).map(cleanText) : table ? table.body.map((r) => table.cols.filter((c) => picked.includes(c.i)).map((c) => r[c.i]).filter(Boolean).join(' ')) : [])
    .map((x) => x.slice(0, 60)).filter(Boolean);
  const once = [...new Set(raw)], dup = raw.length - once.length, list = unique ? once : raw, ready = tab === 'text' || !!file;
  const send = (add: boolean) => { onImport(list, add, unique); box.current!.close(); };

  return (
    <dialog ref={box} className="import" onClose={close} onDragOver={(e) => e.preventDefault()} onDrop={drop} aria-labelledby="imp">
      <div className="row"><h2 id="imp">นำเข้ารายชื่อ</h2><button className="light" onClick={() => box.current!.close()}>ปิด</button></div>
      <div className="tabs">
        <button aria-pressed={tab === 'file'} onClick={() => setTab('file')}>ไฟล์ Excel</button>
        <button aria-pressed={tab === 'text'} onClick={() => setTab('text')}>วางข้อความ</button>
      </div>
      {tab === 'file' ? <>
        <div className="drop">
          <div>{file ? <><strong>{file.name}</strong><span>พบ {table!.body.length} แถว</span></> : <><strong>เลือกไฟล์ .xlsx หรือ .csv</strong><span>หรือลากไฟล์มาวางตรงนี้</span></>}</div>
          <button className={file ? 'light' : 'gold'} onClick={() => pick.current!.click()}>{file ? 'เปลี่ยนไฟล์' : 'เลือกไฟล์'}</button>
          <input ref={pick} hidden type="file" accept=".xlsx,.csv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => { void open(e.target.files?.[0]); e.target.value = ''; }} />
        </div>
        {err && <p className="err" role="alert">{err}</p>}
        {file && file.sheets.length > 1 && <label className="field">แผ่นงาน<select value={file.at} onChange={(e) => show(file.name, file.sheets, +e.target.value)}>{file.sheets.map((s, i) => <option key={i} value={i}>{s.name}</option>)}</select></label>}
        {table && <fieldset className="cols"><legend>แสดงอะไรบนวงล้อ</legend>
          {table.cols.map((c) => <label key={c.i}><input type="checkbox" checked={picked.includes(c.i)} onChange={() => setPicked((p) => (p.includes(c.i) ? p.filter((x) => x !== c.i) : [...p, c.i]))} />{c.name}</label>)}
        </fieldset>}
      </> : <label className="field">ชื่อหรือเบอร์ บรรทัดละ 1 รายการ<textarea rows={7} value={paste} onChange={(e) => setPaste(e.target.value)} /></label>}
      {ready && <div>
        {list.length > max && <p className="err">วงล้อใส่ได้ไม่เกิน {max} รายการ ส่วนที่เกินจะไม่ถูกนำเข้า</p>}
        <h3>ตัวอย่างก่อนนำเข้า</h3>
        {list.length > 0 && <ol className="preview">{list.slice(0, 5).map((x, i) => <li key={i}>{x}</li>)}</ol>}
        <p className="note">{!list.length ? 'ยังไม่มีรายการ' : list.length > 5 ? `และอีก ${list.length - 5} รายการ` : `ทั้งหมด ${list.length} รายการ`}</p>
      </div>}
      {dup > 0 && <label className="check"><input type="checkbox" checked={unique} onChange={() => setUnique(!unique)} />ตัดรายการซ้ำออก {dup} รายการ</label>}
      {ready && <div className="actions"><button className="gold" disabled={!list.length} onClick={() => send(false)}>แทนที่รายชื่อเดิม ({Math.min(list.length, max)})</button><button className="light" disabled={!list.length} onClick={() => send(true)}>เพิ่มต่อท้าย</button></div>}
    </dialog>
  );
}

export function NewRound({ count, hasHistory, close, onClear }: { count: number; hasHistory: boolean; close: () => void; onClear: (history: boolean) => void }) {
  const box = useRef<HTMLDialogElement>(null), [wipe, setWipe] = useState(false);
  useEffect(() => { const d = box.current!; if (!d.open) d.showModal(); }, []);
  return (
    <dialog ref={box} className="import" onClose={close} aria-labelledby="new">
      <h2 id="new">เริ่มรอบใหม่?</h2>
      <p>{count ? `รายชื่อทั้ง ${count} รายการจะถูกล้าง แล้วใส่รายชื่อชุดใหม่ได้เลย` : 'เริ่มใส่รายชื่อชุดใหม่ได้เลย'}</p>
      {hasHistory && <label className="check"><input type="checkbox" checked={wipe} onChange={() => setWipe(!wipe)} />ล้างประวัติผู้โชคดีด้วย</label>}
      <div className="actions"><button className="gold" onClick={() => { onClear(wipe); box.current!.close(); }}>ล้างและเริ่มใหม่</button><button className="light" onClick={() => box.current!.close()}>ยกเลิก</button></div>
    </dialog>
  );
}
