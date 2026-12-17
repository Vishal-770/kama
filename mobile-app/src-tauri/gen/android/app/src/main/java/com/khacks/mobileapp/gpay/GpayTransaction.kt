package com.khacks.mobileapp.gpay

import app.tauri.plugin.JSObject

enum class GpayDirection {
    CREDIT,
    DEBIT,
}

/**
 * Normalized Google Pay notification transaction stored on-device.
 * Raw notification text is intentionally omitted from this model.
 */
data class GpayTransaction(
    val id: String,
    val source: String = SOURCE_GPAY_NOTIFICATION,
    val direction: GpayDirection,
    val amountMinor: Long,
    val currency: String = CURRENCY_INR,
    val notificationTimestampMs: Long,
    val reference: String? = null,
    val owner: String? = null,
    val supersedesId: String? = null,
) {
    init {
        require(id.isNotBlank()) { "id must not be blank" }
        require(amountMinor > 0L) { "amountMinor must be positive" }
        require(currency == CURRENCY_INR) { "Only INR currency is supported" }
    }

    fun toJSObject(): JSObject {
        return JSObject().apply {
            put("id", id)
            put("source", source)
            put("direction", direction.name)
            put("amountMinor", amountMinor)
            put("currency", currency)
            put("notificationTimestampMs", notificationTimestampMs)
            put("reference", reference)
            put("owner", owner)
            put("supersedesId", supersedesId)
        }
    }

    companion object {
        const val SOURCE_GPAY_NOTIFICATION = "gpay_notification"
        const val CURRENCY_INR = "INR"
    }
}
