-- 019 — קישורים אישיים חדשים לכולם
--
-- עד שלב ב' (018) כל מי שהחזיק את המפתח הציבורי יכול היה לקרוא את הקישורים האישיים מהמסד.
-- כאן כל הקישורים מתחלפים, והישנים מפסיקים לעבוד מיד.
--
-- ⚠ להריץ אחרי 018, ורק כשמוכנים לשלוח לצוות את הקישורים החדשים. הם מופיעים בניהול:
--   • הדיאטנית — "תפריט שבועי";  הפיזיותרפיה — "פיזיותרפיה"
--   • המפעילים — "מפעילים";  מדריכות התעסוקה — "מדריכות תעסוקה"
--   • הגדרות מסך ההתמצאות — "מסכי התמצאות"
--   • מסך התמצאות שפתוח בכתובת הארוכה (‎/orientation/…‎) מפסיק לעבוד — מעבירים אותו לכתובת הקצרה
--     ‎/o/<קוד המחלקה>‎, שלא משתנה.

begin;

update public.staff_links set token = gen_random_uuid();
update public.instructors set view_token = gen_random_uuid()::text;
update public.departments set view_token = gen_random_uuid()::text;

commit;

select 'קישורי צוות' as "מה התחלף", count(*) as "כמה" from public.staff_links
union all select 'מפעילים', count(*) from public.instructors
union all select 'מחלקות', count(*) from public.departments;
