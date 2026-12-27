package io.ettune.neo

import android.content.Context
import androidx.core.content.edit

/** Stores only the server-issued opaque session reference. */
class SessionStore(context: Context) {
    private val prefs = context.getSharedPreferences("neo_session", Context.MODE_PRIVATE)
    fun load(): String? = prefs.getString("token", null)?.takeIf { it.matches(Regex("[a-f0-9]{64}")) }
    fun save(token: String): Boolean { if (!token.matches(Regex("[a-f0-9]{64}"))) return false; prefs.edit { putString("token", token) }; return true }
    fun clear() = prefs.edit { remove("token") }
}
