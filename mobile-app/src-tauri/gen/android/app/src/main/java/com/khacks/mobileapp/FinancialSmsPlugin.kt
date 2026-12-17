package com.khacks.mobileapp

import android.Manifest
import android.app.Activity
import android.content.pm.PackageManager
import android.provider.Telephony
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import app.tauri.PermissionState
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.Permission
import app.tauri.annotation.PermissionCallback
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import app.tauri.plugin.Invoke
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import kotlin.math.roundToLong

@InvokeArg
class ScanSmsArgs {
    var days: Int = 30
}

private data class BankSenderSpec(
    val bankName: String,
    val codes: List<String>,
)

@TauriPlugin(
    permissions = [
        Permission(
            strings = [Manifest.permission.READ_SMS],
            alias = "readSms"
        )
    ]
)
class FinancialSmsPlugin(private val activity: Activity) : Plugin(activity) {

    companion object {
        private const val ALIAS_READ_SMS = "readSms"

        // Validated TRAI DLT sender codes for major Indian banks
        private val BANK_SENDERS = listOf(
            BankSenderSpec("State Bank of India", listOf("SBIINB", "SBIPSG", "SBICRD", "SBIUPI", "ATMSBI", "CBSSBI", "SBIATM", "SBIYNO")),
            BankSenderSpec("HDFC Bank", listOf("HDFCBK", "HDFCCC", "HDFCUP", "HDFCLN")),
            BankSenderSpec("ICICI Bank", listOf("ICICIB", "ICICIC", "ICICIU")),
            BankSenderSpec("Axis Bank", listOf("AXISBK", "AXISCC", "AXISBN")),
            BankSenderSpec("Kotak Mahindra Bank", listOf("KOTAKB", "KOTAKC", "KOTAKM")),
            BankSenderSpec("Indian Bank", listOf("INDBNK", "INDNBK", "IDIBBK", "IBALRT")),
            BankSenderSpec("Canara Bank", listOf("CANBNK", "CNRBKK", "CANARA")),
            BankSenderSpec("Federal Bank", listOf("FEDBNK", "FEDRAL", "FEDUPI")),
        )

        // Exclusion patterns (checked before parsing)
        private val OTP_REGEX = Regex(
            """\b(otp|one\s*time\s*password|verification\s*code|auth\s*code|cvv|mpin)\b""",
            RegexOption.IGNORE_CASE
        )
        private val FAILED_REGEX = Regex(
            """\b(failed|declined|unsuccessful|rejected|bounced|could\s+not\s+be\s+processed|timed\s+out|not\s+completed)\b""",
            RegexOption.IGNORE_CASE
        )
        private val PAYMENT_REQUEST_REGEX = Regex(
            """\b(has\s+requested|payment\s+request|collect\s+request|approve\s+to\s+pay|mandate\s+request|requesting\s+money)\b""",
            RegexOption.IGNORE_CASE
        )
        private val PENDING_REGEX = Regex(
            """\b(pending|in\s+progress|under\s+process|scheduled\s+for)\b""",
            RegexOption.IGNORE_CASE
        )

        // Settled transaction direction patterns
        private val DEBIT_REGEX = Regex(
            """\b(debited|withdrawn|spent|paid|deducted|sent\s+to|dr\.?\b|debited\s+by)\b""",
            RegexOption.IGNORE_CASE
        )
        private val CREDIT_REGEX = Regex(
            """\b(credited|deposited|received|refunded|cr\.?\b|credited\s+by|credited\s+to)\b""",
            RegexOption.IGNORE_CASE
        )
        private val PROMO_REGEX = Regex(
            """\b(pre-?approved|apply\s+now|cashback\s+up\s*to|instant\s+loan|click\s+here|avail\s+now|win\s+up\s*to)\b""",
            RegexOption.IGNORE_CASE
        )

        // Monetary amount in INR (supports Rs., Rs, INR, ₹ with commas and optional decimals)
        private val AMOUNT_REGEX = Regex(
            """(?:rs\.?|inr|₹)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)""",
            RegexOption.IGNORE_CASE
        )
        private val ALT_AMOUNT_REGEX = Regex(
            """\b(?:debited|credited|spent|paid|received|withdrawn|deposited)\s+(?:by|with|for|of)?\s*(?:rs\.?|inr|₹)?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)""",
            RegexOption.IGNORE_CASE
        )

        // Available balance
        private val BALANCE_REGEX = Regex(
            """(?:avl\.?\s*bal(?:ance)?|available\s*bal(?:ance)?|avail\.?\s*bal|bal(?:ance)?)\s*(?:is|:)?\s*(?:rs\.?|inr|₹)?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)""",
            RegexOption.IGNORE_CASE
        )

        // Masked account or card number
        private val ACCOUNT_REGEX = Regex(
            """(?:a/c|acct|account|card)\s*(?:no\.?|number)?\s*(?:ending\s*(?:with|in)?\s*)?[:\-]?\s*([xX*]{2,}[0-9]{3,4}|[0-9]{4})""",
            RegexOption.IGNORE_CASE
        )

        // Transaction reference / UTR
        private val UTR_REGEX = Regex(
            """(?:utr|ref(?:\s*no\.?|\s*id)?|upi\s*ref(?:\s*no)?|imps\s*ref|neft\s*ref|txn\s*(?:id|no)|rrn)\s*[:#\-]?\s*([A-Z0-9]{6,24})""",
            RegexOption.IGNORE_CASE
        )

        // Date inside SMS body (e.g., 12-10-2026, 12/10/26, 12-Oct-2026, 12 Oct 26)
        private val TX_DATE_REGEX = Regex(
            """\b(\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|\d{1,2}[-\s](?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[-\s]\d{2,4})\b""",
            RegexOption.IGNORE_CASE
        )

        // Payment method detection
        private val METHOD_RULES = listOf(
            "UPI" to Regex("""\bupi\b""", RegexOption.IGNORE_CASE),
            "IMPS" to Regex("""\bimps\b""", RegexOption.IGNORE_CASE),
            "NEFT" to Regex("""\bneft\b""", RegexOption.IGNORE_CASE),
            "RTGS" to Regex("""\brtgs\b""", RegexOption.IGNORE_CASE),
            "ATM" to Regex("""\batm\b""", RegexOption.IGNORE_CASE),
            "POS" to Regex("""\bpos\b""", RegexOption.IGNORE_CASE),
            "CARD" to Regex("""\b(debit\s*card|credit\s*card|card\s*(?:ending|no|xx))\b""", RegexOption.IGNORE_CASE),
            "CHEQUE" to Regex("""\b(cheque|chq)\b""", RegexOption.IGNORE_CASE),
            "NETBANKING" to Regex("""\b(net\s*banking|internet\s*banking|inb)\b""", RegexOption.IGNORE_CASE),
        )

        // Mask long digit sequences (8+ digits) in debug view to protect account numbers
        private val SENSITIVE_DIGITS_REGEX = Regex("""\b(\d{4,})(\d{4})\b""")
    }

