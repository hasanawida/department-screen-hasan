-- 023 — האחסון (תמונות וקבצים): כל בית אבות משנה ומוחק רק את הקבצים שלו.
--
-- מריצים פעם אחת ב-Supabase ← SQL Editor, אחרי 021. בטוח להריץ שוב. לא מוחק ולא מזיז קבצים.
--
-- עד היום כל מנהל מחובר היה יכול להעלות, להחליף ולמחוק כל קובץ באחסון — גם של בית אבות אחר.
-- מעכשיו:
--   • קובץ חדש נשמר בתיקייה של הבית: homes/<מזהה הבית>/… (המערכת עושה את זה לבד).
--   • מנהל מעלה, מחליף ומוחק רק בתיקייה של הבית שלו.
--   • הקבצים שהועלו עד היום (בלי תיקיית בית) שייכים לבית הראשון, ורק המנהלים שלו משנים אותם.
--   • הצפייה לא משתנה: התמונות ממשיכות להופיע במסכים כמו קודם.

begin;

-- האם המשתמש המחובר רשאי לשנות את הקובץ הזה
create or replace function public.can_write_file(p_name text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select case
    when public.my_home() is null then false
    when p_name like 'homes/%' then p_name like 'homes/' || public.my_home()::text || '/%'
    else public.my_home() = public.first_home()
  end
$$;
revoke all on function public.can_write_file(text) from public, anon;
grant execute on function public.can_write_file(text) to authenticated;

drop policy if exists "department_media_admin_insert" on storage.objects;
drop policy if exists "department_media_admin_update" on storage.objects;
drop policy if exists "department_media_admin_delete" on storage.objects;
create policy "department_media_admin_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'department-media' and public.can_write_file(name));
create policy "department_media_admin_update" on storage.objects for update to authenticated
  using (bucket_id = 'department-media' and public.can_write_file(name))
  with check (bucket_id = 'department-media' and public.can_write_file(name));
create policy "department_media_admin_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'department-media' and public.can_write_file(name));

commit;

select policyname as "מדיניות", cmd as "פעולה",
       case when coalesce(qual, '') || coalesce(with_check, '') like '%can_write_file%' then 'תקין — לפי בית' else 'בלי הגבלה לפי בית' end as "בדיקה"
from pg_policies where schemaname = 'storage' and tablename = 'objects' and cmd <> 'SELECT'
order by cmd;
