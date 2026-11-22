// תמונה לכל מנה בתפריט, לפי המילים שבשורה (כמו האייקונים של הפעילויות).
// הסדר חשוב: הכללים הספציפיים קודם ("מרק אפונה" לפני "אפונה", "קציצות דגים" לפני "דג").
// אפשר להחליף תמונות, לשנות מילים ולהוסיף מנות בעמוד "אייקונים ותמונות".

import type { IconConfig } from "./icon-config";

/**
 * first — נבדק לפני כולם (למשל "ארוחת ליל שישי").
 * weak — רק אם שום מנה אחרת לא מתאימה (ביסקוויט, לחם, סלט כללי — מופיעים ליד מנות אחרות).
 */
export type DishType = { key: string; label: string; words: string[]; first?: boolean; weak?: boolean };

export const DISH_TYPES: DishType[] = [
  { key: "shabbat-dinner", label: "ארוחת ליל שישי", words: ["ליל שישי"], first: true },
  // מנות טחונות: פירות ומעדנים — לפי מה שהם; כל השאר — תמונת "מנה טחונה".
  // "רסק" של ירק בתוך מנה טחונה ("מרק, דג, רסק ירקות, פירה") נשאר מנה טחונה, ולכן רק רסק של פרי נבדק לפני כולם
  { key: "fruit-puree", label: "רסק פירות", words: ["רסק פירות", "רסק פרי", "רסק תפוח", "רסק תפו\"ע", "רסק תפו״ע", "רסק אגס", "רסק בננ"], first: true },
  // "מעדן" ביחיד נכתב בנ' סופית, ולכן הוא מילה נפרדת מ"מעדנ" (מעדנים, מעדני)
  { key: "dairy", label: "מעדנים ויוגורט", words: ["טחונה: מעדנ", "טחונה: מעדן"], first: true },
  { key: "dairy", label: "מעדנים ויוגורט", words: ["מעדנ", "מעדן", "יוגורט"] },
  { key: "pureed", label: "מנה טחונה", words: ["טחונ"] },
  { key: "fruit-puree", label: "רסק פירות", words: ["רסק"] },
  // מרקים
  { key: "noodle-soup", label: "מרק אטריות", words: ["מרק אטריות", "מרק צח + אטריות", "מרק צח עם אטריות", "מרק צח ואטריות", "מרק צח אטריות"] },
  { key: "pea-soup", label: "מרק אפונה", words: ["מרק אפונה"] },
  { key: "barley-soup", label: "מרק גריסים", words: ["מרק גריסי", "גריסי", "גריסים"] },
  { key: "harira", label: "מרק חרירה", words: ["מרק חרירה", "חרירה"] },
  { key: "tomato-soup", label: "מרק עגבניות", words: ["מרק עגבניות"] },
  { key: "bean-soup", label: "מרק שעועית", words: ["מרק שעועית"] },
  { key: "green-lentil-soup", label: "מרק עדשים ירוקות", words: ["מרק עדשים ירוקות", "מרק עדשים חומות", "מרק עדשים שחורות"] },
  { key: "lentil-soup", label: "מרק עדשים", words: ["מרק עדשים"] },
  { key: "mushroom-soup", label: "מרק פטריות", words: ["מרק פטריות"] },
  { key: "borscht", label: "בורשט", words: ["מרק בורשט", "מרק סלק", "בורשט"] },
  { key: "chickpea-soup", label: "מרק חומוס", words: ["מרק חומוס", "מרק גרגירי חומוס"] },
  { key: "orange-soup", label: "מרק כתום", words: ["מרק כתום", "מרק גזר", "מרק דלעת", "מרק בטטה"] },
  { key: "clear-soup", label: "מרק צח", words: ["מרק צח", "מרק עוף"] },
  { key: "veg-soup", label: "מרק ירקות", words: ["מרק"] },
  // סלטים מיוחדים
  { key: "coleslaw", label: "קולסלאו", words: ["קולסלאו", "סלט כרוב"] },
  { key: "mayo-salad", label: "סלט מיונז", words: ["מיונז"] },
  { key: "beet-salad", label: "סלט סלק", words: ["סלק"] },
  { key: "eggplant-salad", label: "סלט חצילים", words: ["חציל"] },
  { key: "antipasti", label: "אנטיפסטי", words: ["אנטיפסטי"] },
  // מנות עיקריות
  { key: "chicken-balls", label: "קציצות עוף", words: ["קציצות עוף"] },
  { key: "fish-balls", label: "קציצות דגים", words: ["קציצות דג"] },
  { key: "beef-balls", label: "קציצות בקר", words: ["קציצות בקר", "כדורי בשר", "קציצות"] },
  { key: "baked-fish", label: "דג בתנור", words: ["דג בתנור", "דג מושט בתנור", "דג ברוטב", "דג מושט ברוטב", "דג בעשבי", "דג אפוי"] },
  { key: "fried-fish", label: "דג", words: ["דג"] },
  { key: "tongue", label: "לשון", words: ["לשון"] },
  { key: "kreplach", label: "קרפלך", words: ["קרפלך"] },
  { key: "schnitzel", label: "שניצל", words: ["שניצל"] },
  { key: "shawarma", label: "שווארמה", words: ["שווארמה", "שוארמה"] },
  { key: "sausages", label: "נקניקיות", words: ["נקניקי"] },
  { key: "hamburger", label: "המבורגר", words: ["המבורגר"] },
  { key: "stroganoff", label: "סטרוגנוף", words: ["סטרוגנוף"] },
  { key: "roast-beef", label: "צלי בקר", words: ["צלי בקר", "צלי כתף", "בשר צלי"] },
  { key: "stuffed-pepper", label: "פלפל ממולא", words: ["פלפל ממולא", "פלפלים ממולאים", "ממולאים"] },
  { key: "moussaka", label: "מוסקה", words: ["מוסקה"] },
  { key: "chicken-breast", label: "חזה עוף", words: ["חזה עוף", "נתחוני חזה"] },
  { key: "chicken", label: "עוף", words: ["עוף", "פרגית"] },
  // ביצים ודייסות
  { key: "omelette", label: "חביתה", words: ["חביתה", "חביתת"] },
  { key: "eggs", label: "ביצים", words: ["ביצ"] },
  { key: "semolina", label: "דייסת סולת", words: ["סולת"] },
  { key: "oatmeal", label: "דייסת קוואקר", words: ["קוואקר", "שיבולת"] },
  { key: "oatmeal", label: "דייסת קוואקר", words: ["דייסה"], weak: true },
  { key: "cheeses", label: "גבינות", words: ["גבינ", "קוטג"] },
  { key: "jelly", label: "ג'לי", words: ["ג'לי", "ג׳לי", "גלי"] },
  // פחמימות
  { key: "rice-porridge", label: "דייסת אורז", words: ["דייסה: אורז", "דייסת אורז"] },
  // "אורז מג'דרה" — מג'דרה; "אורז" סתם — אורז לבן (בתיקו קובע הסדר ברשימה, ולכן המג'דרה קודם)
  { key: "rice", label: "מג'דרה", words: ["אורז מג'דרה", "אורז מג׳דרה", "אורז מגדרה", "מג'דרה", "מג׳דרה", "מגדרה"] },
  { key: "white-rice", label: "אורז", words: ["אורז"] },
  { key: "bulgur", label: "בורגול", words: ["בורגול"] },
  { key: "cholent", label: "חמין", words: ["חמין"] },
  { key: "quinoa", label: "קינואה", words: ["קינואה"] },
  { key: "buckwheat", label: "כוסמת", words: ["כוסמת"] },
  { key: "fries", label: "צ'יפס", words: ["צ'יפס", "צ׳יפס", "ציפס"] },
  { key: "roasted-potatoes", label: "תפוחי אדמה בתנור", words: ["תפו\"א בתנור", "תפו״א בתנור", "תפוחי אדמה בתנור", "תפו\"א ובטטה", "תפו״א ובטטה", "תפודים בתנור"] },
  { key: "potato-gratin", label: "תפוחי אדמה מוקרמים", words: ["תפו\"א מוקרם", "תפו״א מוקרם", "תפוחי אדמה מוקרמים", "גראטן"] },
  { key: "latkes", label: "לביבות", words: ["לביבות", "לביבה", "לטקס"] },
  { key: "croquettes", label: "קרוקטים", words: ["קרוקט"] },
  { key: "gvetch", label: "תבשיל ירקות (גבץ')", words: ["ירקות לקוסקוס", "גבץ"] },
  { key: "couscous", label: "קוסקוס", words: ["קוסקוס"] },
  { key: "ptitim", label: "פתיתים", words: ["פתיתים"] },
  { key: "pasta-tomato", label: "פסטה ברוטב עגבניות", words: ["פסטה ברוטב עגבניות", "פסטה ברוטב אדום", "פסטה אדומה", "ספגטי"] },
  { key: "pasta", label: "פסטה", words: ["פסטה"] },
  { key: "pizza", label: "פיצה", words: ["פיצה"] },
  { key: "borekas", label: "בורקס", words: ["בורק"] },
  // קוגל (פשטידת אטריות) לפני פשטידה סתם — "פשטידת קיגל" היא קוגל, "פשטידת פטריות" היא פשטידת ירקות
  { key: "kugel", label: "קוגל (פשטידת אטריות)", words: ["פשטידת קיגל", "פשטידת קוגל", "פשטידת אטריות", "פשטידת פסטה", "קיגל", "קוגל"] },
  { key: "pashtida", label: "פשטידה", words: ["פשטיד"] },
  { key: "pancakes", label: "פנקייק", words: ["פנקייק"] },
  { key: "french-toast", label: "לחם מטוגן", words: ["לחם מטוגן", "פרנץ' טוסט"] },
  { key: "mashed", label: "פירה", words: ["פירה"] },
  // ירקות מבושלים
  { key: "peas", label: "אפונה", words: ["אפונה"] },
  { key: "green-beans", label: "שעועית ירוקה", words: ["שעועית ירוקה"] },
  { key: "yellow-beans", label: "שעועית צהובה", words: ["שעועית צהובה"] },
  // "כרובית" מכילה את "כרוב" — לכן ברוקולי וכרובית לפני כרוב מבושל
  { key: "broccoli", label: "ברוקולי וכרובית", words: ["ברוקולי", "כרובית"] },
  { key: "cabbage", label: "כרוב מבושל", words: ["כרוב"] },
  { key: "chinese-veg", label: "ירקות מוקפצים", words: ["לקט ירקות", "ירקות סיני", "ירקות מוקפצים"] },
  { key: "okra", label: "במיה", words: ["במיה", "במיות"] },
  { key: "tzimmes", label: "גזר מבושל (צימס)", words: ["צימס", "צימעס", "גזר גמדי", "גזר מבושל", "גזר מזוגג"] },
  { key: "zucchini", label: "קישואים", words: ["קישוא"] },
  { key: "salad", label: "סלט ירקות", words: ["סלט"], weak: true },
  { key: "spreads", label: "ממרחים", words: ["ממרח", "ריבה", "חומוס", "טחינה"] },
  // פירות וקינוחים
  { key: "compote", label: "לפתן", words: ["לפתן"] },
  { key: "fruit-cocktail", label: "קוקטייל פירות", words: ["קוקטייל פירות", "סלט פירות"] },
  { key: "baked-apple", label: "תפוח אפוי", words: ["תפו\"ע אפוי", "תפו״ע אפוי", "תפוח אפוי", "תפוחים אפויים"] },
  { key: "banana", label: "בננה", words: ["בננה"] },
  { key: "clementine", label: "קלמנטינה", words: ["קלמנטינ"] },
  { key: "pear", label: "אגס", words: ["אגס"] },
  { key: "krembo", label: "קרמבו", words: ["קרמבו"] },
  { key: "nougat", label: "חטיף נוגט", words: ["נוגט"] },
  { key: "peanut-puffs", label: "במבה", words: ["במבה"] },
  { key: "croissant", label: "קרואסון", words: ["קרואסון"] },
  { key: "yeast-cake", label: "עוגת שמרים", words: ["עוגת שמרים", "שמרים"] },
  { key: "cake", label: "עוגה", words: ["עוגה", "עוגת"] },
  { key: "biscuits", label: "ביסקוויטים", words: ["ביסקוויט", "קרקר"], weak: true },
  { key: "challah", label: "חלה ולחם", words: ["חלה", "לחם"], weak: true },
];

