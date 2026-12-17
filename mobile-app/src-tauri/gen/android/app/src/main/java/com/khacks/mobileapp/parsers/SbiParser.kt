package com.khacks.mobileapp.parsers

import com.khacks.mobileapp.models.ParsedTransaction
import com.khacks.mobileapp.models.SmsClassification
import com.khacks.mobileapp.models.SmsRecord

/** State Bank of India SMS template parser (supports "A/C X1234 debited by 500.0 ... Refno 123456"). */
class SbiParser : GenericParser() {
    private val sbiDebitedByRegex = Regex(
        """debited\s+by\s+(?:rs\.?|inr|₹)?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)""",
        RegexOption.IGNORE_CASE
    )
    private val sbiCreditedByRegex = Regex(
        """credited\s+(?:by|with)\s+(?:rs\.?|inr|₹)?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)""",
        RegexOption.IGNORE_CASE
    )
    private val sbiRefnoRegex = Regex(
        """\bRefno\s+([A-Z0-9]{6,24})""",
        RegexOption.IGNORE_CASE
    )

    override fun parse(
        record: SmsRecord,
        classification: SmsClassification,
        receivedIso: String,
    ): ParsedTransaction? {
        val amountMinor = extractTransactionAmountMinor(record.body)
            ?: sbiDebitedByRegex.find(record.body)?.groupValues?.getOrNull(1)?.let { parseMinor(it) }
            ?: sbiCreditedByRegex.find(record.body)?.groupValues?.getOrNull(1)?.let { parseMinor(it) }
            ?: return null
        if (amountMinor <= 0L) return null

        val ref = extractReference(record.body)
            ?: sbiRefnoRegex.find(record.body)?.groupValues?.getOrNull(1)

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
            reference = ref,
            availableBalanceMinor = extractBalanceMinor(record.body),
            transactionDate = extractTransactionDate(record.body),
            smsReceivedAt = receivedIso,
        )
    }
}