    private fun hasReadSmsPermission(): Boolean {
        return ContextCompat.checkSelfPermission(
            activity,
            Manifest.permission.READ_SMS
        ) == PackageManager.PERMISSION_GRANTED ||
            getPermissionState(ALIAS_READ_SMS) == PermissionState.GRANTED
    }

    @Command
    fun checkSmsPermission(invoke: Invoke) {
        val result = JSObject()
        if (hasReadSmsPermission()) {
            result.put("status", "granted")
        } else {
            result.put("status", mapPermissionState(getPermissionState(ALIAS_READ_SMS)))
        }
        invoke.resolve(result)
    }

    @Command
    fun requestSmsPermission(invoke: Invoke) {
        if (hasReadSmsPermission()) {
            val result = JSObject()
            result.put("status", "granted")
            invoke.resolve(result)
            return
        }
        requestPermissionForAlias(ALIAS_READ_SMS, invoke, "onReadSmsPermissionResult")
    }

    @PermissionCallback
    fun onReadSmsPermissionResult(invoke: Invoke) {
        val result = JSObject()
        if (hasReadSmsPermission()) {
            result.put("status", "granted")
            invoke.resolve(result)
            return
        }
        val state = getPermissionState(ALIAS_READ_SMS)
        val mapped = if (state == PermissionState.DENIED) {
            val canAskAgain = ActivityCompat.shouldShowRequestPermissionRationale(
                activity,
                Manifest.permission.READ_SMS
            )
            if (!canAskAgain) "restricted" else "denied"
        } else {
            mapPermissionState(state)
        }
        result.put("status", mapped)
        invoke.resolve(result)
    }

