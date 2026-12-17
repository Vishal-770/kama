package com.khacks.mobileapp

import com.khacks.mobileapp.models.SmsClassification

/** Deterministic classifier for messages from registered financial senders. */
object FinancialSmsClassifier {

    private val OTP_REGEX = Regex(
        """\b(otp|one\s*time\s*password|verification\s*code|auth\s*code|cvv|mpin)\b""",
        RegexOption.IGNORE_CASE
    )
    private val FAILED_REGEX = Regex(
        """\b(failed|declined|unsuccessful|rejected|bounced|could\s+not\s+be\s+processed|timed\s+out|not\s+completed)\b""",
        RegexOption.IGNORE_CASE
    )
    private val PAYMENT_REQUEST_REGEX = Regex(
        """\b(has\s+requested|payment\s+request|collect\s+request|approve\s+to\s+pay|mandate\s+request|requesting\s+money)\b""",
        RegexOption.IGNORE_CASE
    )
    private val PENDING_REGEX = Regex(
        """\b(pending|in\s+progress|under\s+process|scheduled\s+for)\b""",
        RegexOption.IGNORE_CASE
    )
    private val PROMO_REGEX = Regex(
        """\b(pre-?approved|apply\s+now|cashback\s+up\s*to|instant\s+loan|click\s+here|avail\s+now|win\s+up\s*to|special\s+offer)\b""",
        RegexOption.IGNORE_CASE
    )
    private val BALANCE_ENQUIRY_REGEX = Regex(
        """\b(available\s+balance\s+is|your\s+(?:a/c|account)\s+bal(?:ance)?\s+is|mini\s+statement)\b""",
        RegexOption.IGNORE_CASE
    )
    private val REFUND_REGEX = Regex(
        """\b(refund(?:ed)?|cashback\s+credited)\b""",
        RegexOption.IGNORE_CASE
    )
    private val REVERSAL_REGEX = Regex(
        """\b(revers(?:ed|al)|auto-?reversed)\b""",
        RegexOption.IGNORE_CASE
    )
    private val CREDIT_REGEX = Regex(
        """\b(credited|deposited|received|cr\.?\b|credited\s+by|credited\s+to)\b""",
        RegexOption.IGNORE_CASE
    )
    private val DEBIT_REGEX = Regex(
        """\b(debited|withdrawn|spent|paid|deducted|sent\s+to|sent\s+from|amt\s+sent|transferred\s+from|dr\.?\b|debited\s+by)\b""",
        RegexOption.IGNORE_CASE
    )

    fun classify(body: String): SmsClassification {
        if (OTP_REGEX.containsMatchIn(body)) return SmsClassification.OTP
        if (FAILED_REGEX.containsMatchIn(body)) return SmsClassification.FAILED_TRANSACTION
        if (PAYMENT_REQUEST_REGEX.containsMatchIn(body)) return SmsClassification.PAYMENT_REQUEST

        val hasDebit = DEBIT_REGEX.containsMatchIn(body)
        val hasCredit = CREDIT_REGEX.containsMatchIn(body)

        if (PENDING_REGEX.containsMatchIn(body) && !hasDebit && !hasCredit) {
            return SmsClassification.PENDING_TRANSACTION
        }
        if (PROMO_REGEX.containsMatchIn(body) && !hasDebit && !hasCredit) {
            return SmsClassification.PROMOTION
        }
        if (BALANCE_ENQUIRY_REGEX.containsMatchIn(body) && !hasDebit && !hasCredit) {
            return SmsClassification.BALANCE_ENQUIRY
        }

        if (REVERSAL_REGEX.containsMatchIn(body)) return SmsClassification.REVERSAL
        if (REFUND_REGEX.containsMatchIn(body)) return SmsClassification.REFUND

        if (hasCredit && !hasDebit) return SmsClassification.SUCCESSFUL_CREDIT
        if (hasDebit && !hasCredit) return SmsClassification.SUCCESSFUL_DEBIT
        if (hasCredit && hasDebit) {
            val creditPos = CREDIT_REGEX.find(body)?.range?.first ?: Int.MAX_VALUE
            val debitPos = DEBIT_REGEX.find(body)?.range?.first ?: Int.MAX_VALUE
            return if (creditPos <= debitPos) {
                SmsClassification.SUCCESSFUL_CREDIT
            } else {
                SmsClassification.SUCCESSFUL_DEBIT
            }
        }

        return SmsClassification.UNKNOWN
    }
}
