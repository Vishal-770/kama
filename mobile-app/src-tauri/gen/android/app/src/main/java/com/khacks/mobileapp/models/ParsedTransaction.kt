package com.khacks.mobileapp.models

import app.tauri.plugin.JSObject

data class InstitutionSpec(
    val id: String,
    val name: String,
    val headers: Set<String>,
)

data class SmsMetadata(
    val id: Long,
    val rawAddress: String,
    val normalizedHeader: String,
    val institution: InstitutionSpec,
    val receivedMillis: Long,
)

data class SmsRecord(
    val id: Long,
    val rawAddress: String,
    val normalizedHeader: String,
    val institution: InstitutionSpec,
    val body: String,
    val receivedMillis: Long,
)

enum class SmsClassification {
    SUCCESSFUL_CREDIT,
    SUCCESSFUL_DEBIT,
    REFUND,
    REVERSAL,
    OTP,
    PROMOTION,
    PAYMENT_REQUEST,
    FAILED_TRANSACTION,
    PENDING_TRANSACTION,
    BALANCE_ENQUIRY,
    UNKNOWN,
}

data class ParsedTransaction(
    val id: String,
    val institutionId: String,
    val institution: String,
    val senderId: String,
    val normalizedHeader: String,
    val classification: String,
    val direction: String,
    val amountMinor: Long,
    val currency: String = "INR",
    val paymentMethod: String? = null,
    val accountLastFour: String? = null,
    val reference: String? = null,
    val availableBalanceMinor: Long? = null,
    val transactionDate: String? = null,
    val smsReceivedAt: String,
) {
    fun toJSObject(): JSObject {
        val obj = JSObject()
        obj.put("id", id)
        obj.put("institutionId", institutionId)
        obj.put("institution", institution)
        obj.put("senderId", senderId)
        obj.put("normalizedHeader", normalizedHeader)
        obj.put("classification", classification)
        obj.put("direction", direction)
        obj.put("amountMinor", amountMinor)
        obj.put("currency", currency)
        obj.put("paymentMethod", paymentMethod)
        obj.put("accountLastFour", accountLastFour)
        obj.put("reference", reference)
        if (availableBalanceMinor != null) {
            obj.put("availableBalanceMinor", availableBalanceMinor)
        } else {
            obj.put("availableBalanceMinor", null)
        }
        obj.put("transactionDate", transactionDate)
        obj.put("smsReceivedAt", smsReceivedAt)
        return obj
    }
}
