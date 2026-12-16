-- 020 — אפליקציית הטלוויזיה (אוטריקס TV)
-- מריצים פעם אחת ב-Supabase ← SQL Editor. בטוח להריץ שוב (כל שלב בודק אם כבר בוצע).
-- לא משנה ולא מוחק נתונים קיימים — רק מוסיף טבלה חדשה.
--
-- הטבלה שומרת את הטלוויזיות שהאפליקציה מותקנת בהן: קוד החיבור (בזמן החיבור), המחלקה שהן מציגות,
-- והדיווח האחרון מהמכשיר עצמו (דגם, רשת, הגדרות השינה, אירועים כמו "המסך כבה").
-- רק מנהלים מחוברים קוראים וכותבים בה. האפליקציה לא ניגשת אליה ישירות: היא מדברת רק עם השרת
-- (‎/api/tv‎), שבודק את המפתח הסודי שלה. המפתח נשמר כאן רק כטביעה (hash), לא המפתח עצמו.

create table if not exists public.tv_devices (
  id uuid primary key default gen_random_uuid(),
  -- בזמן החיבור: הקוד שמוצג בטלוויזיה, והטביעה של הסוד שהטלוויזיה שומרת אצלה
  pair_code text unique,
  pair_secret_hash text unique,
  -- אחרי החיבור: הטביעה של המפתח הקבוע של הטלוויזיה
  token_hash text unique,
  department_id uuid references public.departments(id) on delete set null,
  kind text not null default 'department',
  label text,
  info jsonb not null default '{}'::jsonb,
  events jsonb not null default '[]'::jsonb,
  -- פקודה שמחכה לטלוויזיה (למשל טעינה מחדש), נמסרת בדיווח הבא שלה
  command text,
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  paired_at timestamptz,
  last_seen timestamptz
);

alter table public.tv_devices drop constraint if exists tv_devices_kind_check;
alter table public.tv_devices add constraint tv_devices_kind_check check (kind in ('department', 'orientation', 'physio'));

-- רק מנהלים מחוברים; מי שלא מחובר לא רואה את הטבלה בכלל
alter table public.tv_devices enable row level security;
revoke all on public.tv_devices from anon;
grant select, insert, update, delete on public.tv_devices to authenticated;
drop policy if exists tv_devices_admin_all on public.tv_devices;
create policy tv_devices_admin_all on public.tv_devices for all to authenticated using (true) with check (true);

-- בדיקה: הטבלה קיימת, ומי שלא מחובר לא יכול לקרוא אותה
select 'tv_devices' as what,
       case when has_table_privilege('anon', 'public.tv_devices', 'SELECT') then 'גלויה למי שלא מחובר — לא תקין'
            else 'תקין' end as value;