    @Command
    fun scanFinancialSms(invoke: Invoke) {
        if (!hasReadSmsPermission()) {
            invoke.reject("READ_SMS permission is required before scanning.")
            return
        }

        val args = invoke.parseArgs(ScanSmsArgs::class.java)
        val days = when (args.days) {
            30, 90, 180 -> args.days
            else -> 30
        }

        val cutoffMillis = System.currentTimeMillis() - days.toLong() * 24L * 60L * 60L * 1000L

        // Build parameterized ContentResolver sender filter for DLT headers
        val likePatterns = mutableListOf<String>()
        for (bank in BANK_SENDERS) {
            for (code in bank.codes) {
                likePatterns.add("%$code%")
            }
        }

        val addressClauses = likePatterns.joinToString(" OR ") { "${Telephony.Sms.ADDRESS} LIKE ?" }
        val selection = "${Telephony.Sms.DATE} >= ? AND ($addressClauses)"
        val selectionArgs = Array(1 + likePatterns.size) { index ->
            if (index == 0) cutoffMillis.toString() else likePatterns[index - 1]
        }

        val projection = arrayOf(
            Telephony.Sms._ID,
            Telephony.Sms.ADDRESS,
            Telephony.Sms.BODY,
            Telephony.Sms.DATE
        )

        val transactions = JSArray()
        val debugMessages = JSArray()
        var totalMatchingMessages = 0
        var parsedCount = 0
        var unparsedCount = 0
        var excludedCount = 0
        var totalCreditPaise = 0L
        var totalDebitPaise = 0L

        try {
            val cursor = activity.contentResolver.query(
                Telephony.Sms.Inbox.CONTENT_URI,
                projection,
                selection,
                selectionArgs,
                "${Telephony.Sms.DATE} DESC"
            )

            cursor?.use { c ->
                val idIdx = c.getColumnIndexOrThrow(Telephony.Sms._ID)
                val addrIdx = c.getColumnIndexOrThrow(Telephony.Sms.ADDRESS)
                val bodyIdx = c.getColumnIndexOrThrow(Telephony.Sms.BODY)
                val dateIdx = c.getColumnIndexOrThrow(Telephony.Sms.DATE)

                while (c.moveToNext()) {
                    val smsId = c.getString(idIdx) ?: continue
                    val sender = c.getString(addrIdx)?.trim() ?: continue
                    val body = c.getString(bodyIdx) ?: continue
                    val receivedMillis = c.getLong(dateIdx)

                    val bankName = resolveBankName(sender) ?: continue
                    totalMatchingMessages += 1

                    val receivedIso = formatIsoTimestamp(receivedMillis)
                    val exclusionReason = getExclusionReason(body)

                    if (exclusionReason != null) {
                        excludedCount += 1
                        debugMessages.put(
                            buildDebugEntry(smsId, sender, bankName, receivedIso, "excluded", exclusionReason, body)
                        )
                        continue
                    }

                    val parsed = parseTransaction(smsId, sender, bankName, body, receivedIso)
                    if (parsed != null) {
                        parsedCount += 1
                        val amountPaise = parsed.getLong("amountPaise")
                        if (parsed.getString("direction") == "CREDIT") {
                            totalCreditPaise += amountPaise
                        } else {
                            totalDebitPaise += amountPaise
                        }
                        transactions.put(parsed)
                        debugMessages.put(
                            buildDebugEntry(smsId, sender, bankName, receivedIso, "parsed", "Extracted transaction", body)
                        )
                    } else {
                        unparsedCount += 1
                        debugMessages.put(
                            buildDebugEntry(smsId, sender, bankName, receivedIso, "unparsed", "No settled amount/direction matched", body)
                        )
                    }
                }
            }
        } catch (se: SecurityException) {
            invoke.reject("Permission denied while querying SMS inbox.")
            return
        } catch (e: Exception) {
            invoke.reject("Failed to scan SMS inbox: ${e.message ?: "unknown error"}")
            return
        }

        val response = JSObject()
        response.put("days", days)
        response.put("totalMatchingMessages", totalMatchingMessages)
        response.put("parsedCount", parsedCount)
        response.put("unparsedCount", unparsedCount)
        response.put("excludedCount", excludedCount)
        response.put("totalCreditPaise", totalCreditPaise)
        response.put("totalDebitPaise", totalDebitPaise)
        response.put("transactions", transactions)
        response.put("debugMessages", debugMessages)
        invoke.resolve(response)
    }

