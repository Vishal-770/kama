package com.khacks.mobileapp.gpay

import java.util.Locale

data class ParsedGpayNotification(
    val direction: GpayDirection,
    val amountMinor: Long,
    val currency: String = GpayTransaction.CURRENCY_INR,
    val notificationTimestampMs: Long,
    val reference: String? = null,
)

/**
 * Pure-Kotlin parser for Google Pay India (`com.google.android.apps.nbu.paisa.user`) notifications.
 *
 * Supported successful INR payment formats (sanitized fixtures):
 * - Incoming (CREDIT):
 *   - "Received ₹500 from <Sender>" / "You received ₹1,250.50 from <Sender>"
 *   - "<Sender> paid you ₹500" / "<Sender> sent you ₹500.00"
 *   - "₹500 received from <Sender>" / "Payment of ₹500 received from <Sender>"
 *   - "Credited ₹500.00 to your bank account"
 *   - Variants using "Rs.", "Rs", or "INR" instead of "₹"
 * - Outgoing (DEBIT):
 *   - "Paid ₹250 to <Merchant>" / "You paid ₹1,499.00 to <Merchant>"
 *   - "Sent ₹500 to <Recipient>" / "You sent ₹500 to <Recipient>"
 *   - "₹450 paid to <Merchant>" / "₹450 sent to <Recipient>"
 *   - "Payment of ₹320.50 to <Merchant> successful"
 *   - "Debited ₹800.00 for payment to <Merchant>"
 * - Optional payment references extracted when labeled:
 *   - "UPI Ref: 412345678901", "UPI Ref No. 412345678901", "UPI transaction ID: ...",
 *     "UTR: ...", "Ref No: ...", "Txn ID: ..."
 *
 * Intentionally skipped:
 * - Non-Google Pay India packages, group summaries, ongoing notifications
 * - Payment requests / collect requests / autopay mandates / bill reminders
 * - Pending, processing, initiated, failed, declined, cancelled, or expired states
 * - Promotional, reward, scratch card, cashback, or voucher notifications
 * - Non-INR currencies or notifications with multiple differing amounts or unclear direction
 */
object GpayNotificationParser {
    const val GPAY_INDIA_PACKAGE = "com.google.android.apps.nbu.paisa.user"

    private const val MAX_SUPPORTED_PAISE = 10_000_000_00L // ₹1,00,00,000.00 sanity bound

    private val WHITESPACE_REGEX = Regex("""\s+""")

    private val INR_AMOUNT_REGEX = Regex(
        """(?i)(?:₹|rs\.?|inr)\s*([0-9][0-9,]*(?:\.[0-9]{1,3})?)"""
    )

    private val NON_INR_CURRENCY_REGEX = Regex(
        """(?i)(?:[$€£]|usd|eur|gbp|aud|cad|sgd|aed)\s*[0-9]|[0-9]\s*(?:usd|eur|gbp|aud|cad|sgd|aed)\b"""
    )

    private val SKIP_PATTERNS = listOf(
        // Requests, mandates, reminders
        Regex("""\b(?:requested|requesting|payment request|collect request|wants to|approve payment|accept request|tap to pay|autopay|mandate|bill due|due on|reminder|remind you)\b""", RegexOption.IGNORE_CASE),
        // Pending or failed states
        Regex("""\b(?:pending|processing|in progress|initiated|awaiting|will be credited|may take|failed|unsuccessful|declined|cancelled|canceled|expired|could not|couldn't|unable to|timed out|rejected|retrying)\b""", RegexOption.IGNORE_CASE),
        // Promotional / rewards / cashback
        Regex("""\b(?:scratch card|cashback|reward|voucher|coupon|offer|discount|referral|invite|earn up to|get up to|win up to|won a|limited time|% off)\b""", RegexOption.IGNORE_CASE),
    )

    // Check "paid you" / "sent you" before generic "paid" / "sent".
    private val CREDIT_PATTERNS = listOf(
        Regex("""\b(?:received|credited|deposited)\b""", RegexOption.IGNORE_CASE),
        Regex("""\b(?:paid|sent)\s+you\b""", RegexOption.IGNORE_CASE),
    )

    private val PAID_OR_SENT_YOU_REGEX = Regex("""\b(?:paid|sent)\s+you\b""", RegexOption.IGNORE_CASE)

