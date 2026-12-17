package com.khacks.mobileapp.parsers

import com.khacks.mobileapp.BankSmsParser
import com.khacks.mobileapp.models.ParsedTransaction
import com.khacks.mobileapp.models.SmsClassification
import com.khacks.mobileapp.models.SmsRecord
import kotlin.math.roundToLong

open class GenericParser : BankSmsParser {

    companion object {
        private val BALANCE_CLAUSE_REGEX = Regex(
            """(?:avl\.?\s*bal(?:ance)?|available\s*bal(?:ance)?|avail\.?\s*bal|clear\s*bal(?:ance)?|bal(?:ance)?)\s*(?:is|:)?\s*(?:rs\.?|inr|₹)?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)""",
            RegexOption.IGNORE_CASE
        )
        private val AMOUNT_REGEX = Regex(
            """(?:rs\.?|inr|₹)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)""",
            RegexOption.IGNORE_CASE
        )
        private val VERB_AMOUNT_REGEX = Regex(
            """\b(?:debited|credited|spent|paid|received|withdrawn|deposited|refunded|reversed)\s+(?:by|with|for|of)?\s*(?:rs\.?|inr|₹)?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)""",
            RegexOption.IGNORE_CASE
        )
        private val ACCOUNT_REGEX = Regex(
            """(?:a/c|acct|ac|account|card)\s*(?:no\.?|number)?\s*(?:ending\s*(?:with|in)?\s*)?[:\-]?\s*[xX*]*([0-9]{3,4})""",
            RegexOption.IGNORE_CASE
        )
        private val UTR_REGEX = Regex(
            """(?:utr|ref(?:\s*no\.?|\s*id)?|upi\s*ref(?:\s*no)?|imps\s*ref|neft\s*ref|txn\s*(?:id|no)|rrn|refno)\s*[:#\-]?\s*([A-Z0-9]{6,24})""",
            RegexOption.IGNORE_CASE
        )
        private val TX_DATE_REGEX = Regex(
            """\b(\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|\d{1,2}[-\s]?(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[-\s]?\d{2,4})\b""",
            RegexOption.IGNORE_CASE
        )
        private val METHOD_RULES = listOf(
            "UPI" to Regex("""\bupi\b""", RegexOption.IGNORE_CASE),
            "IMPS" to Regex("""\bimps\b""", RegexOption.IGNORE_CASE),
            "NEFT" to Regex("""\bneft\b""", RegexOption.IGNORE_CASE),
            "RTGS" to Regex("""\brtgs\b""", RegexOption.IGNORE_CASE),
            "ATM" to Regex("""\batm\b""", RegexOption.IGNORE_CASE),
            "POS" to Regex("""\bpos\b""", RegexOption.IGNORE_CASE),
            "CARD" to Regex("""\b(debit\s*card|credit\s*card|card\s*(?:ending|no|xx|\*))\b""", RegexOption.IGNORE_CASE),
            "CHEQUE" to Regex("""\b(cheque|chq)\b""", RegexOption.IGNORE_CASE),
            "NETBANKING" to Regex("""\b(net\s*banking|internet\s*banking|inb)\b""", RegexOption.IGNORE_CASE),
        )
    }

    protected fun resolveDirection(classification: SmsClassification): String {
        return when (classification) {
            SmsClassification.SUCCESSFUL_CREDIT,
            SmsClassification.REFUND,
            SmsClassification.REVERSAL -> "CREDIT"
            else -> "DEBIT"
        }
    }

    protected fun parseMinor(raw: String): Long? {
        val normalized = raw.replace(",", "").trim()
        val value = normalized.toDoubleOrNull() ?: return null
        return (value * 100.0).roundToLong()
    }

    protected fun extractBalanceMinor(body: String): Long? {
        val match = BALANCE_CLAUSE_REGEX.find(body) ?: return null
        return parseMinor(match.groupValues[1])
    }

    protected fun extractTransactionAmountMinor(body: String): Long? {
        // Remove balance clause before matching transaction amount so balance is never confused with txn amount
        val bodyWithoutBalance = BALANCE_CLAUSE_REGEX.replace(body, " ")
        val raw = AMOUNT_REGEX.find(bodyWithoutBalance)?.groupValues?.getOrNull(1)
            ?: VERB_AMOUNT_REGEX.find(bodyWithoutBalance)?.groupValues?.getOrNull(1)
            ?: return null
        val minor = parseMinor(raw) ?: return null
        return if (minor > 0L) minor else null
    }

    protected fun extractAccountLastFour(body: String): String? {
        return ACCOUNT_REGEX.find(body)?.groupValues?.getOrNull(1)?.takeLast(4)
    }

    protected fun extractReference(body: String): String? {
        return UTR_REGEX.find(body)?.groupValues?.getOrNull(1)
    }

    protected fun extractTransactionDate(body: String): String? {
        return TX_DATE_REGEX.find(body)?.groupValues?.getOrNull(1)
    }

    protected fun extractPaymentMethod(body: String): String? {
        return METHOD_RULES.firstOrNull { (_, regex) -> regex.containsMatchIn(body) }?.first
    }

    override fun parse(
        record: SmsRecord,
        classification: SmsClassification,
        receivedIso: String,
    ): ParsedTransaction? {
        val amountMinor = extractTransactionAmountMinor(record.body) ?: return null
        return ParsedTransaction(
            id = record.id.toString(),
            institutionId = record.institution.id,
            institution = record.institution.name,
            senderId = record.rawAddress,
            normalizedHeader = record.normalizedHeader,
            classification = classification.name,
            direction = resolveDirection(classification),
            amountMinor = amountMinor,
            currency = "INR",
            paymentMethod = extractPaymentMethod(record.body),
            accountLastFour = extractAccountLastFour(record.body),
            reference = extractReference(record.body),
            availableBalanceMinor = extractBalanceMinor(record.body),
            transactionDate = extractTransactionDate(record.body),
            smsReceivedAt = receivedIso,
        )
    }
}
