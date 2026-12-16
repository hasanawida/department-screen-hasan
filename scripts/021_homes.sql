-- 021 — כמה בתי אבות במערכת אחת (אוטריקס). שלב א': הכנה, בלי לשנות שום דבר שרואים.
--
-- מריצים פעם אחת ב-Supabase ← SQL Editor. בטוח להריץ שוב (כל שלב בודק אם כבר בוצע).
-- לא מוחק נתונים. המערכת הנוכחית ממשיכה לעבוד בדיוק כמו קודם — אפשר להריץ באמצע היום.
--
-- מה הקובץ עושה:
--   • טבלת בתי אבות (homes). אשכולות הוא הבית הראשון, וכל מה שיש היום במערכת משויך אליו.
--   • בכל טבלה עמודה home_id — לאיזה בית השורה שייכת. שורה חדשה מקבלת לבד את הבית של מי
--     שמוסיף אותה, או את הבית של המחלקה שלה.
--   • כל מנהל רואה ומשנה רק את הנתונים של הבית שלו (מדיניות RLS במסד עצמו).
--     המסכים (בלי התחברות) ממשיכים לקרוא את מה שמוצג עליהם, כמו היום.
--   • כל עוד יש במערכת בית אחד בלבד — הכול מתנהג כמו היום.
--
-- אחרי שהגרסה החדשה של המערכת עולה לאוויר מריצים את 022 (מסיר את מה שמונע בית שני).

begin;

-- ── 1. בתי האבות ─────────────────────────────────────────────────────────────────────────
create table if not exists public.homes (
  id uuid primary key default gen_random_uuid(),
  -- קוד קצר באנגלית, לכתובות ציבוריות (למשל לוח הפיזיותרפיה: ‎/physio?home=eshkolot‎)
  code text not null unique check (code ~ '^[a-z0-9][a-z0-9-]{1,30}$'),
  name text not null,
  tagline text,
  -- לוגו שהועלה (כתובת ציבורית באחסון). בלי לוגו — השם מוצג בכתב
  logo_url text,
  -- לוגו מובנה בקוד המערכת (לאשכולות: 'eshkolot')
  builtin_logo text,
  -- העיר — למזג האוויר במסכי ההתמצאות. בלי מיקום: המיקום שהיה עד היום
  city text,
  lat double precision,
  lon double precision,
  created_at timestamptz not null default now()
);
alter table public.homes add column if not exists city text;
alter table public.homes add column if not exists lat double precision;
alter table public.homes add column if not exists lon double precision;

insert into public.homes (code, name, tagline, builtin_logo)
select 'eshkolot', 'אשכולות', 'רשת בתי אבות אחרת', 'eshkolot'
where not exists (select 1 from public.homes);

-- הבעלים של המערכת (רואים את כל הבתים ועוברים ביניהם). רק השרת כותב כאן.
create table if not exists public.platform_owners (
  email text primary key,
  created_at timestamptz not null default now()
);
-- באיזה בית הבעלים נמצא עכשיו
create table if not exists public.home_choice (
  email text primary key,
  home_id uuid not null references public.homes(id) on delete cascade,
  updated_at timestamptz not null default now()
);

-- ── 2. לאיזה בית שייכת כל שורה (כל מה שיש היום — אשכולות) ───────────────────────────
do $$
declare
  t text;
  first uuid := (select id from public.homes order by created_at, id limit 1);
  tenant text[] := array['departments', 'activities', 'activity_attendance', 'activity_participants', 'announcements',
    'annual_topics', 'calendar_sources', 'department_media', 'instructors', 'physio_appointments', 'residents',
    'screen_devices', 'screen_settings', 'staff_links', 'ticker_messages', 'voice_reminders', 'weekly_menus',
    'weekly_topics', 'tv_devices', 'admins'];
begin
  foreach t in array tenant loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('alter table public.%I add column if not exists home_id uuid references public.homes(id) on delete cascade', t);
    -- בלי להפעיל טריגרים על כל שורה (למשל יצירת מפעילים מחדש מכל הפעילויות)
    execute format('alter table public.%I disable trigger user', t);
    execute format('update public.%I set home_id = %L where home_id is null', t, first);
    execute format('alter table public.%I enable trigger user', t);
    execute format('create index if not exists %I on public.%I (home_id)', t || '_home_id_idx', t);
  end loop;
