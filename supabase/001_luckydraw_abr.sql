-- วงล้อแลกของขวัญพนักงาน: ทุกอย่างในไฟล์นี้ขึ้นต้นด้วย luckydraw_abr_ และไม่แตะตารางของระบบอื่น
-- เบราว์เซอร์อ่านหรือเขียนตารางตรง ๆ ไม่ได้ ต้องผ่านฟังก์ชันด้านล่างเท่านั้น

create table public.luckydraw_abr_events (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  title text not null,
  screen_key text not null unique default encode(extensions.gen_random_bytes(12), 'hex'),
  phase text not null default 'setup' check (phase in ('setup','ready','buff','spin','done')),
  current_id uuid,
  proxy_id uuid,
  draw_id uuid,
  buff_ends_at timestamptz,
  spin_at timestamptz,
  reveal_at timestamptz,
  settings jsonb not null default '{"buff_seconds":15,"spin_seconds":8,"wheel_label":"number","allow_walkin":true,"color":"#2f55b8"}',
  logo text,
  created_at timestamptz not null default now()
);

create table public.luckydraw_abr_admins (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.luckydraw_abr_events on delete cascade,
  kind text not null check (kind in ('passcode','session','failure')),
  secret text not null,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
create index luckydraw_abr_admins_lookup on public.luckydraw_abr_admins (event_id, kind);

create table public.luckydraw_abr_participants (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.luckydraw_abr_events on delete cascade,
  name text not null check (length(name) between 1 and 60),
  dept text not null default '',
  gives boolean not null default true,
  present boolean not null default false,
  token_hash text unique,
  last_seen timestamptz,
  created_at timestamptz not null default now()
);
create unique index luckydraw_abr_participants_name on public.luckydraw_abr_participants (event_id, lower(name));

create table public.luckydraw_abr_gifts (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.luckydraw_abr_events on delete cascade,
  no int not null check (no > 0),
  owner_id uuid not null unique references public.luckydraw_abr_participants on delete cascade,
  hint text not null default '',
  unique (event_id, no)
);

create table public.luckydraw_abr_draws (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.luckydraw_abr_events on delete cascade,
  round int not null,
  receiver_id uuid not null unique references public.luckydraw_abr_participants on delete cascade,
  proxy_id uuid references public.luckydraw_abr_participants on delete set null,
  gift_id uuid unique references public.luckydraw_abr_gifts on delete cascade,
  goal int not null,
  spun_at timestamptz,
  created_at timestamptz not null default now()
);
create index luckydraw_abr_draws_event on public.luckydraw_abr_draws (event_id, round);

create table public.luckydraw_abr_buffs (
  draw_id uuid not null references public.luckydraw_abr_draws on delete cascade,
  participant_id uuid not null references public.luckydraw_abr_participants on delete cascade,
  points int not null default 0 check (points between 0 and 10),
  counts jsonb not null default '{}',
  primary key (draw_id, participant_id)
);
create index luckydraw_abr_buffs_participant on public.luckydraw_abr_buffs (participant_id);

create table public.luckydraw_abr_thanks (
  draw_id uuid primary key references public.luckydraw_abr_draws on delete cascade,
  message text not null check (length(message) between 1 and 200),
  created_at timestamptz not null default now()
);

create table public.luckydraw_abr_sounds (
  event_id uuid not null references public.luckydraw_abr_events on delete cascade,
  slot int not null check (slot between 1 and 6),
  label text not null default '',
  data text not null check (length(data) < 700000 and data like 'data:audio/%'),
  primary key (event_id, slot)
);

do $$
declare t text;
begin
  foreach t in array array['events','admins','participants','gifts','draws','buffs','thanks','sounds'] loop
    execute format('alter table public.luckydraw_abr_%s enable row level security', t);
    execute format('revoke all on public.luckydraw_abr_%s from anon, authenticated', t);
  end loop;
end $$;

-- ตัวช่วยภายใน -------------------------------------------------------------

create function public.luckydraw_abr_hash(t text) returns text
language sql immutable set search_path = public, extensions, pg_temp as
$$ select encode(digest(coalesce(t, ''), 'sha256'), 'hex') $$;

create function public.luckydraw_abr_boards(e uuid) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'buffers', (select coalesce(jsonb_agg(x), '[]') from (
        select p.name, sum(b.points)::int points from luckydraw_abr_buffs b
        join luckydraw_abr_draws d on d.id = b.draw_id join luckydraw_abr_participants p on p.id = b.participant_id
        where d.event_id = e group by p.id, p.name order by 2 desc, 1 limit 5) x),
    'loved', (select coalesce(jsonb_agg(x), '[]') from (
        select p.name, sum(b.points)::int points from luckydraw_abr_buffs b
        join luckydraw_abr_draws d on d.id = b.draw_id join luckydraw_abr_participants p on p.id = d.receiver_id
        where d.event_id = e group by p.id, p.name order by 2 desc, 1 limit 5) x))
