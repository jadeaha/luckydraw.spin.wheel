import { strFromU8, unzipSync } from 'fflate';

// อ่านไฟล์ในเบราว์เซอร์เท่านั้น ไม่ส่งไฟล์ออกไปที่ใด
export type Sheet = { name: string; rows: string[][] };
export const cleanText = (s: string) => s.replace(/\s+/g, ' ').trim();

export async function readFile(file: File): Promise<Sheet[]> {
  if (file.size > 10_000_000) throw new Error('ไฟล์ใหญ่เกิน 10 MB');
  const data = new Uint8Array(await file.arrayBuffer());
  if (data[0] === 0xd0 && data[1] === 0xcf) throw new Error('ไฟล์นี้เป็น .xls รุ่นเก่าหรือตั้งรหัสผ่านไว้ เปิดใน Excel แล้วบันทึกเป็น .xlsx ที่ไม่มีรหัสผ่าน');
  const zip = data[0] === 0x50 && data[1] === 0x4b;
  if (!zip && !/\.(csv|txt|tsv)$/i.test(file.name)) throw new Error('ใช้ได้เฉพาะไฟล์ .xlsx และ .csv');
  let sheets: Sheet[];
  try { sheets = zip ? readXlsx(data) : [{ name: 'CSV', rows: readCsv(decode(data)) }]; }
  catch { throw new Error('อ่านไฟล์นี้ไม่ได้ ลองบันทึกเป็น .xlsx ใหม่แล้วเลือกอีกครั้ง'); }
  sheets = sheets.map((s) => ({ ...s, rows: s.rows.map((r) => Array.from(r, (c) => cleanText(c ?? ''))).filter((r) => r.some(Boolean)) })).filter((s) => s.rows.length);
  if (!sheets.length) throw new Error('ไม่พบรายชื่อในไฟล์นี้');
  return sheets;
}

/** Excel ภาษาไทยมักบันทึก CSV เป็น Windows-874 ไม่ใช่ UTF-8 */
function decode(data: Uint8Array) {
  if (data[0] === 0xff && data[1] === 0xfe) return new TextDecoder('utf-16le').decode(data);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(data); } catch { return new TextDecoder('windows-874').decode(data); }
}

function readCsv(text: string) {
  const line = text.slice(0, text.search(/[\r\n]|$/)), sep = [',', ';', '\t'].reduce((a, b) => (line.split(b).length > line.split(a).length ? b : a));
  const rows: string[][] = [[]];
  let cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (c === '"' && !cell) quoted = true;
    else if (c === sep) { rows.at(-1)!.push(cell); cell = ''; }
    else if (c === '\n') { rows.at(-1)!.push(cell); cell = ''; rows.push([]); }
    else if (c !== '\r') cell += c;
  }
  rows.at(-1)!.push(cell);
  return rows;
}