end $$;

-- ── 3. מי מחובר ולאיזה בית הוא שייך ────────────────────────────────────────────────────
create or replace function public.my_email() returns text
language sql stable set search_path = public, pg_temp as $$
  select nullif(lower(coalesce(auth.jwt() ->> 'email', '')), '')
$$;

-- הבית הראשון (אשכולות): כתובות ישנות בלי בית — למשל ‎/physio‎ — מציגות אותו
create or replace function public.first_home() returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select id from public.homes order by created_at, id limit 1
$$;

create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.platform_owners o where o.email = public.my_email())
$$;

-- הבית של המשתמש המחובר:
--   בעלים — הבית שבחר (או הבית שלו כמנהל, או הבית הראשון);  מנהל — הבית שלו.
--   כל עוד יש בית אחד בלבד — הוא, לכל אחד (כמו עד היום).
create or replace function public.my_home() returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(
    (select c.home_id
       from public.platform_owners o
       join public.home_choice c on c.email = o.email
      where o.email = public.my_email()),
    (select a.home_id from public.admins a where lower(a.email) = public.my_email() limit 1),
    (select public.first_home() where public.is_owner()),
    (select h.id from public.homes h where (select count(*) from public.homes) = 1)
  )
$$;

-- שורה חדשה: הבית של מי שמוסיף אותה
do $$
declare
  t text;
  tenant text[] := array['departments', 'activities', 'activity_attendance', 'activity_participants', 'announcements',
    'annual_topics', 'calendar_sources', 'department_media', 'instructors', 'physio_appointments', 'residents',
    'screen_devices', 'screen_settings', 'staff_links', 'ticker_messages', 'voice_reminders', 'weekly_menus',
    'weekly_topics', 'tv_devices', 'admins'];
begin
  foreach t in array tenant loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('alter table public.%I alter column home_id set default public.my_home()', t);
    -- טלוויזיה שעוד לא חוברה לאף בית — בלי בית
    if t <> 'tv_devices' then
      execute format('alter table public.%I alter column home_id set not null', t);
    end if;
  end loop;
end $$;

-- שורה ששייכת למחלקה, לפעילות או לדייר — שייכת לבית שלהם (גם כשמי שכותב הוא השרת או מסך).
-- כך אי אפשר גם לשייך שורה למחלקה של בית אחר: הבית שלה ישתנה, והמסד ידחה אותה.
create or replace function public.set_home_id() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  j jsonb := to_jsonb(new);
  h uuid;
  r uuid;
begin
  if (j ->> 'activity_id') is not null then
    select a.home_id into h from public.activities a where a.id = (j ->> 'activity_id')::uuid;
  end if;
  if h is null and (j ->> 'department_id') is not null then
    select d.home_id into h from public.departments d where d.id = (j ->> 'department_id')::uuid;
  end if;
  if h is null and tg_table_name = 'physio_appointments' and (j ->> 'resident_id') is not null then
    select x.home_id into h from public.residents x where x.id = (j ->> 'resident_id')::uuid;
  end if;
  if h is not null then
    -- שורה חדשה שנכתבה בבית אחד, עם מחלקה (או פעילות) של בית אחר — לא נשמרת
    if tg_op = 'INSERT' and new.home_id is not null and new.home_id <> h then
      raise exception 'המחלקה שייכת לבית אבות אחר' using errcode = '42501';
    end if;
    new.home_id := h;
  elsif tg_table_name = 'screen_devices' then
    -- מסך שלא שייך למחלקה (פיזיותרפיה): לפי הכתובת שלו, ובלי בית בכתובת — הבית הראשון
    select x.id into h from public.homes x where x.code = substring(j ->> 'path' from '[?&]home=([a-z0-9-]+)');
    new.home_id := coalesce(h, new.home_id, public.first_home());
  end if;

  -- דייר של בית אחר לא נרשם לפעילות, לנוכחות או לתור של הבית הזה
  if tg_table_name in ('activity_participants', 'activity_attendance', 'physio_appointments') and (j ->> 'resident_id') is not null then
    select x.home_id into r from public.residents x where x.id = (j ->> 'resident_id')::uuid;
    if r is not null and r is distinct from new.home_id then
      raise exception 'הדייר שייך לבית אבות אחר' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['activities', 'activity_attendance', 'activity_participants', 'announcements', 'calendar_sources',
    'department_media', 'physio_appointments', 'residents', 'screen_devices', 'screen_settings', 'ticker_messages',
    'voice_reminders', 'weekly_topics', 'tv_devices'] loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('drop trigger if exists set_home_id on public.%I', t);
    execute format('create trigger set_home_id before insert or update on public.%I for each row execute function public.set_home_id()', t);
  end loop;
