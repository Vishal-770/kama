package com.khacks.mobileapp.parsers

import com.khacks.mobileapp.models.ParsedTransaction
import com.khacks.mobileapp.models.SmsClassification
import com.khacks.mobileapp.models.SmsRecord

/** Axis Bank SMS template parser. */
class AxisParser : GenericParser() {
    override fun parse(
        record: SmsRecord,
        classification: SmsClassification,
        receivedIso: String,
    ): ParsedTransaction? = super.parse(record, classification, receivedIso)
}
