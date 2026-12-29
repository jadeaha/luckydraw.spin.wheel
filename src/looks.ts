export type Look = { base: string; pal: string[]; img?: HTMLImageElement | null };
export const LOOKS: Record<string, { name: string; look: Look }> = {
  away: { name: 'น้ำเงิน AWAY', look: { base: '#2f55b8', pal: ['#2f55b8', '#f4b942', '#1b2c66', '#8fc1f2', '#1f7f8c', '#eef3ff', '#5b6fd6', '#f08a5d'] } },
  gold: { name: 'ทองหรู', look: { base: '#a8752a', pal: ['#f4b942', '#1c1a2b', '#c98a1b', '#fff3cf'] } },
  candy: { name: 'สายไหม', look: { base: '#f07fae', pal: ['#ffb3d3', '#fff3b8', '#aee1ff', '#d3bfff', '#bdf0c8', '#ffd0a8'] } },
  fair: { name: 'งานวัด', look: { base: '#c4252e', pal: ['#e23b3b', '#fff4dc', '#1b8f60', '#ffc93c', '#2f74d0'] } },
};
export const TIMES = [5, 10, 15, 20];
export const SPINS = { tick: 'ติ๊กวงล้อ', drum: 'กลองรัว', chime: 'กระดิ่งใส', tense: 'ดนตรีลุ้นระทึก', off: 'ไม่มีเสียง' };
export const WINS = { brass: 'แตรฉลองชัย', epic: 'ออร์เคสตราอลังการ' };
export type Conf = { time: number; look: string; img: string; spin: keyof typeof SPINS; win: keyof typeof WINS };
export const CONF: Conf = { time: 10, look: 'away', img: '', spin: 'tick', win: 'brass' };
/** ย่อรูปเป็นสี่เหลี่ยมจัตุรัสไม่เกิน 1000px ก่อนเก็บในเครื่อง */
export async function shrink(f: File) {
  const b = await createImageBitmap(f), s = Math.min(b.width, b.height), n = Math.min(1000, s), c = document.createElement('canvas');
  c.width = c.height = n; const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, n, n);
  g.drawImage(b, (b.width - s) / 2, (b.height - s) / 2, s, s, 0, 0, n, n);
  return c.toDataURL('image/jpeg', 0.86);
}
