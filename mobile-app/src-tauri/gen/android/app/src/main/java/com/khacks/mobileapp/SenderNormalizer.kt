package com.khacks.mobileapp

import java.util.Locale

/**
 * Normalizes Indian commercial SMS headers (e.g. VM-HDFCBK -> HDFCBK, AD-HDFCBK-S -> HDFCBK)
 * and rejects ordinary phone numbers or non-DLT sender addresses.
 */
object SenderNormalizer {
    private val PHONE_NUMBER_REGEX = Regex("""^\+?[0-9\s\-()]{7,}$""")
    private val DLT_HEADER_REGEX = Regex("""^(?:[A-Z0-9]{2}-)?([A-Z0-9]{3,12})(?:-[A-Z0-9]{1,2})?$""")

    fun normalize(rawAddress: String?): String? {
        val trimmed = rawAddress?.trim()?.uppercase(Locale.US) ?: return null
        if (trimmed.isEmpty()) return null
        if (PHONE_NUMBER_REGEX.matches(trimmed)) return null

        val match = DLT_HEADER_REGEX.matchEntire(trimmed) ?: return null
        val coreHeader = match.groupValues[1]
        if (coreHeader.all { it.isDigit() }) return null
        return coreHeader
    }
}
