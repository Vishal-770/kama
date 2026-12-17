package com.khacks.mobileapp.parsers

import com.khacks.mobileapp.models.ParsedTransaction
import com.khacks.mobileapp.models.SmsClassification
import com.khacks.mobileapp.models.SmsRecord

/** HDFC Bank SMS template parser (e.g. "Sent Rs.X From HDFC Bank A/C *1234", "Rs.X credited to A/c XX1234"). */
class HdfcParser : GenericParser() {
    private val hdfcAccountRegex = Regex(
        """HDFC\s+Bank\s+A/C\s*\*?([0-9]{3,4})""",
        RegexOption.IGNORE_CASE
    )
    private val hdfcRefRegex = Regex(
        """\bRef\s*(?:No\.?)?\s*([A-Z0-9]{6,24})""",
        RegexOption.IGNORE_CASE
    )

    override fun parse(
        record: SmsRecord,
        classification: SmsClassification,
        receivedIso: String,
    ): ParsedTransaction? {
        val base = super.parse(record, classification, receivedIso) ?: return null
        val account = base.accountLastFour
            ?: hdfcAccountRegex.find(record.body)?.groupValues?.getOrNull(1)?.takeLast(4)
        val ref = base.reference
            ?: hdfcRefRegex.find(record.body)?.groupValues?.getOrNull(1)
        return base.copy(accountLastFour = account, reference = ref)
    }
}