end $$;

-- ── 4. ייחודיות בתוך הבית (תפריט לשבוע, נושא לשבוע, מפעיל, קישור צוות) ───────────────────
-- הייחודיות הישנה (על כל המערכת) נשארת עד 022, כדי שהגרסה הנוכחית של המערכת תמשיך לעבוד.
create unique index if not exists weekly_menus_home_week_day_meal_key on public.weekly_menus (home_id, week_start, day_index, meal);
create unique index if not exists annual_topics_home_week_key on public.annual_topics (home_id, week_start);
create unique index if not exists instructors_home_name_key on public.instructors (home_id, name);
create unique index if not exists staff_links_home_role_key on public.staff_links (home_id, role);

-- מפעיל שנכתב בפעילות נוסף לרשימת המפעילים — של הבית של הפעילות
create or replace function public.ensure_instructor_row() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  trimmed_name text := nullif(trim(new.instructor_name), '');
begin
  if trimmed_name is not null then
    insert into public.instructors (home_id, name, view_token)
    values (new.home_id, trimmed_name, md5(random()::text || clock_timestamp()::text || trimmed_name))
    on conflict (home_id, name) do update set view_token = coalesce(public.instructors.view_token, excluded.view_token);
  end if;
  return new;
end $$;

-- ייחודיות ישנה שמונעת בית שני. 022 מוחק אותה; כאן — רק בודקים
create or replace function public.homes_blockers() returns table(tbl text, idx text)
language sql stable set search_path = public, pg_temp as $$
  select t.relname::text, i.relname::text
  from pg_index x
  join pg_class i on i.oid = x.indexrelid
  join pg_class t on t.oid = x.indrelid
  join pg_namespace n on n.oid = t.relnamespace
  where n.nspname = 'public' and x.indisunique and not x.indisprimary
    and t.relname in ('weekly_menus', 'annual_topics', 'instructors', 'staff_links')
    and not exists (select 1 from pg_attribute a where a.attrelid = t.oid and a.attnum = any(x.indkey) and a.attname = 'home_id')
    and not exists (select 1 from pg_attribute a where a.attrelid = t.oid and a.attnum = any(x.indkey) and a.attname in ('view_token', 'token'))
$$;

create or replace function public.homes_ready() returns boolean
language sql stable set search_path = public, pg_temp as $$
  select not exists (select 1 from public.homes_blockers())
$$;

-- ── 5. פונקציות לאפליקציה ────────────────────────────────────────────────────────────
-- הבית של המשתמש המחובר (שם, לוגו)
create or replace function public.current_home() returns setof public.homes
language sql stable security definer set search_path = public, pg_temp as $$
  select * from public.homes where id = public.my_home()
$$;

-- האם הוגדר כבר מנהל כלשהו (לכניסה הראשונה למערכת חדשה)
create or replace function public.any_admin() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.admins)
$$;

