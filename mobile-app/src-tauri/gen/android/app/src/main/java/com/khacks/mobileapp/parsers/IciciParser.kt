package com.khacks.mobileapp.parsers

import com.khacks.mobileapp.models.ParsedTransaction
import com.khacks.mobileapp.models.SmsClassification
import com.khacks.mobileapp.models.SmsRecord

/** ICICI Bank SMS template parser (e.g. "ICICI Bank Acct XX821 debited for Rs 500.00"). */
class IciciParser : GenericParser() {
    private val iciciAcctRegex = Regex(
        """ICICI\s+Bank\s+Acct\s+[xX*]*([0-9]{3,4})""",
        RegexOption.IGNORE_CASE
    )
    private val iciciUpiRefRegex = Regex(
        """UPI[:\s]+([0-9]{8,20})""",
        RegexOption.IGNORE_CASE
    )

    override fun parse(
        record: SmsRecord,
        classification: SmsClassification,
        receivedIso: String,
    ): ParsedTransaction? {
        val base = super.parse(record, classification, receivedIso) ?: return null
        val account = base.accountLastFour
            ?: iciciAcctRegex.find(record.body)?.groupValues?.getOrNull(1)?.takeLast(4)
        val ref = base.reference
            ?: iciciUpiRefRegex.find(record.body)?.groupValues?.getOrNull(1)
        return base.copy(accountLastFour = account, reference = ref)
    }
}
