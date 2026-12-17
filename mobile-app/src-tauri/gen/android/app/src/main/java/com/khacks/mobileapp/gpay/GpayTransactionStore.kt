package com.khacks.mobileapp.gpay

import android.content.Context
import java.io.File
import java.security.MessageDigest
import kotlin.math.abs

data class GpayUpsertResult(
    val transaction: GpayTransaction,
    val changed: Boolean,
)

/**
 * Durable on-device JSON store for normalized Google Pay transactions.
 *
 * Deduplication rules:
 * 1. If a payment reference is present, derive a stable ID from (direction, amountMinor, currency, reference)
 *    and deduplicate any repeat with that same reference.
 * 2. Otherwise, derive a conservative fallback ID tied to the notification identity
 *    (notificationKey + postTimeMs + direction + amountMinor + currency) so repeated callbacks
 *    for the same notification collapse to one row while two distinct same-amount payments stay separate.
 * 3. If an in-place notification update (same notificationKey within the update window, no conflicting ref)
 *    later supplies a payment reference, upgrade the existing record instead of creating a duplicate.
 */
class GpayTransactionStore internal constructor(
    private val storageFile: File,
) {
    private data class StoredRecord(
        val transaction: GpayTransaction,
        val notificationKeyHash: String? = null,
        val notificationInstanceHash: String? = null,
    )

    private val lock = Any()
    private var records: MutableList<StoredRecord> = mutableListOf()
    private var loaded = false

    fun list(owner: String? = null): List<GpayTransaction> = synchronized(lock) {
        ensureLoaded()
        val norm = normalizeOwner(owner)
        if (norm == null) return records.map { it.transaction }
        return records.filter { it.transaction.owner == norm }.map { it.transaction }
    }

    fun listLegacy(): List<GpayTransaction> = synchronized(lock) {
        ensureLoaded()
        records.filter { it.transaction.owner == null }.map { it.transaction }
    }

    fun claimLegacy(owner: String): Int = synchronized(lock) {
        ensureLoaded()
        val norm = normalizeOwner(owner) ?: return 0
        var claimed = 0
        records = records.map { rec ->
            if (rec.transaction.owner == null) {
                claimed += 1
                rec.copy(transaction = rec.transaction.copy(owner = norm))
            } else {
                rec
            }
        }.toMutableList()
        if (claimed > 0) persistLocked()
        return claimed
    }

    fun discardLegacy(): Int = synchronized(lock) {
        ensureLoaded()
        val before = records.size
        records.removeAll { it.transaction.owner == null }
        val removed = before - records.size
        if (removed > 0) persistLocked()
        return removed
    }

    fun upsert(
        parsed: ParsedGpayNotification,
        notificationKey: String?,
        postTimeMs: Long,
        owner: String? = null,
    ): GpayUpsertResult = synchronized(lock) {
        ensureLoaded()
        val normOwner = normalizeOwner(owner)

        val normalizedRef = parsed.reference?.trim()?.takeIf { it.isNotEmpty() }
        val refId = normalizedRef?.let {
            "gpay_ref_${sha256Short("${parsed.direction.name}|${parsed.amountMinor}|${parsed.currency}|$it")}"
        }
        val notifKeyHash = notificationKey?.takeIf { it.isNotBlank() }?.let { sha256Short(it) }
        val notifInstanceHash = notificationKey?.takeIf { it.isNotBlank() }?.let {
            sha256Short("$it|$postTimeMs")
        }
        val fallbackId = "gpay_notif_${sha256Short("${notificationKey ?: "anon"}|$postTimeMs|${parsed.direction.name}|${parsed.amountMinor}|${parsed.currency}")}"

        // 1. Match by stable payment reference ID scoped to the same owner.
        if (refId != null) {
            val refIdx = records.indexOfFirst {
                it.transaction.id == refId && it.transaction.owner == normOwner
            }
            if (refIdx >= 0) {
                val existing = records[refIdx]
                return@synchronized GpayUpsertResult(existing.transaction, changed = false)
            }
        }

        // 2. Match exact repeated notification callback (same notificationKey + postTimeMs + owner).
        if (notifInstanceHash != null) {
            val instIdx = records.indexOfFirst {
                it.transaction.owner == normOwner &&
                    it.notificationInstanceHash == notifInstanceHash &&
                    it.transaction.direction == parsed.direction &&
                    it.transaction.amountMinor == parsed.amountMinor &&
                    it.transaction.currency == parsed.currency
            }
            if (instIdx >= 0) {
                return@synchronized handleExistingNotificationMatch(instIdx, refId, normalizedRef, notifKeyHash, notifInstanceHash)
            }
        }

        // 3. Match conservative in-place notification update on the same notificationKey
        //    within a short window when adding a payment reference to an unreferenced record.
        if (notifKeyHash != null) {
            val updateIdx = records.indexOfFirst {
                it.transaction.owner == normOwner &&
                    it.notificationKeyHash == notifKeyHash &&
                    it.transaction.direction == parsed.direction &&
                    it.transaction.amountMinor == parsed.amountMinor &&
                    it.transaction.currency == parsed.currency &&
                    abs(it.transaction.notificationTimestampMs - parsed.notificationTimestampMs) <= IN_PLACE_UPDATE_WINDOW_MS &&
                    (it.transaction.reference == null || it.transaction.reference == normalizedRef)
            }
            if (updateIdx >= 0) {
                return@synchronized handleExistingNotificationMatch(updateIdx, refId, normalizedRef, notifKeyHash, notifInstanceHash)
            }
        }

        // 4. Insert distinct transaction scoped to owner.
        val created = GpayTransaction(
            id = refId ?: fallbackId,
            source = GpayTransaction.SOURCE_GPAY_NOTIFICATION,
            direction = parsed.direction,
            amountMinor = parsed.amountMinor,
            currency = parsed.currency,
            notificationTimestampMs = parsed.notificationTimestampMs,
            reference = normalizedRef,
            owner = normOwner,
        )
        records.add(
            StoredRecord(
                transaction = created,
                notificationKeyHash = notifKeyHash,
                notificationInstanceHash = notifInstanceHash,
            )
        )
        sortAndTrim()
        persistLocked()
        GpayUpsertResult(created, changed = true)
    }

    fun clear(owner: String? = null) = synchronized(lock) {
        ensureLoaded()
        val norm = normalizeOwner(owner)
        if (norm == null) {
            records.clear()
        } else {
            records.removeAll { it.transaction.owner == norm }
        }
        persistLocked()
    }

    private fun handleExistingNotificationMatch(
        index: Int,
        refId: String?,
        normalizedRef: String?,
        notifKeyHash: String?,
        notifInstanceHash: String?,
    ): GpayUpsertResult {
        val existing = records[index]
        if (existing.transaction.reference == null && normalizedRef != null) {
            val upgradedId = refId ?: existing.transaction.id
            val upgraded = existing.transaction.copy(
                id = upgradedId,
                reference = normalizedRef,
                supersedesId = if (upgradedId != existing.transaction.id) existing.transaction.id else existing.transaction.supersedesId,
            )
            records[index] = existing.copy(
                transaction = upgraded,
                notificationKeyHash = notifKeyHash ?: existing.notificationKeyHash,
                notificationInstanceHash = notifInstanceHash ?: existing.notificationInstanceHash,
            )
            sortAndTrim()
            persistLocked()
            return GpayUpsertResult(upgraded, changed = true)
        }
        return GpayUpsertResult(existing.transaction, changed = false)
    }

    private fun sortAndTrim() {
        records.sortWith(
            compareByDescending<StoredRecord> { it.transaction.notificationTimestampMs }
                .thenBy { it.transaction.id }
        )
        if (records.size > MAX_RECORDS) {
            records = records.take(MAX_RECORDS).toMutableList()
        }
    }

    private fun ensureLoaded() {
        if (loaded) return
        loaded = true
        if (!storageFile.exists()) return
        val content = runCatching { storageFile.readText(Charsets.UTF_8) }.getOrNull() ?: return
        records = decodeRecords(content).toMutableList()
        sortAndTrim()
    }

    private fun persistLocked() {
        storageFile.parentFile?.mkdirs()
        val encoded = encodeRecords(records)
        val tmpFile = File(storageFile.parentFile, "${storageFile.name}.tmp")
        tmpFile.writeText(encoded, Charsets.UTF_8)
        if (!tmpFile.renameTo(storageFile)) {
            tmpFile.copyTo(storageFile, overwrite = true)
            tmpFile.delete()
        }
    }

    companion object {
        private const val FILE_NAME = "gpay_transactions.json"
        private const val PREFS_NAME = "kama_gpay_prefs"
        private const val PREF_ACTIVE_OWNER = "active_owner"
        private const val MAX_RECORDS = 500
        private const val IN_PLACE_UPDATE_WINDOW_MS = 15_000L

        @Volatile
        private var instance: GpayTransactionStore? = null

        fun normalizeOwner(owner: String?): String? {
            return owner?.trim()?.lowercase()?.takeIf { it.isNotEmpty() }
        }

        fun getActiveOwner(context: Context): String? {
            val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            return normalizeOwner(prefs.getString(PREF_ACTIVE_OWNER, null))
        }

        fun setActiveOwner(context: Context, owner: String?) {
            val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val norm = normalizeOwner(owner)
            prefs.edit().apply {
                if (norm == null) remove(PREF_ACTIVE_OWNER) else putString(PREF_ACTIVE_OWNER, norm)
            }.apply()
        }

        fun getInstance(context: Context): GpayTransactionStore {
            return instance ?: synchronized(this) {
                instance ?: GpayTransactionStore(
                    File(context.applicationContext.filesDir, FILE_NAME)
                ).also { instance = it }
            }
        }

        internal fun sha256Short(input: String): String {
            val digest = MessageDigest.getInstance("SHA-256")
                .digest(input.toByteArray(Charsets.UTF_8))
            return digest.take(12).joinToString("") { "%02x".format(it) }
        }

        private fun encodeRecords(items: List<StoredRecord>): String {
            val sb = StringBuilder()
            sb.append("[\n")
            items.forEachIndexed { idx, rec ->
                val tx = rec.transaction
                sb.append("  {")
                sb.append("\"id\":\"").append(escapeJson(tx.id)).append("\",")
                sb.append("\"source\":\"").append(escapeJson(tx.source)).append("\",")
                sb.append("\"direction\":\"").append(tx.direction.name).append("\",")
                sb.append("\"amountMinor\":").append(tx.amountMinor).append(",")
                sb.append("\"currency\":\"").append(escapeJson(tx.currency)).append("\",")
                sb.append("\"notificationTimestampMs\":").append(tx.notificationTimestampMs).append(",")
                sb.append("\"reference\":").append(nullableJsonString(tx.reference)).append(",")
                sb.append("\"owner\":").append(nullableJsonString(tx.owner)).append(",")
                sb.append("\"supersedesId\":").append(nullableJsonString(tx.supersedesId)).append(",")
                sb.append("\"notificationKeyHash\":").append(nullableJsonString(rec.notificationKeyHash)).append(",")
                sb.append("\"notificationInstanceHash\":").append(nullableJsonString(rec.notificationInstanceHash))
                sb.append("}")
                if (idx < items.lastIndex) sb.append(",")
                sb.append("\n")
            }
            sb.append("]\n")
            return sb.toString()
        }

        private fun decodeRecords(raw: String): List<StoredRecord> {
            val result = mutableListOf<StoredRecord>()
            val objectRegex = Regex("""\{([^{}]*)\}""")
            for (match in objectRegex.findAll(raw)) {
                val body = match.groupValues[1]
                val fields = parseFlatJsonObject(body) ?: continue
                val id = fields["id"] ?: continue
                val source = fields["source"] ?: GpayTransaction.SOURCE_GPAY_NOTIFICATION
                val direction = runCatching {
                    GpayDirection.valueOf(fields["direction"] ?: return@runCatching null)
                }.getOrNull() ?: continue
                val amountMinor = fields["amountMinor"]?.toLongOrNull()?.takeIf { it > 0L } ?: continue
                val currency = fields["currency"] ?: GpayTransaction.CURRENCY_INR
                if (currency != GpayTransaction.CURRENCY_INR) continue
                val timestampMs = fields["notificationTimestampMs"]?.toLongOrNull()?.takeIf { it > 0L } ?: continue
                val reference = fields["reference"]
                val owner = normalizeOwner(fields["owner"])
                val supersedesId = fields["supersedesId"]
                val keyHash = fields["notificationKeyHash"]
                val instHash = fields["notificationInstanceHash"]

                result.add(
                    StoredRecord(
                        transaction = GpayTransaction(
                            id = id,
                            source = source,
                            direction = direction,
                            amountMinor = amountMinor,
                            currency = currency,
                            notificationTimestampMs = timestampMs,
                            reference = reference,
                            owner = owner,
                            supersedesId = supersedesId,
                        ),
                        notificationKeyHash = keyHash,
                        notificationInstanceHash = instHash,
                    )
                )
            }
            return result
        }

        private fun parseFlatJsonObject(body: String): Map<String, String?>? {
            val map = mutableMapOf<String, String?>()
            var i = 0
            val n = body.length
            while (i < n) {
                while (i < n && (body[i].isWhitespace() || body[i] == ',')) i++
                if (i >= n) break
                if (body[i] != '"') return null
                val (key, afterKey) = readJsonString(body, i) ?: return null
                i = afterKey
                while (i < n && body[i].isWhitespace()) i++
                if (i >= n || body[i] != ':') return null
                i++
                while (i < n && body[i].isWhitespace()) i++
                if (i >= n) return null

                when {
                    body[i] == '"' -> {
                        val (value, afterVal) = readJsonString(body, i) ?: return null
                        map[key] = value
                        i = afterVal
                    }
                    body.startsWith("null", i) -> {
                        map[key] = null
                        i += 4
                    }
                    else -> {
                        val start = i
                        while (i < n && body[i] != ',' && !body[i].isWhitespace()) i++
                        map[key] = body.substring(start, i)
                    }
                }
            }
            return map
        }

        private fun readJsonString(src: String, startQuote: Int): Pair<String, Int>? {
            val sb = StringBuilder()
            var i = startQuote + 1
            while (i < src.length) {
                val ch = src[i]
                when (ch) {
                    '"' -> return sb.toString() to (i + 1)
                    '\\' -> {
                        i++
                        if (i >= src.length) return null
                        when (val esc = src[i]) {
                            '"', '\\', '/' -> sb.append(esc)
                            'b' -> sb.append('\b')
                            'f' -> sb.append('\u000C')
                            'n' -> sb.append('\n')
                            'r' -> sb.append('\r')
                            't' -> sb.append('\t')
                            'u' -> {
                                if (i + 4 >= src.length) return null
                                val code = src.substring(i + 1, i + 5).toIntOrNull(16) ?: return null
                                sb.append(code.toChar())
                                i += 4
                            }
                            else -> sb.append(esc)
                        }
                    }
                    else -> sb.append(ch)
                }
                i++
            }
            return null
        }

        private fun nullableJsonString(value: String?): String {
            return if (value == null) "null" else "\"${escapeJson(value)}\""
        }

        private fun escapeJson(value: String): String {
            val sb = StringBuilder(value.length)
            for (ch in value) {
                when (ch) {
                    '"' -> sb.append("\\\"")
                    '\\' -> sb.append("\\\\")
                    '\n' -> sb.append("\\n")
                    '\r' -> sb.append("\\r")
                    '\t' -> sb.append("\\t")
                    else -> sb.append(ch)
                }
            }
            return sb.toString()
        }
    }
}