    private fun mapPermissionState(state: PermissionState?): String {
        return when (state) {
            PermissionState.GRANTED -> "granted"
            PermissionState.DENIED -> "denied"
            PermissionState.PROMPT, PermissionState.PROMPT_WITH_RATIONALE, null -> "prompt"
        }
    }

    private fun resolveBankName(sender: String): String? {
        val upper = sender.uppercase(Locale.US)
        for (bank in BANK_SENDERS) {
            for (code in bank.codes) {
                if (upper.contains(code)) {
                    return bank.bankName
                }
            }
        }
        return null
    }

    private fun getExclusionReason(body: String): String? {
        if (OTP_REGEX.containsMatchIn(body)) return "Excluded: OTP / verification code"
        if (FAILED_REGEX.containsMatchIn(body)) return "Excluded: Failed or declined transaction"
        if (PAYMENT_REQUEST_REGEX.containsMatchIn(body)) return "Excluded: Payment / collect request"
        if (PENDING_REGEX.containsMatchIn(body) &&
            !DEBIT_REGEX.containsMatchIn(body) &&
            !CREDIT_REGEX.containsMatchIn(body)
        ) {
            return "Excluded: Pending transaction"
        }
        if (PROMO_REGEX.containsMatchIn(body) &&
            !DEBIT_REGEX.containsMatchIn(body) &&
            !CREDIT_REGEX.containsMatchIn(body)
        ) {
            return "Excluded: Promotional message"
        }
        return null
    }

    private fun parseTransaction(
        smsId: String,
        sender: String,
        bankName: String,
        body: String,
        receivedIso: String,
    ): JSObject? {
        val isDebit = DEBIT_REGEX.containsMatchIn(body)
        val isCredit = CREDIT_REGEX.containsMatchIn(body)
        if (!isDebit && !isCredit) return null

        val direction = when {
            isDebit && !isCredit -> "DEBIT"
            isCredit && !isDebit -> "CREDIT"
            else -> {
                val debitPos = DEBIT_REGEX.find(body)?.range?.first ?: Int.MAX_VALUE
                val creditPos = CREDIT_REGEX.find(body)?.range?.first ?: Int.MAX_VALUE
                if (debitPos <= creditPos) "DEBIT" else "CREDIT"
            }
        }

        val amountStr = AMOUNT_REGEX.find(body)?.groupValues?.getOrNull(1)
            ?: ALT_AMOUNT_REGEX.find(body)?.groupValues?.getOrNull(1)
            ?: return null

        val amountPaise = parseAmountToPaise(amountStr) ?: return null
        if (amountPaise <= 0L) return null

        val balanceStr = BALANCE_REGEX.find(body)?.groupValues?.getOrNull(1)
        val availableBalancePaise = balanceStr?.let { parseAmountToPaise(it) }

        val maskedAccount = ACCOUNT_REGEX.find(body)?.groupValues?.getOrNull(1)?.let { raw ->
            val digits = raw.takeLast(4)
            "XX$digits"
        }

        val referenceUtr = UTR_REGEX.find(body)?.groupValues?.getOrNull(1)
        val transactionDate = TX_DATE_REGEX.find(body)?.groupValues?.getOrNull(1)
        val paymentMethod = METHOD_RULES.firstOrNull { (_, regex) -> regex.containsMatchIn(body) }?.first

        val tx = JSObject()
        tx.put("id", smsId)
        tx.put("bankName", bankName)
        tx.put("senderId", sender)
        tx.put("amountPaise", amountPaise)
        tx.put("direction", direction)
        tx.put("transactionDate", transactionDate)
        tx.put("smsReceivedAt", receivedIso)
        tx.put("referenceUtr", referenceUtr)
        tx.put("maskedAccount", maskedAccount)
        if (availableBalancePaise != null) {
            tx.put("availableBalancePaise", availableBalancePaise)
        } else {
            tx.put("availableBalancePaise", null)
        }
        tx.put("paymentMethod", paymentMethod)
        return tx
    }

    private fun parseAmountToPaise(raw: String): Long? {
        val normalized = raw.replace(",", "").trim()
        val value = normalized.toDoubleOrNull() ?: return null
        return (value * 100.0).roundToLong()
    }

    private fun buildDebugEntry(
        smsId: String,
        sender: String,
        bankName: String,
        receivedIso: String,
        status: String,
        reason: String,
        body: String,
    ): JSObject {
        val entry = JSObject()
        entry.put("id", smsId)
        entry.put("senderId", sender)
        entry.put("bankName", bankName)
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