-- חיבור טלוויזיה (אפליקציית אוטריקס) לבית של המנהל — לפי הקוד שמוצג בטלוויזיה
create or replace function public.claim_tv(p_code text, p_department uuid, p_kind text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  h uuid := public.my_home();
  r uuid;
begin
  if h is null then
    raise exception 'המשתמש לא שייך לבית אבות' using errcode = '42501';
  end if;
  if p_department is not null and not exists (select 1 from public.departments d where d.id = p_department and d.home_id = h) then
    raise exception 'המחלקה לא שייכת לבית האבות' using errcode = '42501';
  end if;
  update public.tv_devices t
     set home_id = h, department_id = p_department, kind = p_kind, claimed_at = now()
   where t.pair_code = p_code and t.token_hash is null and (t.home_id is null or t.home_id = h)
  returning t.id into r;
  return r;
end $$;

-- ── 6. מי רואה מה ───────────────────────────────────────────────────────────────────────
-- כל הטבלאות: מנהל מחובר — רק הבית שלו. מי שלא מחובר — רק מה שמוצג במסכים (כמו היום).
-- מוחקים את כל המדיניות הקודמת של הטבלאות (חלק ממנה נתן לכל מחובר לראות הכול) ובונים מחדש.
do $$
declare
  t text;
  p record;
  tenant text[] := array['departments', 'activities', 'activity_attendance', 'activity_participants', 'announcements',
    'annual_topics', 'calendar_sources', 'department_media', 'instructors', 'physio_appointments', 'residents',
    'screen_devices', 'screen_settings', 'staff_links', 'ticker_messages', 'voice_reminders', 'weekly_menus',
    'weekly_topics', 'tv_devices', 'admins'];
  shown text[] := array['activities', 'weekly_menus', 'screen_settings', 'department_media', 'annual_topics',
    'weekly_topics', 'screen_devices', 'departments', 'voice_reminders'];
begin
  foreach t in array tenant loop
    if to_regclass('public.' || t) is null then continue; end if;
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
    execute format('alter table public.%I enable row level security', t);
    if t = 'admins' then
      -- רשימת המנהלים: רק של הבית. הוספה והסרה — רק דרך השרת
      execute format('create policy %I on public.%I for select to authenticated using (home_id = (select public.my_home()))', t || '_home', t);
    else
      execute format('create policy %I on public.%I for all to authenticated using (home_id = (select public.my_home())) with check (home_id = (select public.my_home()))', t || '_home', t);
    end if;
    if t = any(shown) then
      execute format('create policy %I on public.%I for select to anon using (true)', t || '_read_anon', t);
    end if;
  end loop;
end $$;

-- בתי האבות: השם והלוגו גלויים (הם על המסכים). מנהל רואה את הבית שלו; הבעלים — את כולם.
alter table public.homes enable row level security;
revoke all on public.homes from anon, authenticated;
grant select on public.homes to anon, authenticated;
drop policy if exists homes_read_anon on public.homes;
create policy homes_read_anon on public.homes for select to anon using (true);
drop policy if exists homes_read_member on public.homes;
create policy homes_read_member on public.homes for select to authenticated
  using (id = (select public.my_home()) or (select public.is_owner()));

-- הבעלים ובחירת הבית — רק השרת
alter table public.platform_owners enable row level security;
alter table public.home_choice enable row level security;
revoke all on public.platform_owners from anon, authenticated;
revoke all on public.home_choice from anon, authenticated;

-- המסכים קוראים את עמודות המחלקה אחת-אחת (ראו 018) — גם את הבית
grant select (home_id) on public.departments to anon;

revoke all on function public.claim_tv(text, uuid, text) from public, anon;
grant execute on function public.claim_tv(text, uuid, text) to authenticated;
revoke all on function public.any_admin() from public, anon;
grant execute on function public.any_admin() to authenticated;
revoke all on function public.current_home() from public, anon;
grant execute on function public.current_home() to authenticated;

commit;

notify pgrst, 'reload schema';

-- ── בדיקה ───────────────────────────────────────────────────────────────────────────────
select 'בתי אבות' as "בדיקה", string_agg(name || ' (' || code || ')', ', ' order by created_at) as "תוצאה" from public.homes
union all
select 'שורות בלי בית',
       coalesce((select string_agg(x, ', ') from (
         select 'departments' as x where exists (select 1 from public.departments where home_id is null)
         union all select 'activities' where exists (select 1 from public.activities where home_id is null)
         union all select 'residents' where exists (select 1 from public.residents where home_id is null)
         union all select 'weekly_menus' where exists (select 1 from public.weekly_menus where home_id is null)
         union all select 'admins' where exists (select 1 from public.admins where home_id is null)
       ) s), 'אין — תקין')
union all
select 'מחובר שרואה הכול',
       coalesce((select string_agg(distinct tablename, ', ') from pg_policies
         where schemaname = 'public' and qual = 'true' and (roles && array['authenticated', 'public']::name[])), 'אין — תקין')
union all
select 'מנהלים לפי בית',
       (select string_agg(h.name || ': ' || (select count(*) from public.admins a where a.home_id = h.id), ', ') from public.homes h);
