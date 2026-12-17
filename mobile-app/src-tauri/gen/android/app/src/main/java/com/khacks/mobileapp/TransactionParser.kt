package com.khacks.mobileapp

import com.khacks.mobileapp.models.ParsedTransaction
import com.khacks.mobileapp.models.SmsClassification
import com.khacks.mobileapp.models.SmsRecord
import com.khacks.mobileapp.parsers.AxisParser
import com.khacks.mobileapp.parsers.GenericParser
import com.khacks.mobileapp.parsers.HdfcParser
import com.khacks.mobileapp.parsers.IciciParser
import com.khacks.mobileapp.parsers.KotakParser
import com.khacks.mobileapp.parsers.SbiParser

interface BankSmsParser {
    fun parse(
        record: SmsRecord,
        classification: SmsClassification,
        receivedIso: String,
    ): ParsedTransaction?
}

/** Parser registry dispatching to bank-specific parsers with a deterministic fallback. */
class TransactionParserRegistry {
    private val genericParser = GenericParser()
    private val parsersByInstitution: Map<String, BankSmsParser> = mapOf(
        "hdfc" to HdfcParser(),
        "sbi" to SbiParser(),
        "icici" to IciciParser(),
        "axis" to AxisParser(),
        "kotak" to KotakParser(),
    )

    fun parse(
        record: SmsRecord,
        classification: SmsClassification,
        receivedIso: String,
    ): ParsedTransaction? {
        val bankParser = parsersByInstitution[record.institution.id] ?: genericParser
        return bankParser.parse(record, classification, receivedIso)
            ?: if (bankParser !== genericParser) {
                genericParser.parse(record, classification, receivedIso)
            } else {
                null
            }
    }
}