function readXlsx(data: Uint8Array): Sheet[] {
  const files = unzipSync(data, { filter: (f) => /^\/?xl\/(workbook|styles|sharedStrings|_rels\/workbook|worksheets\/[^/]+)\.xml(\.rels)?$/i.test(f.name) });
  const byName = new Map(Object.entries(files).map(([k, v]) => [k.replace(/^\//, '').toLowerCase(), v]));
  const xml = (p: string) => { const f = byName.get(p.toLowerCase()); return f ? new DOMParser().parseFromString(strFromU8(f), 'application/xml') : null; };
  const all = (n: Document | Element | null, tag: string) => (n ? Array.from(n.getElementsByTagNameNS('*', tag)) : []);
  // ข้ามคำอ่าน (rPh) ที่ Excel แนบมากับบางเซลล์
  const words = (n: Element) => all(n, 't').filter((t) => (t.parentNode as Element).localName !== 'rPh').map((t) => t.textContent).join('');

  const strings = all(xml('xl/sharedStrings.xml'), 'si').map(words);
  const styles = xml('xl/styles.xml'), custom = new Map(all(styles, 'numFmt').map((f) => [f.getAttribute('numFmtId'), f.getAttribute('formatCode') ?? '']));
  const formats = all(all(styles, 'cellXfs')[0] ?? null, 'xf').map((x) => custom.get(x.getAttribute('numFmtId')) ?? '');
  const targets = new Map(all(xml('xl/_rels/workbook.xml.rels'), 'Relationship').map((r) => [r.getAttribute('Id'), r.getAttribute('Target') ?? '']));

  return all(xml('xl/workbook.xml'), 'sheet').filter((s) => !/hidden/i.test(s.getAttribute('state') ?? '')).flatMap((s) => {
    const id = Array.from(s.attributes).find((a) => a.localName === 'id' && a.name !== 'id')?.value ?? '', t = targets.get(id) ?? '';
    const doc = xml(t.startsWith('/') ? t.slice(1) : `xl/${t}`);
    if (!doc) return [];
    const rows = all(doc, 'row').map((row) => {
      const out: string[] = [];
      all(row, 'c').forEach((c, i) => {
        const ref = c.getAttribute('r')?.match(/^[A-Z]+/)?.[0], col = ref ? [...ref].reduce((n, x) => n * 26 + x.charCodeAt(0) - 64, 0) - 1 : i;
        const type = c.getAttribute('t'), v = all(c, 'v')[0]?.textContent ?? '';
        out[col] = type === 's' ? strings[+v] ?? '' : type === 'inlineStr' ? words(c) : type === 'e' ? '' : (type && type !== 'n') || !v ? v : number(v, formats[+(c.getAttribute('s') ?? 0)] ?? '');
      });
      return out;
    });
    return [{ name: s.getAttribute('name') ?? '', rows }];
  });
}

/** คงเลข 0 นำหน้าตามรูปแบบเซลล์ เช่น 0000 หรือ 000-000-0000 */
function number(v: string, format: string) {
  const n = Number(v), plain = Number.isInteger(n) ? n.toLocaleString('en-US', { useGrouping: false }) : String(+n.toPrecision(15));
  const f = format.split(';')[0].replace(/\\(.)|"([^"]*)"|\[[^\]]*\]/g, '$1$2');
  if (!/^[0\-\s()]*0[0\-\s()]*$/.test(f) || !Number.isInteger(n) || n < 0) return plain;
  const digits = plain.padStart((f.match(/0/g) ?? []).length, '0');
  let i = digits.length, out = '';
  for (const c of [...f].reverse()) out = (c === '0' ? digits[--i] : c) + out;
  return digits.slice(0, i) + out;
}

const HEAD = /^(ชื่อ|นามสกุล|สกุล$|เบอร์|หมายเลข|รหัส|เลขที่|ลำดับ|ที่$|แผนก|ฝ่าย|ตำแหน่ง|โทร|อีเมล|(first|last|full|nick)?[\s_-]*name\b|surname|no\.?$|id$|(employee|staff|emp)\b|number$|phone|tel\b|dep(t|artment)\b|position$|e-?mail)/i;
const WANT = /^(ชื่อ|นามสกุล|สกุล$|เบอร์|หมายเลข|รหัส|(first|last|full)?[\s_-]*name\b|surname|id$|(employee|staff|emp)\b|number$)/i;

/** หาแถวหัวตาราง แล้วเดาคอลัมน์ที่น่าจะใช้ ผู้ใช้เปลี่ยนเองได้ */
export function readTable(rows: string[][]) {
  const score = rows.slice(0, 10).map((r) => r.filter((c) => HEAD.test(c)).length), best = Math.max(...score), at = best > 0 ? score.indexOf(best) : -1;
  const body = rows.slice(at + 1), width = Math.max(...rows.map((r) => r.length));
  const cols = Array.from({ length: width }, (_, i) => ({ i, name: (at >= 0 && rows[at][i]) || `คอลัมน์ ${i < 26 ? String.fromCharCode(65 + i) : i + 1}` })).filter((c) => body.some((r) => r[c.i]));
  const guess = at >= 0 ? cols.filter((c) => WANT.test(c.name)) : [];
  return { cols, body, picked: (guess.length ? guess : cols.slice(0, 1)).map((c) => c.i) };
}