$$;

-- ผลของรอบปัจจุบัน ส่งออกเฉพาะหลังวงล้อหยุดแล้ว
create function public.luckydraw_abr_result(ev public.luckydraw_abr_events) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select jsonb_build_object('no', g.no, 'hint', g.hint, 'giver', o.name, 'giver_dept', o.dept, 'receiver', r.name,
    'buff', (select coalesce(sum(points), 0) from luckydraw_abr_buffs where draw_id = d.id),
    'buffers', (select count(*) from luckydraw_abr_buffs where draw_id = d.id and points > 0))
  from luckydraw_abr_draws d join luckydraw_abr_gifts g on g.id = d.gift_id
  join luckydraw_abr_participants o on o.id = g.owner_id join luckydraw_abr_participants r on r.id = d.receiver_id
  where d.id = ev.draw_id and ev.phase = 'spin' and now() >= ev.reveal_at
$$;

create function public.luckydraw_abr_random_receiver(e uuid, avoid uuid default null) returns uuid
language sql volatile set search_path = public, pg_temp as $$
  select p.id from luckydraw_abr_participants p
  where p.event_id = e and p.gives
    and not exists (select 1 from luckydraw_abr_draws d where d.receiver_id = p.id)
  order by (p.id is not distinct from avoid), gen_random_uuid() limit 1
$$;

create function public.luckydraw_abr_random_proxy(e uuid, receiver uuid, avoid uuid default null) returns uuid
language sql volatile set search_path = public, pg_temp as $$
  select p.id from luckydraw_abr_participants p
  where p.event_id = e and p.present and p.id <> receiver and p.token_hash is not null
  order by (p.id is not distinct from avoid), (coalesce(p.last_seen, '-infinity') < now() - interval '2 minutes'), gen_random_uuid() limit 1
$$;

-- สุ่มของขวัญ: ไม่ใช่ของตัวเอง และไม่ทำให้คนสุดท้ายเหลือแต่ของตัวเอง
-- เมื่อเหลือคนอื่นอีก 2 คนขึ้นไป จะจัดให้ลงตัวได้เสมอ จึงต้องกันล่วงหน้าเฉพาะตอนเหลืออีก 1 คน
create function public.luckydraw_abr_do_spin(e uuid) returns void
language plpgsql set search_path = public, pg_temp as $$
declare ev luckydraw_abr_events; d luckydraw_abr_draws; last_one uuid; others int; g uuid; total int; secs numeric;
begin
  select * into ev from luckydraw_abr_events where id = e for update;
  if ev.phase <> 'buff' then raise exception 'ยังหมุนไม่ได้ตอนนี้'; end if;
  if now() < ev.buff_ends_at then raise exception 'รอให้หมดเวลาส่งบัฟก่อน'; end if;
  select * into d from luckydraw_abr_draws where id = ev.draw_id;

  select count(*), (array_agg(p.id))[1] into others, last_one from luckydraw_abr_participants p
  where p.event_id = e and p.gives and p.id <> d.receiver_id
    and not exists (select 1 from luckydraw_abr_draws x where x.receiver_id = p.id);

  select f.id into g from luckydraw_abr_gifts f
  where f.event_id = e and f.owner_id <> d.receiver_id
    and not exists (select 1 from luckydraw_abr_draws x where x.gift_id = f.id)
    and (others <> 1 or f.owner_id = last_one or not exists (
      select 1 from luckydraw_abr_gifts h where h.owner_id = last_one
        and not exists (select 1 from luckydraw_abr_draws x where x.gift_id = h.id)))
  order by gen_random_uuid() limit 1;
  if g is null then raise exception 'ไม่มีของขวัญที่จับได้'; end if;

  select coalesce(sum(points), 0) into total from luckydraw_abr_buffs where draw_id = d.id;
  secs := (ev.settings->>'spin_seconds')::numeric + case when total >= d.goal then 2 else 0 end;
  update luckydraw_abr_draws set gift_id = g, spun_at = now() where id = d.id;
  update luckydraw_abr_events set phase = 'spin', spin_at = now(), reveal_at = now() + secs * interval '1 second' where id = e;
end $$;

create function public.luckydraw_abr_phone(t text) returns public.luckydraw_abr_participants
language plpgsql stable set search_path = public, pg_temp as $$
declare p luckydraw_abr_participants;
begin
  select * into p from luckydraw_abr_participants where token_hash = luckydraw_abr_hash(t);
  if p.id is null then raise exception 'เครื่องนี้ยังไม่ได้เลือกชื่อ' using errcode = 'PT401'; end if;
  return p;
