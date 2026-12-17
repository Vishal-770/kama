package com.khacks.mobileapp

import android.app.Activity
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.Permission
import app.tauri.annotation.PermissionCallback
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import com.khacks.mobileapp.models.SmsClassification
import com.khacks.mobileapp.models.SmsRecord
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

@InvokeArg
class ScanSmsRangeArgs {
    var startDate: Long = 0L
    var endDate: Long = 0L
}

@TauriPlugin(
    permissions = [
        Permission(
            strings = [android.Manifest.permission.READ_SMS],
            alias = "readSms"
        )
    ]
)
class FinancialSmsPlugin(private val activity: Activity) : Plugin(activity) {

    companion object {
        private const val ALIAS_READ_SMS = "readSms"
        private val SENSITIVE_DIGITS_REGEX = Regex("""\b(\d{4,})(\d{4})\b""")
    }

    private val permissionManager by lazy { SmsPermissionManager(activity) }
    private val senderRegistry by lazy { SenderRegistry(activity.applicationContext) }
    private val smsRepository by lazy { SmsRepository(activity.contentResolver, senderRegistry) }
    private val parserRegistry by lazy { TransactionParserRegistry() }

    @Command
    fun checkSmsPermission(invoke: Invoke) {
        val status = permissionManager.resolveStatus(getPermissionState(ALIAS_READ_SMS))
        val result = JSObject()
        result.put("status", status)
        invoke.resolve(result)
    }

    @Command
    fun requestSmsPermission(invoke: Invoke) {
        if (permissionManager.isGranted(getPermissionState(ALIAS_READ_SMS))) {
            val result = JSObject()
            result.put("status", "granted")
            invoke.resolve(result)
            return
        }
        requestPermissionForAlias(ALIAS_READ_SMS, invoke, "onReadSmsPermissionResult")
    }

    @PermissionCallback
    fun onReadSmsPermissionResult(invoke: Invoke) {
        val status = permissionManager.resolveStatus(
            getPermissionState(ALIAS_READ_SMS),
            afterPrompt = true
        )
        val result = JSObject()
        result.put("status", status)
        invoke.resolve(result)
    }

    @Command
    fun scanFinancialSms(invoke: Invoke) {
        if (!permissionManager.isGranted(getPermissionState(ALIAS_READ_SMS))) {
            invoke.reject("READ_SMS permission is required before scanning.")
            return
        }

        val args = invoke.parseArgs(ScanSmsRangeArgs::class.java)
        val now = System.currentTimeMillis()
        val endTimestamp = if (args.endDate > 0L) args.endDate else now
        val startTimestamp = if (args.startDate > 0L) {
            args.startDate
        } else {
            endTimestamp - 90L * 24L * 60L * 60L * 1000L
        }

        val stageOne: StageOneResult
        try {
            stageOne = smsRepository.fetchApprovedFinancialSms(startTimestamp, endTimestamp)
        } catch (se: SecurityException) {
            invoke.reject("Permission denied while querying SMS inbox.")
            return
        } catch (e: Exception) {
            invoke.reject("Failed to scan SMS inbox: ${e.message ?: "unknown error"}")
            return
        }
        val approvedRecords: List<SmsRecord> = stageOne.approvedRecords

        val transactions = JSArray()
        val debugMessages = JSArray()
        var parsedCount = 0
        var unparsedCount = 0
        var discardedCount = 0
        var refundCount = 0
        var reversalCount = 0
        var totalCreditMinor = 0L
        var totalDebitMinor = 0L

        for (record in approvedRecords) {
            val receivedIso = formatIsoTimestamp(record.receivedMillis)
            val classification = FinancialSmsClassifier.classify(record.body)

            when (classification) {
                SmsClassification.SUCCESSFUL_CREDIT,
                SmsClassification.SUCCESSFUL_DEBIT,
                SmsClassification.REFUND,
                SmsClassification.REVERSAL -> {
                    val parsed = parserRegistry.parse(record, classification, receivedIso)
                    if (parsed != null) {
                        parsedCount += 1
                        if (classification == SmsClassification.REFUND) refundCount += 1
                        if (classification == SmsClassification.REVERSAL) reversalCount += 1
                        if (parsed.direction == "CREDIT") {
                            totalCreditMinor += parsed.amountMinor
                        } else {
                            totalDebitMinor += parsed.amountMinor
                        }
                        transactions.put(parsed.toJSObject())
                        debugMessages.put(
                            buildDebugEntry(
                                record,
                                receivedIso,
                                "parsed",
                                "Classified as ${classification.name}",
                                record.body
                            )
                        )
                    } else {
                        unparsedCount += 1
                        debugMessages.put(
                            buildDebugEntry(
                                record,
                                receivedIso,
                                "unparsed",
                                "Classified as ${classification.name}, amount not extracted",
                                record.body
                            )
                        )
                    }
                }
                SmsClassification.OTP,
                SmsClassification.PROMOTION,
                SmsClassification.PAYMENT_REQUEST,
                SmsClassification.FAILED_TRANSACTION,
                SmsClassification.PENDING_TRANSACTION,
                SmsClassification.BALANCE_ENQUIRY -> {
                    discardedCount += 1
                    debugMessages.put(
                        buildDebugEntry(
                            record,
                            receivedIso,
                            "discarded",
                            "Discarded: ${classification.name}",
                            record.body
                        )
                    )
                }
                SmsClassification.UNKNOWN -> {
                    unparsedCount += 1
                    debugMessages.put(
                        buildDebugEntry(
                            record,
                            receivedIso,
                            "unparsed",
                            "Classified as UNKNOWN",
                            record.body
                        )
                    )
                }
            }
        }

        val unmatchedHeadersJson = JSArray()
        for (h in stageOne.unmatchedCommercialHeaders) {
            unmatchedHeadersJson.put(h)
        }

        val response = JSObject()
        response.put("registryVersion", senderRegistry.version)
        response.put("totalInboxChecked", stageOne.totalInboxChecked)
        response.put("totalMatchingMessages", approvedRecords.size)
        response.put("unmatchedCommercialHeaders", unmatchedHeadersJson)
        response.put("parsedCount", parsedCount)
        response.put("unparsedCount", unparsedCount)
        response.put("discardedCount", discardedCount)
        response.put("refundCount", refundCount)
        response.put("reversalCount", reversalCount)
        response.put("totalCreditMinor", totalCreditMinor)
        response.put("totalDebitMinor", totalDebitMinor)
        response.put("transactions", transactions)
        response.put("debugMessages", debugMessages)
        invoke.resolve(response)
    }

    private fun buildDebugEntry(
        record: SmsRecord,
        receivedIso: String,
        status: String,
        reason: String,
        body: String,
    ): JSObject {
        val entry = JSObject()
        entry.put("id", record.id.toString())
        entry.put("senderId", record.rawAddress)
        entry.put("normalizedHeader", record.normalizedHeader)
        entry.put("institution", record.institution.name)
        entry.put("receivedAt", receivedIso)
        entry.put("status", status)
        entry.put("reason", reason)
        entry.put("maskedBody", maskSensitiveBody(body))
        return entry
    }

    private fun maskSensitiveBody(body: String): String {
        return SENSITIVE_DIGITS_REGEX.replace(body) { match ->
            val last4 = match.groupValues[2]
            "XXXX$last4"
        }
    }

    private fun formatIsoTimestamp(millis: Long): String {
        val sdf = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US)
        sdf.timeZone = TimeZone.getTimeZone("UTC")
        return sdf.format(Date(millis))
    }
}
