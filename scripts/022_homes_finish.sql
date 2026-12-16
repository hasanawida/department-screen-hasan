-- 022 — כמה בתי אבות במערכת אחת. שלב ב': פותחים את האפשרות לבית שני.
--
-- ⚠ להריץ רק אחרי 021, ורק אחרי שהגרסה החדשה של המערכת (עם דף הכניסה של אוטריקס) עלתה לאוויר.
--   הגרסה הקודמת של המערכת שומרת תפריט ונושאים לפי הייחודיות הישנה — אחרי הקובץ הזה היא כבר לא תעבוד.
--
-- מה הקובץ עושה: מוחק את הייחודיות הישנה "על כל המערכת" — תפריט אחד לשבוע, נושא אחד לשבוע,
-- מפעיל אחד בכל שם וקישור אחד לדיאטנית ולפיזיותרפיה. מעכשיו זה "אחד בכל בית" (נבנה ב-021).
-- לא מוחק נתונים. בטוח להריץ שוב.

begin;

do $$
declare
  b record;
  con text;
begin
  if to_regprocedure('public.homes_blockers()') is null then
    raise exception 'קודם מריצים את 021_homes.sql';
  end if;
  for b in select * from public.homes_blockers() loop
    select c.conname into con from pg_constraint c
      where c.conrelid = ('public.' || b.tbl)::regclass and c.conindid = ('public.' || b.idx)::regclass;
    if con is not null then
      execute format('alter table public.%I drop constraint %I', b.tbl, con);
    else
      execute format('drop index public.%I', b.idx);
    end if;
    con := null;
  end loop;
end $$;

commit;

notify pgrst, 'reload schema';

select case when public.homes_ready() then 'תקין — אפשר להוסיף בתי אבות'
            else 'עדיין יש ייחודיות ישנה: ' || (select string_agg(tbl || '.' || idx, ', ') from public.homes_blockers()) end as "בדיקה";