/** הכלל הראשי של כל מנה: הרגיל (לא first ולא weak) אם יש כזה, אחרת היחיד שיש */
const MAIN_RULE = new Map<string, DishType>();
for (const d of DISH_TYPES) {
  const cur = MAIN_RULE.get(d.key);
  if (!cur || ((cur.first || cur.weak) && !d.first && !d.weak)) MAIN_RULE.set(d.key, d);
}

export const defaultDishImage = (key: string) => `/dishes/${key}.jpg`;

/** בחירה ידנית של "בלי תמונה" לשורה בתפריט */
export const DISH_NONE = "none";

/** הזיהוי האוטומטי בלבד (בלי הבחירה הידנית לשורה) — להצגה בבורר */
export function autoDishKey(line: string, cfg?: IconConfig): string | null {
  const lines = cfg?.dishes?.lines;
  if (!lines) return dishKey(line, cfg);
  return dishKey(line, { ...cfg, dishes: { ...cfg?.dishes, lines: {} } });
}

/** איזו מנה מתאימה לשורה בתפריט. null — אין תמונה מתאימה (עדיף בלי תמונה מאשר תמונה לא נכונה) */
export function dishKey(line: string, cfg?: IconConfig): string | null {
  const t = line.trim();
  if (!t) return null;
  // בחירה ידנית לשורה הזו (מהטופס של התפריט)
  const manual = cfg?.dishes?.lines?.[t];
  if (manual === DISH_NONE) return null;
  if (manual && (DISH_TYPES.some(d => d.key === manual) || cfg?.dishes?.custom?.some(c => c.key === manual))) return manual;
  for (const c of cfg?.dishes?.custom ?? []) if (c.words?.some(w => w.trim() && t.includes(w.trim()))) return c.key;
  const pos = (d: DishType) => {
    // מילים שנערכו בניהול מחליפות את המילים של הכלל הראשי של המנה. כללי עזר של אותה מנה
    // (first / weak — למשל "טחונה: מעדן", או "דייסה" סתם) נשארים עם המילים שלהם, אחרת העריכה הייתה משנה גם את סדר העדיפויות
    const edited = MAIN_RULE.get(d.key) === d ? cfg?.dishes?.types?.[d.key]?.words : null;
    const words = edited ?? d.words;
    let best = -1;
    for (const w of words) { const i = w.trim() ? t.indexOf(w.trim()) : -1; if (i >= 0 && (best < 0 || i < best)) best = i; }
    return best;
  };
  for (const d of DISH_TYPES) if (d.first && pos(d) >= 0) return d.key;
  // המנה שמופיעה ראשונה בשורה ("פרגית צלויה, ... קציצות עוף" — עוף); בתיקו — לפי הסדר ברשימה
  let pick: string | null = null, at = Infinity;
  for (const d of DISH_TYPES) {
    if (d.first || d.weak) continue;
    const i = pos(d);
    if (i >= 0 && i < at) { at = i; pick = d.key; }
  }
  if (pick) return pick;
  for (const d of DISH_TYPES) if (d.weak && pos(d) >= 0) return d.key;
  return null;
}

/** המנות לעריכה בניהול (בלי כפילויות של אותו מפתח) */
export const DISH_LIST: { key: string; label: string; words: string[] }[] = (() => {
  const out: { key: string; label: string; words: string[] }[] = [];
  for (const d of DISH_TYPES) {
    const cur = out.find(x => x.key === d.key);
    if (cur) cur.words.push(...d.words); else out.push({ key: d.key, label: d.label, words: [...d.words] });
  }
  return out;
})();

export function dishImage(key: string, cfg?: IconConfig): string {
  const custom = cfg?.dishes?.custom?.find(c => c.key === key);
  if (custom?.image) return custom.image;
  return cfg?.dishes?.types?.[key]?.image || defaultDishImage(key);
}

export const dishLabel = (key: string, cfg?: IconConfig) =>
  DISH_TYPES.find(d => d.key === key)?.label ?? cfg?.dishes?.custom?.find(c => c.key === key)?.label ?? key;