end $$;

-- มือถือ --------------------------------------------------------------------

create function public.luckydraw_abr_names(p_code text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare ev luckydraw_abr_events;
begin
  select * into ev from luckydraw_abr_events where code = upper(p_code);
  if ev.id is null then raise exception 'ไม่พบงานนี้ กรุณาสแกน QR ใหม่'; end if;
  return jsonb_build_object('title', ev.title, 'color', ev.settings->>'color', 'allow_walkin', (ev.settings->>'allow_walkin')::boolean,
    'names', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'dept', dept, 'taken', token_hash is not null) order by name), '[]')
              from luckydraw_abr_participants where event_id = ev.id));
end $$;

create function public.luckydraw_abr_join(p_code text, p_id uuid default null, p_name text default null) returns text
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare ev luckydraw_abr_events; p luckydraw_abr_participants; tok text := encode(gen_random_bytes(24), 'hex'); nm text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
begin
  select * into ev from luckydraw_abr_events where code = upper(p_code);
  if ev.id is null then raise exception 'ไม่พบงานนี้ กรุณาสแกน QR ใหม่'; end if;
  if p_id is not null then
    select * into p from luckydraw_abr_participants where id = p_id and event_id = ev.id for update;
  else
    if length(nm) not between 1 and 60 then raise exception 'กรุณากรอกชื่อ (ไม่เกิน 60 ตัวอักษร)'; end if;
    select * into p from luckydraw_abr_participants where event_id = ev.id and lower(name) = lower(nm) for update;
    if p.id is null then
      if not (ev.settings->>'allow_walkin')::boolean then raise exception 'ไม่พบชื่อนี้ในรายชื่อ กรุณาแจ้งแอดมิน'; end if;
      if (select count(*) from luckydraw_abr_participants where event_id = ev.id) >= 1000 then raise exception 'รายชื่อเต็มแล้ว'; end if;
      insert into luckydraw_abr_participants (event_id, name, gives) values (ev.id, nm, false) returning * into p;
    end if;
  end if;
  if p.id is null then raise exception 'ไม่พบชื่อนี้'; end if;
  if p.token_hash is not null then raise exception 'ชื่อนี้ถูกใช้ในอีกเครื่องแล้ว ถ้าเป็นชื่อคุณ กรุณาแจ้งแอดมิน'; end if;
  update luckydraw_abr_participants set token_hash = luckydraw_abr_hash(tok), present = true, last_seen = now() where id = p.id;
  return tok;
end $$;

