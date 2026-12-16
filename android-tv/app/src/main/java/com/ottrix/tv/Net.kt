package com.ottrix.tv

import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/** תשובה מהשרת: קוד (0 = אין חיבור) והתוכן */
data class Reply(val code: Int, val json: JSONObject?)

/** בקשות לשרת של המערכת. רק מתוך תהליך ברקע — לא מהתהליך הראשי */
object Net {
    fun post(url: String, body: JSONObject, token: String? = null): Reply {
        var conn: HttpURLConnection? = null
        return try {
            conn = (URL(url).openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = 15_000
                readTimeout = 20_000
                doOutput = true
                useCaches = false
                setRequestProperty("Content-Type", "application/json; charset=utf-8")
                setRequestProperty("Accept", "application/json")
                if (token != null) setRequestProperty("Authorization", "Bearer $token")
            }
            conn.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val text = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
            Reply(code, try { JSONObject(text) } catch (e: Exception) { null })
        } catch (e: Exception) {
            Reply(0, null)
        } finally {
            conn?.disconnect()
        }
    }
}
