-- 018 — סגירת הגישה הישירה למסד למי שלא מחובר (שלב ב' של הקשחת האבטחה)
--
-- ⚠ להריץ רק אחרי שהגרסה שבה עמודי הקישור האישי עובדים דרך השרת (‎/api/link‎) עלתה לאוויר.
--   לפני כן עמודי הדיאטנית, הפיזיותרפיה והנוכחות היו מפסיקים לעבוד.
--
-- המפתח הציבורי של המסד נמצא בכל דפדפן שפותח מסך. עד עכשיו הוא פתח כמעט הכול.
-- אחרי הקובץ הזה, מי שלא מחובר:
--   • קורא רק את מה שמוצג במסכים: פעילויות, תפריט, הגדרות מסך, תמונות, נושאים, מצב המסכים,
--     ומחלקות — בלי הקישור הסודי של המחלקה (view_token).
--   • לא קורא בכלל: דיירים, נוכחות, רישום לפעילויות, פיזיותרפיה, מפעילים (טלפונים ומיילים),
--     קישורי הצוות, המנהלים, ויומנים חיצוניים.
--   • לא כותב שום דבר. המסכים מדווחים שהם דולקים דרך הפונקציה screen_ping בלבד.
--   • לא מעלה ולא מוחק קבצים באחסון.
-- עמודי הקישור האישי עובדים דרך השרת, שבודק את הקישור. המנהלים המחוברים — בלי שינוי.
--
-- אפשר להריץ שוב; התוצאה זהה. בסוף מוצגת טבלה קצרה של מה שמותר עכשיו בלי התחברות.

begin;

-- ── 1. אין כתיבה למי שלא מחובר ─────────────────────────────────────────────────────────────
revoke insert, update, delete, truncate, references, trigger on all tables in schema public from anon;

-- ── 2. אין קריאה של מידע אישי ושל קישורים ────────────────────────────────────────────────
do $$
declare t text;
begin
  foreach t in array array['residents', 'activity_attendance', 'activity_participants', 'physio_appointments',
                           'instructors', 'staff_links', 'admins', 'announcements', 'ticker_messages', 'calendar_sources'] loop
    if to_regclass('public.' || t) is not null then
      execute format('revoke all on public.%I from anon', t);
    end if;
  end loop;
end $$;

-- ── 3. מחלקות: כל העמודות חוץ מהקישור הסודי ─────────────────────────────────────────────
-- (עמודה חדשה שתתווסף למחלקות לא תהיה גלויה למסכים עד שמריצים את הקובץ הזה שוב)
do $$
declare cols text;
begin
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into cols
  from information_schema.columns
  where table_schema = 'public' and table_name = 'departments' and column_name <> 'view_token';
  execute 'revoke all on public.departments from anon';
  execute format('grant select (%s) on public.departments to anon', cols);
end $$;

-- ── 4. מה שהמסכים קוראים ────────────────────────────────────────────────────────────────
do $$
declare t text;
begin
  foreach t in array array['activities', 'weekly_menus', 'screen_settings', 'department_media', 'annual_topics',
                           'weekly_topics', 'screen_devices', 'voice_reminders'] loop
    if to_regclass('public.' || t) is not null then
      execute format('grant select on public.%I to anon', t);
    end if;
  end loop;
end $$;

-- ── 5. מדיניות השורות (RLS): בלי "הכול לכולם" ─────────────────────────────────────────
do $$
declare r record; t text;
begin
  -- מדיניות ישנה שנתנה למי שלא מחובר לקרוא ולכתוב הכול
  for r in select * from (values
      ('activities', 'activities_all'), ('activity_attendance', 'activity_attendance_all'),
      ('activity_participants', 'activity_participants_public_read'), ('announcements', 'announcements_all'),
      ('annual_topics', 'annual_topics_all'), ('calendar_sources', 'calendar_sources_all'),
      ('departments', 'allow_all_updates'), ('departments', 'departments_all'),
      ('instructors', 'instructors_public_read'), ('physio_appointments', 'physio_appointments_all'),
      ('residents', 'residents_public_read'), ('screen_devices', 'screen_devices_all'),
      ('screen_settings', 'screen_settings_all'), ('staff_links', 'staff_links_all'),
      ('staff_links', 'staff_links_public_read'), ('ticker_messages', 'ticker_all'),
      ('weekly_menus', 'weekly_menus_all'), ('weekly_topics', 'weekly_topics_all')
    ) as v(tbl, pol)
  loop
    if to_regclass('public.' || r.tbl) is not null then
      execute format('drop policy if exists %I on public.%I', r.pol, r.tbl);
    end if;
  end loop;

  -- קריאה לכולם — רק מה שמוצג במסכים
  foreach t in array array['activities', 'weekly_menus', 'screen_settings', 'department_media', 'annual_topics',
                           'weekly_topics', 'screen_devices', 'departments', 'voice_reminders'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop policy if exists %I on public.%I', t || '_read_public', t);
      execute format('create policy %I on public.%I for select to anon, authenticated using (true)', t || '_read_public', t);
    end if;
  end loop;

  -- מנהלים מחוברים — הכול, כמו קודם
  foreach t in array array['activities', 'activity_attendance', 'activity_participants', 'annual_topics', 'calendar_sources',
                           'department_media', 'departments', 'instructors', 'physio_appointments', 'residents',
                           'screen_devices', 'screen_settings', 'staff_links', 'weekly_menus', 'weekly_topics',
                           'announcements', 'ticker_messages', 'voice_reminders'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop policy if exists %I on public.%I', t || '_admin_all', t);
      execute format('create policy %I on public.%I for all to authenticated using (true) with check (true)', t || '_admin_all', t);
    end if;
  end loop;
end $$;

-- ── 6. המסכים ──────────────────────────────────────────────────────────────────────────
-- דיווח "המסך דולק": רץ בהרשאות של הפונקציה, כך שאין צורך לתת למי שלא מחובר לכתוב בטבלת המסכים
alter function public.screen_ping(text, text, text, uuid, text, jsonb, text) security definer set search_path = public, pg_temp;
-- "רענון מסך" — רק מהניהול
revoke execute on function public.screen_reload(text[]) from public, anon;
grant execute on function public.screen_reload(text[]) to authenticated;

commit;

-- ── 7. האחסון (תמונות): העלאה, שינוי ומחיקה — רק למנהלים מחוברים ──────────────────────
-- (הדיאטנית מעלה תמונה של מנה דרך השרת, שנותן כתובת העלאה חד-פעמית.)
do $$
declare p record;
begin
  for p in
    select policyname from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')
      and roles && array['anon', 'public']::name[]
  loop
    execute format('drop policy %I on storage.objects', p.policyname);
  end loop;

  drop policy if exists "department_media_read" on storage.objects;
  drop policy if exists "department_media_admin_insert" on storage.objects;
  drop policy if exists "department_media_admin_update" on storage.objects;
  drop policy if exists "department_media_admin_delete" on storage.objects;
  create policy "department_media_read" on storage.objects for select to anon, authenticated
    using (bucket_id = 'department-media');
  create policy "department_media_admin_insert" on storage.objects for insert to authenticated
    with check (bucket_id = 'department-media');
  create policy "department_media_admin_update" on storage.objects for update to authenticated
    using (bucket_id = 'department-media') with check (bucket_id = 'department-media');
  create policy "department_media_admin_delete" on storage.objects for delete to authenticated
    using (bucket_id = 'department-media');
exception when insufficient_privilege then
  raise notice 'לא היה אפשר לשנות את ההרשאות של האחסון: %', sqlerrm;
end $$;

-- רק תמונות ו-PDF, עד 20MB לקובץ (כמו בקובץ 016, למקרה שהוא לא הורץ)
do $$
begin
  update storage.buckets
  set file_size_limit = 20971520, allowed_mime_types = array['image/*', 'application/pdf']
  where id = 'department-media';
exception when insufficient_privilege then
  raise notice 'לא היה אפשר להגביל את סוגי הקבצים באחסון: %', sqlerrm;
end $$;

notify pgrst, 'reload schema';

-- ── בדיקה: מה מותר עכשיו בלי התחברות ─────────────────────────────────────────────────────
select 'קריאה בלי התחברות' as "בדיקה",
       string_agg(tablename, ', ' order by tablename) as "תוצאה"
from pg_tables
where schemaname = 'public' and has_table_privilege('anon', format('%I.%I', schemaname, tablename), 'SELECT')
union all
select 'כתיבה בלי התחברות',
       coalesce(string_agg(tablename, ', ' order by tablename), 'אין — תקין')
from pg_tables
where schemaname = 'public'
  and (has_table_privilege('anon', format('%I.%I', schemaname, tablename), 'INSERT')
       or has_any_column_privilege('anon', format('%I.%I', schemaname, tablename), 'UPDATE')
       or has_table_privilege('anon', format('%I.%I', schemaname, tablename), 'DELETE'))
union all
select 'מחלקות בלי התחברות',
       case when has_column_privilege('anon', 'public.departments', 'view_token', 'SELECT') then 'הקישור הסודי גלוי — לא תקין'
            when has_any_column_privilege('anon', 'public.departments', 'SELECT') then 'גלויות, בלי הקישור הסודי — תקין'
            else 'לא גלויות — המסכים לא יעבדו' end
union all
select 'העלאה לאחסון בלי התחברות',
       coalesce(string_agg(policyname, ', '), 'אין — תקין')
from pg_policies
where schemaname = 'storage' and tablename = 'objects'
  and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL') and roles && array['anon', 'public']::name[];
