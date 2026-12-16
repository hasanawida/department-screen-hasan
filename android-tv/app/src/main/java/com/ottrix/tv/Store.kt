package com.ottrix.tv

import android.content.Context
import android.util.Base64
import java.security.SecureRandom

/** מה שהאפליקציה זוכרת בין הפעלות: המפתח שלה, הסוד של החיבור, ומה היא מציגה */
class Store(context: Context) {
    private val p = context.getSharedPreferences("ottrix_tv", Context.MODE_PRIVATE)

    /** המפתח הקבוע מהשרת (אחרי החיבור) */
    var token: String?
        get() = p.getString("token", null)
        set(v) = p.edit().putString("token", v).apply()

    /** הסוד של החיבור (עד שהמנהל מקליד את הקוד) */
    var pairSecret: String?
        get() = p.getString("pair_secret", null)
        set(v) = p.edit().putString("pair_secret", v).apply()

    /** הכתובת האחרונה שהשרת אמר להציג — כך המסך עולה מיד גם בלי רשת */
    var path: String?
        get() = p.getString("path", null)
        set(v) = p.edit().putString("path", v).apply()

    /** המזהה של הטלוויזיה בטבלת המסכים */
    var rowId: String?
        get() = p.getString("row_id", null)
        set(v) = p.edit().putString("row_id", v).apply()

    /** שם המחלקה (לפרטי המכשיר) */
    var department: String?
        get() = p.getString("department", null)
        set(v) = p.edit().putString("department", v).apply()

    /** כל כמה שניות לדווח לשרת (השרת קובע; 0 — עוד לא קבע) */
    var pingSeconds: Int
        get() = p.getInt("ping_seconds", 0)
        set(v) = p.edit().putInt("ping_seconds", v).apply()

    /** עד מתי לא לחזור ללוח (אחרי יציאה מכוונת מהתפריט) */
    var returnPausedUntil: Long
        get() = p.getLong("return_paused_until", 0)
        set(v) = p.edit().putLong("return_paused_until", v).apply()

    fun clearPairing() {
        p.edit().remove("token").remove("path").remove("row_id").remove("department").remove("pair_secret").apply()
    }

    companion object {
        /** מחרוזת אקראית: אותיות, ספרות, מקף וקו תחתון */
        fun randomKey(bytes: Int = 32): String {
            val b = ByteArray(bytes)
            SecureRandom().nextBytes(b)
            return Base64.encodeToString(b, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
        }
    }
}
