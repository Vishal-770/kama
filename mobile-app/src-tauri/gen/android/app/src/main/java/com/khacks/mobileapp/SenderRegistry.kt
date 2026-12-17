package com.khacks.mobileapp

import android.content.Context
import com.khacks.mobileapp.models.InstitutionSpec
import org.json.JSONObject
import java.util.Locale

/** Loads the bundled TRAI-derived financial sender registry and matches normalized headers by exact equality. */
class SenderRegistry(context: Context) {

    val version: String
    private val headerToInstitution: Map<String, InstitutionSpec>

    init {
        val jsonText = context.assets.open("trai_sender_registry.json").bufferedReader().use { it.readText() }
        val root = JSONObject(jsonText)
        version = root.optString("version", "1.0.0")

        val map = mutableMapOf<String, InstitutionSpec>()
        val institutionsArray = root.getJSONArray("institutions")
        for (i in 0 until institutionsArray.length()) {
            val item = institutionsArray.getJSONObject(i)
            val id = item.getString("id")
            val name = item.getString("name")
            val headersJson = item.getJSONArray("headers")
            val headers = mutableSetOf<String>()
            for (j in 0 until headersJson.length()) {
                val h = headersJson.getString(j).trim().uppercase(Locale.US)
                if (h.isNotEmpty()) {
                    headers.add(h)
                }
            }
            val spec = InstitutionSpec(id = id, name = name, headers = headers)
            for (h in headers) {
                map[h] = spec
            }
        }
        headerToInstitution = map
    }

    /** Exact equality lookup against the local registry (no substring matching). */
    fun findInstitution(normalizedHeader: String): InstitutionSpec? {
        return headerToInstitution[normalizedHeader]
    }
}