    private val DEBIT_PATTERNS = listOf(
        Regex("""\b(?:paid|sent|debited)\b""", RegexOption.IGNORE_CASE),
        Regex("""\bpayment\s+of\b""", RegexOption.IGNORE_CASE),
    )

    private val REFERENCE_REGEX = Regex(
        """(?i)\b(?:upi\s*(?:ref(?:erence)?(?:\s*(?:no\.?|id))?|txn\s*id|transaction\s*id|id)|utr(?:\s*(?:no\.?|id))?|ref(?:erence)?\s*(?:no\.?|id|#)|txn\s*(?:id|ref))\s*[:#\-]?\s*([A-Za-z0-9]{6,35})\b"""
    )

    fun parse(
        packageName: String?,
        title: String?,
        text: String?,
        bigText: String? = null,
        subText: String? = null,
        isGroupSummary: Boolean = false,
        isOngoing: Boolean = false,
        timestampMs: Long,
    ): ParsedGpayNotification? {
        if (packageName != GPAY_INDIA_PACKAGE) return null
        if (isGroupSummary || isOngoing) return null
        if (timestampMs <= 0L) return null

        val segments = linkedSetOf<String>()
        listOf(title, bigText, text, subText).forEach { raw ->
            val cleaned = raw?.trim()?.replace(WHITESPACE_REGEX, " ")
            if (!cleaned.isNullOrEmpty()) {
                segments.add(cleaned)
            }
        }
        if (segments.isEmpty()) return null

        val combined = segments.joinToString(" | ")

        if (SKIP_PATTERNS.any { it.containsMatchIn(combined) }) {
            return null
        }

        if (NON_INR_CURRENCY_REGEX.containsMatchIn(combined)) {
            return null
        }

        val amountMinor = extractSingleInrAmountMinor(combined) ?: return null
        val direction = classifyDirection(combined) ?: return null
        val reference = extractReference(combined)

        return ParsedGpayNotification(
            direction = direction,
            amountMinor = amountMinor,
            currency = GpayTransaction.CURRENCY_INR,
            notificationTimestampMs = timestampMs,
            reference = reference,
        )
    }

    private fun extractSingleInrAmountMinor(text: String): Long? {
        val matches = INR_AMOUNT_REGEX.findAll(text).toList()
        if (matches.isEmpty()) return null

        val amounts = linkedSetOf<Long>()
        for (match in matches) {
            val parsed = parseAmountToPaise(match.groupValues[1]) ?: return null
            amounts.add(parsed)
        }

        return if (amounts.size == 1) amounts.first() else null
    }

    private fun parseAmountToPaise(rawNumber: String): Long? {
        val normalized = rawNumber.replace(",", "")
        val dotIndex = normalized.indexOf('.')
        val rupeesStr: String
        val paiseStr: String
        if (dotIndex == -1) {
            rupeesStr = normalized
            paiseStr = ""
        } else {
            rupeesStr = normalized.substring(0, dotIndex)
            paiseStr = normalized.substring(dotIndex + 1)
        }

        if (rupeesStr.isEmpty() || paiseStr.length > 2) return null

        val rupees = rupeesStr.toLongOrNull() ?: return null
        val paise = when (paiseStr.length) {
            0 -> 0L
            1 -> (paiseStr.toLongOrNull() ?: return null) * 10L
            2 -> paiseStr.toLongOrNull() ?: return null
            else -> return null
        }

        if (rupees > MAX_SUPPORTED_PAISE / 100L) return null
        val totalPaise = rupees * 100L + paise
        return if (totalPaise in 1L..MAX_SUPPORTED_PAISE) totalPaise else null
    }

    private fun classifyDirection(text: String): GpayDirection? {
        val isCredit = CREDIT_PATTERNS.any { it.containsMatchIn(text) }
        val textWithoutIncomingPronoun = PAID_OR_SENT_YOU_REGEX.replace(text, " ")
        val isDebit = DEBIT_PATTERNS.any { it.containsMatchIn(textWithoutIncomingPronoun) }

        return when {
            isCredit && !isDebit -> GpayDirection.CREDIT
            isDebit && !isCredit -> GpayDirection.DEBIT
            else -> null
        }
    }

    private fun extractReference(text: String): String? {
        val candidate = REFERENCE_REGEX.find(text)?.groupValues?.getOrNull(1)?.trim() ?: return null
        if (!candidate.any { it.isDigit() }) return null
        return candidate.uppercase(Locale.US)
    }
}
