package io.ettune.neo

import java.net.HttpURLConnection
import java.net.URL

/** Android transport for the same Neo gateway contract used by iPhone. */
class Gateway(private val origin: String = "https://connect.ettune.io") {
    fun post(path: String, body: String, session: String?): String {
        val connection = (URL("$origin/$path").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 10_000
            readTimeout = 20_000
            doOutput = true
            setRequestProperty("Content-Type", "application/json")
            session?.let { setRequestProperty("X-Neo-Session", it) }
        }
        connection.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
        val stream = if (connection.responseCode in 200..299) connection.inputStream else connection.errorStream
        return stream.bufferedReader().use { it.readText() }
    }
}