create function public.luckydraw_abr_me(p_token text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare p luckydraw_abr_participants := luckydraw_abr_phone(p_token); ev luckydraw_abr_events; d luckydraw_abr_draws; shown boolean;
begin
  if p.last_seen is null or p.last_seen < now() - interval '20 seconds' then
    update luckydraw_abr_participants set last_seen = now() where id = p.id;
  end if;
  select * into ev from luckydraw_abr_events where id = p.event_id;
  select * into d from luckydraw_abr_draws where id = ev.draw_id;
  shown := not (ev.phase = 'spin' and now() < ev.reveal_at);
  return jsonb_build_object('now', now(), 'title', ev.title, 'color', ev.settings->>'color', 'phase', ev.phase,
    'name', p.name, 'gives', p.gives,
    'hint', (select hint from luckydraw_abr_gifts where owner_id = p.id),
    'gift_no', (select no from luckydraw_abr_gifts where owner_id = p.id),
    'current', (select name from luckydraw_abr_participants where id = ev.current_id),
    'proxy', (select name from luckydraw_abr_participants where id = ev.proxy_id),
    'my_turn', coalesce(ev.proxy_id, ev.current_id) = p.id, 'is_current', ev.current_id = p.id,
    'draw_id', ev.draw_id, 'buff_ends_at', ev.buff_ends_at, 'reveal_at', ev.reveal_at, 'goal', d.goal,
    'total', (select coalesce(sum(points), 0) from luckydraw_abr_buffs where draw_id = ev.draw_id),
    'used', (select coalesce(sum(points), 0) from luckydraw_abr_buffs where draw_id = ev.draw_id and participant_id = p.id),
    'my_points', (select coalesce(sum(points), 0) from luckydraw_abr_buffs where participant_id = p.id),
    'result', luckydraw_abr_result(ev),
    'got', (select jsonb_build_object('no', g.no, 'giver', o.name, 'thanks', (select message from luckydraw_abr_thanks where draw_id = x.id))
            from luckydraw_abr_draws x join luckydraw_abr_gifts g on g.id = x.gift_id join luckydraw_abr_participants o on o.id = g.owner_id
            where x.receiver_id = p.id and (shown or x.id is distinct from ev.draw_id)),
    'went_to', (select jsonb_build_object('name', r.name, 'thanks', (select message from luckydraw_abr_thanks where draw_id = x.id))
            from luckydraw_abr_draws x join luckydraw_abr_gifts g on g.id = x.gift_id join luckydraw_abr_participants r on r.id = x.receiver_id
            where g.owner_id = p.id and (shown or x.id is distinct from ev.draw_id)),
    'boards', case when ev.phase = 'done' then luckydraw_abr_boards(ev.id) end);
end $$;

create function public.luckydraw_abr_hint(p_token text, p_hint text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare p luckydraw_abr_participants := luckydraw_abr_phone(p_token);
begin
  if exists (select 1 from luckydraw_abr_gifts g join luckydraw_abr_draws d on d.gift_id = g.id where g.owner_id = p.id) then
    raise exception 'ของขวัญชิ้นนี้ถูกจับไปแล้ว';
  end if;
  update luckydraw_abr_gifts set hint = left(btrim(coalesce(p_hint, '')), 120) where owner_id = p.id;
end $$;

-- p_counts เช่น {"clap":2,"duck":1} คืนค่าแต้มที่ใช้ไปในรอบนี้
create function public.luckydraw_abr_buff(p_token text, p_draw uuid, p_counts jsonb) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare p luckydraw_abr_participants := luckydraw_abr_phone(p_token); ev luckydraw_abr_events; b luckydraw_abr_buffs; k text; n int; cost int; merged jsonb; spent int := 0;
begin
  select * into ev from luckydraw_abr_events where id = p.event_id;
  if ev.phase <> 'buff' or ev.draw_id is distinct from p_draw or now() > ev.buff_ends_at + interval '2 seconds' then raise exception 'หมดเวลาส่งบัฟแล้ว'; end if;
  if coalesce(ev.proxy_id, ev.current_id) = p.id then raise exception 'คุณเป็นคนหมุนในรอบนี้'; end if;
  insert into luckydraw_abr_buffs (draw_id, participant_id) values (p_draw, p.id) on conflict do nothing;
  select * into b from luckydraw_abr_buffs where draw_id = p_draw and participant_id = p.id for update;
  merged := b.counts;
  foreach k in array array['clap','laugh','duck','firework','turbo'] loop
    n := coalesce((p_counts->>k)::int, 0);
    if n < 0 or n > 10 then raise exception 'จำนวนบัฟไม่ถูกต้อง'; end if;
    cost := case k when 'clap' then 1 when 'laugh' then 2 when 'duck' then 3 when 'firework' then 5 else 10 end;
    spent := spent + n * cost;
    if n > 0 then merged := merged || jsonb_build_object(k, coalesce((merged->>k)::int, 0) + n); end if;
  end loop;
  if b.points + spent > 10 then raise exception 'พลังไม่พอ'; end if;
  update luckydraw_abr_buffs set points = b.points + spent, counts = merged where draw_id = p_draw and participant_id = p.id;
  return b.points + spent;
end $$;

create function public.luckydraw_abr_spin(p_token text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare p luckydraw_abr_participants := luckydraw_abr_phone(p_token); ev luckydraw_abr_events;
begin
  select * into ev from luckydraw_abr_events where id = p.event_id for update;
  if coalesce(ev.proxy_id, ev.current_id) is distinct from p.id then raise exception 'ยังไม่ถึงคิวของคุณ'; end if;
  perform luckydraw_abr_do_spin(ev.id);
end $$;

create function public.luckydraw_abr_thank(p_token text, p_message text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare p luckydraw_abr_participants := luckydraw_abr_phone(p_token); did uuid; m text := left(btrim(coalesce(p_message, '')), 200);
begin
  if m = '' then raise exception 'กรุณาพิมพ์ข้อความ'; end if;
  select d.id into did from luckydraw_abr_draws d join luckydraw_abr_events e on e.id = d.event_id
  where d.receiver_id = p.id and d.gift_id is not null and not (e.draw_id = d.id and e.phase = 'spin' and now() < e.reveal_at);
  if did is null then raise exception 'คุณยังไม่ได้รับของขวัญ'; end if;
  insert into luckydraw_abr_thanks (draw_id, message) values (did, m) on conflict (draw_id) do update set message = excluded.message;
end $$;

-- จอใหญ่ ---------------------------------------------------------------------

create function public.luckydraw_abr_screen(p_key text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare ev luckydraw_abr_events; d luckydraw_abr_draws; by_name boolean;
begin
  select * into ev from luckydraw_abr_events where screen_key = p_key;
  if ev.id is null then raise exception 'ลิงก์จอใหญ่ไม่ถูกต้อง' using errcode = 'PT401'; end if;
  select * into d from luckydraw_abr_draws where id = ev.draw_id;
  by_name := ev.settings->>'wheel_label' = 'name';
  return jsonb_build_object('now', now(), 'title', ev.title, 'code', ev.code, 'settings', ev.settings, 'phase', ev.phase,
    'online', (select count(*) from luckydraw_abr_participants where event_id = ev.id and token_hash is not null),
    'joined', case when ev.phase = 'setup' then (select coalesce(jsonb_agg(x.name), '[]') from (
        select name from luckydraw_abr_participants where event_id = ev.id and token_hash is not null order by last_seen desc limit 40) x) end,
    'gifts_total', (select count(*) from luckydraw_abr_gifts where event_id = ev.id),
    'round', coalesce(d.round, (select count(*) + 1 from luckydraw_abr_draws where event_id = ev.id)),
    'current', (select jsonb_build_object('name', name, 'dept', dept) from luckydraw_abr_participants where id = ev.current_id),
    'proxy', (select name from luckydraw_abr_participants where id = ev.proxy_id),
    'draw_id', ev.draw_id, 'gift_id', case when ev.phase = 'spin' then d.gift_id end, 'goal', d.goal,
    'buff_ends_at', ev.buff_ends_at, 'spin_at', ev.spin_at, 'reveal_at', ev.reveal_at,
    'wheel', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'label', case when by_name then o.name else g.no::text end) order by md5(g.id::text)), '[]')
      from luckydraw_abr_gifts g join luckydraw_abr_participants o on o.id = g.owner_id
      where g.event_id = ev.id and (ev.phase = 'setup' or g.owner_id is distinct from ev.current_id)
        and not exists (select 1 from luckydraw_abr_draws x where x.gift_id = g.id and x.id is distinct from ev.draw_id)),
    'total', (select coalesce(sum(points), 0) from luckydraw_abr_buffs where draw_id = ev.draw_id),
    'counts', (select coalesce(jsonb_object_agg(key, n), '{}') from (
        select key, sum(value::int) n from luckydraw_abr_buffs b, jsonb_each_text(b.counts) where b.draw_id = ev.draw_id group by key) x),
    'top', (select coalesce(jsonb_agg(x), '[]') from (
        select p.name, b.points from luckydraw_abr_buffs b join luckydraw_abr_participants p on p.id = b.participant_id
        where b.draw_id = ev.draw_id and b.points > 0 order by b.points desc, p.name limit 5) x),
    'result', luckydraw_abr_result(ev),
    'boards', case when ev.phase = 'done' then luckydraw_abr_boards(ev.id) end,
    'thanks', case when ev.phase = 'done' then (select coalesce(jsonb_agg(jsonb_build_object('from', r.name, 'to', o.name, 'message', t.message) order by t.created_at desc), '[]')
      from luckydraw_abr_thanks t join luckydraw_abr_draws x on x.id = t.draw_id join luckydraw_abr_participants r on r.id = x.receiver_id
      join luckydraw_abr_gifts g on g.id = x.gift_id join luckydraw_abr_participants o on o.id = g.owner_id where x.event_id = ev.id) end);
end $$;

-- โลโก้และเสียงโหลดครั้งเดียวตอนเปิดจอ
create function public.luckydraw_abr_assets(p_key text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('logo', e.logo, 'sounds', (select coalesce(jsonb_agg(s.data order by s.slot), '[]') from luckydraw_abr_sounds s where s.event_id = e.id))
  from luckydraw_abr_events e where e.screen_key = p_key
$$;

-- แอดมิน ---------------------------------------------------------------------

create function public.luckydraw_abr_login(p_code text, p_passcode text) returns text
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare e uuid; tok text := encode(gen_random_bytes(32), 'hex');
begin
  select id into e from luckydraw_abr_events where code = upper(btrim(p_code));
  if e is null then return null; end if;
  delete from luckydraw_abr_admins where event_id = e and expires_at < now();
  if (select count(*) from luckydraw_abr_admins where event_id = e and kind = 'failure') >= 20 then
    raise exception 'ใส่รหัสผิดหลายครั้ง กรุณารอ 1 นาที';
  end if;
  if not exists (select 1 from luckydraw_abr_admins where event_id = e and kind = 'passcode' and secret = crypt(coalesce(p_passcode, ''), secret)) then
    -- คืน null แทน error เพื่อให้แถวนับครั้งที่ผิดถูกบันทึก
    insert into luckydraw_abr_admins (event_id, kind, secret, expires_at) values (e, 'failure', '', now() + interval '1 minute');
    return null;
  end if;
  insert into luckydraw_abr_admins (event_id, kind, secret, expires_at) values (e, 'session', luckydraw_abr_hash(tok), now() + interval '14 days');
  return tok;
end $$;

create function public.luckydraw_abr_admin(p_token text, p_action text default 'state', p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare ev luckydraw_abr_events; e uuid; r jsonb; who luckydraw_abr_participants; d luckydraw_abr_draws; nxt uuid; nm text; n int; pid uuid; want int; s jsonb;
begin
  select event_id into e from luckydraw_abr_admins where kind = 'session' and secret = luckydraw_abr_hash(p_token) and expires_at > now();
  if e is null then raise exception 'กรุณาเข้าสู่ระบบใหม่' using errcode = 'PT401'; end if;

  if p_action = 'state' then
    select * into ev from luckydraw_abr_events where id = e;
  else
    select * into ev from luckydraw_abr_events where id = e for update;
    pid := (p->>'id')::uuid;

    if p_action = 'import' then
      if ev.phase <> 'setup' then raise exception 'เริ่มจับแล้ว นำเข้ารายชื่อไม่ได้'; end if;
      if jsonb_array_length(p->'rows') > 500 then raise exception 'นำเข้าได้ครั้งละไม่เกิน 500 ชื่อ'; end if;
      for r in select * from jsonb_array_elements(p->'rows') loop
        nm := left(btrim(regexp_replace(r->>'name', '\s+', ' ', 'g')), 60);
        continue when coalesce(nm, '') = '';
        insert into luckydraw_abr_participants (event_id, name, dept, gives) values (e, nm, left(coalesce(r->>'dept', ''), 60), coalesce((r->>'gives')::boolean, true))
          on conflict (event_id, lower(name)) do update set dept = excluded.dept, gives = excluded.gives returning * into who;
        if who.gives then
          insert into luckydraw_abr_gifts (event_id, no, owner_id, hint)
            values (e, (select coalesce(max(no), 0) + 1 from luckydraw_abr_gifts where event_id = e), who.id, left(coalesce(r->>'hint', ''), 120))
            on conflict (owner_id) do update set hint = case when excluded.hint = '' then luckydraw_abr_gifts.hint else excluded.hint end;
        else delete from luckydraw_abr_gifts where owner_id = who.id;
        end if;
      end loop;

    elsif p_action = 'update' then
      select * into who from luckydraw_abr_participants where id = pid and event_id = e;
      if who.id is null then raise exception 'ไม่พบชื่อนี้'; end if;
      if p ? 'gives' and (p->>'gives')::boolean <> who.gives and ev.phase <> 'setup' then raise exception 'เริ่มจับแล้ว เปลี่ยนคนที่ส่งของขวัญไม่ได้'; end if;
      update luckydraw_abr_participants set name = coalesce(nullif(left(btrim(p->>'name'), 60), ''), name), dept = coalesce(left(p->>'dept', 60), dept),
        gives = coalesce((p->>'gives')::boolean, gives), present = coalesce((p->>'present')::boolean, present),
        token_hash = case when (p->>'unlink')::boolean then null else token_hash end
        where id = pid returning * into who;
      if not who.gives then delete from luckydraw_abr_gifts where owner_id = pid;
      elsif not exists (select 1 from luckydraw_abr_gifts where owner_id = pid) then
        insert into luckydraw_abr_gifts (event_id, no, owner_id) values (e, (select coalesce(max(no), 0) + 1 from luckydraw_abr_gifts where event_id = e), pid);
      end if;
      if p ? 'hint' then update luckydraw_abr_gifts set hint = left(btrim(p->>'hint'), 120) where owner_id = pid; end if;
      want := (p->>'no')::int;
      if want is not null then
        if exists (select 1 from luckydraw_abr_gifts where event_id = e and no = want and owner_id <> pid) then raise exception 'หมายเลข % ถูกใช้แล้ว', want; end if;
        update luckydraw_abr_gifts set no = want where owner_id = pid;
      end if;

    elsif p_action = 'remove' then
      if ev.phase <> 'setup' then raise exception 'เริ่มจับแล้ว ลบชื่อไม่ได้'; end if;
      delete from luckydraw_abr_participants where id = pid and event_id = e;

    elsif p_action = 'start' then
      if ev.phase <> 'setup' then raise exception 'เริ่มไปแล้ว'; end if;
      select count(*) into n from luckydraw_abr_gifts where event_id = e;
      if n < 2 then raise exception 'ต้องมีของขวัญอย่างน้อย 2 ชิ้น'; end if;
      update luckydraw_abr_events set phase = 'ready', current_id = luckydraw_abr_random_receiver(e), proxy_id = null, draw_id = null where id = e;

    elsif p_action = 'pick' then
      if ev.phase <> 'ready' then raise exception 'เปลี่ยนคนได้เฉพาะก่อนอนุมัติ'; end if;
      if pid is null then nxt := luckydraw_abr_random_receiver(e, ev.current_id);
      else
        select x.id into nxt from luckydraw_abr_participants x where x.id = pid and x.event_id = e and x.gives
          and not exists (select 1 from luckydraw_abr_draws y where y.receiver_id = x.id);
        if nxt is null then raise exception 'คนนี้จับไปแล้วหรือไม่ได้ส่งของขวัญ'; end if;
      end if;
      update luckydraw_abr_events set current_id = nxt where id = e;

    elsif p_action = 'approve' then
      if ev.phase <> 'ready' then raise exception 'ยังอนุมัติไม่ได้ตอนนี้'; end if;
      select * into who from luckydraw_abr_participants where id = ev.current_id;
      if not who.present then nxt := luckydraw_abr_random_proxy(e, who.id); end if;
      select count(*) into n from luckydraw_abr_participants x where x.event_id = e and x.token_hash is not null
        and x.last_seen > now() - interval '2 minutes' and x.id <> coalesce(nxt, who.id);
      insert into luckydraw_abr_draws (event_id, round, receiver_id, proxy_id, goal)
        values (e, (select count(*) + 1 from luckydraw_abr_draws where event_id = e), who.id, nxt, greatest(5, 5 * n)) returning * into d;
      update luckydraw_abr_events set phase = 'buff', draw_id = d.id, proxy_id = nxt,
        buff_ends_at = now() + (settings->>'buff_seconds')::numeric * interval '1 second' where id = e;

    elsif p_action = 'proxy' then
      if ev.phase <> 'buff' then raise exception 'เปลี่ยนตัวแทนได้เฉพาะก่อนหมุน'; end if;
      nxt := luckydraw_abr_random_proxy(e, ev.current_id, ev.proxy_id);
      if nxt is null then raise exception 'ยังไม่มีคนในห้องที่เป็นตัวแทนได้'; end if;
      update luckydraw_abr_draws set proxy_id = nxt where id = ev.draw_id;
      update luckydraw_abr_events set proxy_id = nxt where id = e;

    elsif p_action = 'cancel' then
      if ev.phase <> 'buff' then raise exception 'ยกเลิกได้เฉพาะก่อนหมุน'; end if;
      update luckydraw_abr_events set phase = 'ready', draw_id = null, proxy_id = null where id = e;
      delete from luckydraw_abr_draws where id = ev.draw_id;

    elsif p_action = 'spin' then perform luckydraw_abr_do_spin(e);

    elsif p_action = 'next' then
      if ev.phase <> 'spin' or now() < ev.reveal_at then raise exception 'รอวงล้อหยุดก่อน'; end if;
      -- ลูกโซ่ของขวัญ: เจ้าของชิ้นที่เพิ่งถูกจับได้หมุนต่อ ถ้าหมุนไปแล้วจึงสุ่มคนใหม่
      select g.owner_id into nxt from luckydraw_abr_draws x join luckydraw_abr_gifts g on g.id = x.gift_id
        where x.id = ev.draw_id and not exists (select 1 from luckydraw_abr_draws y where y.receiver_id = g.owner_id);
      nxt := coalesce(nxt, luckydraw_abr_random_receiver(e));
      update luckydraw_abr_events set phase = case when nxt is null then 'done' else 'ready' end, current_id = nxt, proxy_id = null, draw_id = null where id = e;

    elsif p_action = 'undo' then
      if ev.phase = 'buff' or (ev.phase = 'spin' and now() < ev.reveal_at) then raise exception 'รอจบรอบนี้ก่อน'; end if;
      select * into d from luckydraw_abr_draws where event_id = e order by round desc limit 1;
      if d.id is null then raise exception 'ยังไม่มีผลให้ย้อน'; end if;
      delete from luckydraw_abr_draws where id = d.id;
      update luckydraw_abr_events set phase = 'ready', current_id = d.receiver_id, proxy_id = null, draw_id = null where id = e;

    elsif p_action = 'reset' then
      update luckydraw_abr_events set phase = 'setup', current_id = null, proxy_id = null, draw_id = null where id = e;
      delete from luckydraw_abr_draws where event_id = e;
      if (p->>'devices')::boolean then
        update luckydraw_abr_participants set token_hash = null, present = false, last_seen = null where event_id = e;
      end if;

    elsif p_action = 'settings' then
      s := ev.settings || jsonb_strip_nulls(jsonb_build_object(
        'buff_seconds', least(60, greatest(3, (p->>'buff_seconds')::int)), 'spin_seconds', least(20, greatest(3, (p->>'spin_seconds')::int)),
        'wheel_label', case when p->>'wheel_label' in ('name', 'number') then p->>'wheel_label' end,
        'allow_walkin', (p->>'allow_walkin')::boolean, 'color', case when p->>'color' ~ '^#[0-9a-fA-F]{6}$' then p->>'color' end));
      if length(p->>'logo') > 700000 or (p->>'logo' <> '' and p->>'logo' !~ '^data:image/(png|jpeg|webp);base64,') then raise exception 'โลโก้ต้องเป็น PNG, JPG หรือ WebP ขนาดไม่เกิน 500 KB'; end if;
      update luckydraw_abr_events set settings = s, title = coalesce(nullif(left(btrim(p->>'title'), 80), ''), title),
        logo = case when p ? 'logo' then nullif(p->>'logo', '') else logo end where id = e;

    elsif p_action = 'sound' then
      if coalesce(p->>'data', '') = '' then delete from luckydraw_abr_sounds where event_id = e and slot = (p->>'slot')::int;
      else insert into luckydraw_abr_sounds (event_id, slot, label, data) values (e, (p->>'slot')::int, left(coalesce(p->>'label', ''), 60), p->>'data')
        on conflict (event_id, slot) do update set label = excluded.label, data = excluded.data;
      end if;

    elsif p_action = 'passcode' then
      if length(coalesce(p->>'passcode', '')) not between 10 and 72 then raise exception 'รหัสต้องยาวอย่างน้อย 10 ตัว'; end if;
      update luckydraw_abr_admins set secret = crypt(p->>'passcode', gen_salt('bf', 8)) where event_id = e and kind = 'passcode';
      delete from luckydraw_abr_admins where event_id = e and kind = 'session' and secret <> luckydraw_abr_hash(p_token);

    elsif p_action = 'logout' then
      delete from luckydraw_abr_admins where kind = 'session' and secret = luckydraw_abr_hash(p_token);
    else raise exception 'ไม่รู้จักคำสั่งนี้';
    end if;
    select * into ev from luckydraw_abr_events where id = e;
  end if;

  return jsonb_build_object('now', now(), 'title', ev.title, 'code', ev.code, 'screen_key', ev.screen_key, 'settings', ev.settings,
    'has_logo', ev.logo is not null, 'phase', ev.phase, 'current_id', ev.current_id, 'proxy_id', ev.proxy_id,
    'buff_ends_at', ev.buff_ends_at, 'reveal_at', ev.reveal_at,
    'goal', (select goal from luckydraw_abr_draws where id = ev.draw_id),
    'total', (select coalesce(sum(points), 0) from luckydraw_abr_buffs where draw_id = ev.draw_id),
    'result', luckydraw_abr_result(ev),
    'sounds', (select coalesce(jsonb_agg(jsonb_build_object('slot', slot, 'label', label) order by slot), '[]') from luckydraw_abr_sounds where event_id = e),
    'people', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'dept', x.dept, 'gives', x.gives, 'present', x.present,
        'linked', x.token_hash is not null, 'online', x.token_hash is not null and x.last_seen > now() - interval '1 minute',
        'no', g.no, 'hint', g.hint, 'drawn', dr.gift_id is not null and (dr.id is distinct from ev.draw_id or ev.phase <> 'spin' or now() >= ev.reveal_at)) order by g.no nulls last, x.name), '[]')
      from luckydraw_abr_participants x left join luckydraw_abr_gifts g on g.owner_id = x.id left join luckydraw_abr_draws dr on dr.receiver_id = x.id where x.event_id = e),
    'draws', (select coalesce(jsonb_agg(jsonb_build_object('round', x.round, 'receiver', a.name, 'receiver_dept', a.dept, 'present', a.present, 'no', g.no, 'giver', o.name,
        'proxy', q.name, 'at', x.spun_at, 'buff', (select coalesce(sum(points), 0) from luckydraw_abr_buffs where draw_id = x.id),
        'thanks', (select message from luckydraw_abr_thanks where draw_id = x.id)) order by x.round), '[]')
      from luckydraw_abr_draws x join luckydraw_abr_participants a on a.id = x.receiver_id join luckydraw_abr_gifts g on g.id = x.gift_id
      join luckydraw_abr_participants o on o.id = g.owner_id left join luckydraw_abr_participants q on q.id = x.proxy_id
      where x.event_id = e and not (x.id is not distinct from ev.draw_id and ev.phase = 'spin' and now() < ev.reveal_at)));
end $$;

-- สิทธิ์: เปิดให้เบราว์เซอร์เรียกเฉพาะฟังก์ชันที่ตั้งใจ
do $$
declare f record;
begin
  for f in select p.oid::regprocedure sig, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'luckydraw\_abr\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname in ('luckydraw_abr_names','luckydraw_abr_join','luckydraw_abr_me','luckydraw_abr_hint','luckydraw_abr_buff','luckydraw_abr_spin',
      'luckydraw_abr_thank','luckydraw_abr_screen','luckydraw_abr_assets','luckydraw_abr_login','luckydraw_abr_admin') then
      execute format('grant execute on function %s to anon, authenticated', f.sig);
    end if;
  end loop;
end $$;
