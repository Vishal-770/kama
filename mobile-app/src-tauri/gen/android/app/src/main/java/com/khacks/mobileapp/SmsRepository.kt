package com.khacks.mobileapp

import android.content.ContentResolver
import android.provider.Telephony
import com.khacks.mobileapp.models.SmsMetadata
import com.khacks.mobileapp.models.SmsRecord

data class StageOneResult(
    val totalInboxChecked: Int,
    val approvedRecords: List<SmsRecord>,
    val unmatchedCommercialHeaders: List<String>,
)

/**
 * Two-stage privacy-preserving Android SMS reader:
 * Stage 1 queries ONLY (_id, address, date) — never message bodies.
 * Stage 2 batches approved message IDs into bounded parameterized queries to fetch bodies.
 */
class SmsRepository(
    private val contentResolver: ContentResolver,
    private val registry: SenderRegistry,
) {
    companion object {
        private const val BATCH_SIZE = 100
    }

    fun fetchApprovedFinancialSms(startTimestamp: Long, endTimestamp: Long): StageOneResult {
        val (totalChecked, approvedMetadata, unmatchedHeaders) = queryApprovedMetadata(
            startTimestamp,
            endTimestamp
        )
        if (approvedMetadata.isEmpty()) {
            return StageOneResult(
                totalInboxChecked = totalChecked,
                approvedRecords = emptyList(),
                unmatchedCommercialHeaders = unmatchedHeaders
            )
        }
        val records = queryBodiesForApprovedIds(approvedMetadata)
        return StageOneResult(
            totalInboxChecked = totalChecked,
            approvedRecords = records,
            unmatchedCommercialHeaders = unmatchedHeaders
        )
    }

    private fun queryApprovedMetadata(
        startTimestamp: Long,
        endTimestamp: Long,
    ): Triple<Int, List<SmsMetadata>, List<String>> {
        val projection = arrayOf(
            Telephony.Sms._ID,
            Telephony.Sms.ADDRESS,
            Telephony.Sms.DATE
        )
        val selection = "${Telephony.Sms.DATE} >= ? AND ${Telephony.Sms.DATE} <= ?"
        val selectionArgs = arrayOf(startTimestamp.toString(), endTimestamp.toString())

        var totalChecked = 0
        val approved = mutableListOf<SmsMetadata>()
        val unmatchedHeaders = linkedSetOf<String>()
        val cursor = contentResolver.query(
            Telephony.Sms.Inbox.CONTENT_URI,
            projection,
            selection,
            selectionArgs,
            "${Telephony.Sms.DATE} DESC"
        )

        cursor?.use { c ->
            val idIdx = c.getColumnIndexOrThrow(Telephony.Sms._ID)
            val addrIdx = c.getColumnIndexOrThrow(Telephony.Sms.ADDRESS)
            val dateIdx = c.getColumnIndexOrThrow(Telephony.Sms.DATE)

            while (c.moveToNext()) {
                totalChecked += 1
                val rawAddress = c.getString(addrIdx)?.trim() ?: continue
                val normalized = SenderNormalizer.normalize(rawAddress) ?: continue
                val institution = registry.findInstitution(normalized)
                if (institution == null) {
                    if (unmatchedHeaders.size < 25) {
                        unmatchedHeaders.add(rawAddress)
                    }
                    continue
                }

                approved.add(
                    SmsMetadata(
                        id = c.getLong(idIdx),
                        rawAddress = rawAddress,
                        normalizedHeader = normalized,
                        institution = institution,
                        receivedMillis = c.getLong(dateIdx)
                    )
                )
            }
        }
        return Triple(totalChecked, approved, unmatchedHeaders.toList())
    }

    private fun queryBodiesForApprovedIds(approved: List<SmsMetadata>): List<SmsRecord> {
        val metadataById = approved.associateBy { it.id }
        val recordsById = mutableMapOf<Long, SmsRecord>()
        val projection = arrayOf(
            Telephony.Sms._ID,
            Telephony.Sms.ADDRESS,
            Telephony.Sms.BODY,
            Telephony.Sms.DATE
        )

        for (batch in approved.chunked(BATCH_SIZE)) {
            val placeholders = batch.joinToString(",") { "?" }
            val selection = "${Telephony.Sms._ID} IN ($placeholders)"
            val selectionArgs = batch.map { it.id.toString() }.toTypedArray()

            val cursor = contentResolver.query(
                Telephony.Sms.Inbox.CONTENT_URI,
                projection,
                selection,
                selectionArgs,
                null
            )

            cursor?.use { c ->
                val idIdx = c.getColumnIndexOrThrow(Telephony.Sms._ID)
                val addrIdx = c.getColumnIndexOrThrow(Telephony.Sms.ADDRESS)
                val bodyIdx = c.getColumnIndexOrThrow(Telephony.Sms.BODY)
                val dateIdx = c.getColumnIndexOrThrow(Telephony.Sms.DATE)

                while (c.moveToNext()) {
                    val id = c.getLong(idIdx)
                    val meta = metadataById[id] ?: continue
                    val body = c.getString(bodyIdx) ?: continue
                    val rawAddr = c.getString(addrIdx)?.trim() ?: meta.rawAddress
                    val dateMillis = c.getLong(dateIdx)

                    recordsById[id] = SmsRecord(
                        id = id,
                        rawAddress = rawAddr,
                        normalizedHeader = meta.normalizedHeader,
                        institution = meta.institution,
                        body = body,
                        receivedMillis = dateMillis
                    )
                }
            }
        }

        return approved.mapNotNull { recordsById[it.id] }
    }
}
