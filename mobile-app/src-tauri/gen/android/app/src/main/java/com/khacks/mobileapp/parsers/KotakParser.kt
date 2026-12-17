package com.khacks.mobileapp.parsers

import com.khacks.mobileapp.models.ParsedTransaction
import com.khacks.mobileapp.models.SmsClassification
import com.khacks.mobileapp.models.SmsRecord

/** Kotak Mahindra Bank SMS template parser. */
class KotakParser : GenericParser() {
    override fun parse(
        record: SmsRecord,
        classification: SmsClassification,
        receivedIso: String,
    ): ParsedTransaction? = super.parse(record, classification, receivedIso)
}
