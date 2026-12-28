# luckydraw.spin.wheel

วงล้อแลกของขวัญและสุ่มชื่อสำหรับงานพนักงาน (React + TypeScript + Supabase + Vercel)

## หน้าต่าง ๆ

| ที่อยู่ | ใช้ทำอะไร |
|---|---|
| `/` | หน้าแรก |
| `/?e=รหัสงาน` | มือถือพนักงาน: เลือกชื่อ ส่งบัฟ กดหมุน |
| `/admin` | แอดมิน: รายชื่อ อนุมัติให้หมุน ตั้งค่า ผลการจับ |
| `/screen?k=...` | จอใหญ่ เปิดจากหน้าแอดมิน |
| `/quick` | สุ่มชื่อแบบเร็ว: หมุนหลายรอบติดกัน ลบผู้โชคดีอัตโนมัติ มีประวัติ เก็บข้อมูลในเบราว์เซอร์เครื่องนั้นเท่านั้น |

## เริ่มใช้งาน

1. รัน `supabase/001_luckydraw_abr.sql` ในโปรเจกต์ Supabase ทุกตารางและฟังก์ชันขึ้นต้นด้วย `luckydraw_abr_`
2. คัดลอก `.env.example` เป็น `.env` แล้วใส่ URL และ publishable key (ห้ามใช้ service role key)
3. `npm install` แล้ว `npm run dev`

บน Vercel ให้ใส่ `VITE_SUPABASE_URL` และ `VITE_SUPABASE_KEY` ใน Environment Variables

สร้างงานใหม่ (เปลี่ยนรหัสผ่านก่อนรัน):

```sql
with e as (insert into luckydraw_abr_events (code, title) values ('MYCODE', 'แลกของขวัญ') returning id)
insert into luckydraw_abr_admins (event_id, kind, secret)
select id, 'passcode', extensions.crypt('รหัสผ่านอย่างน้อย-10-ตัว', extensions.gen_salt('bf', 8)) from e;
```

อย่าใส่รหัสผ่านแอดมิน รายชื่อพนักงาน หรือไฟล์ `.env` ไว้ในที่เก็บโค้ดนี้
