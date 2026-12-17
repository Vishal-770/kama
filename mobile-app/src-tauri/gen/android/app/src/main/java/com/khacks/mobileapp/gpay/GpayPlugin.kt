package com.khacks.mobileapp.gpay

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.provider.Settings
import android.webkit.WebView
import androidx.appcompat.app.AppCompatActivity
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.lang.ref.WeakReference

@InvokeArg
class OwnerFilterArgs {
    var owner: String? = null
}

@TauriPlugin
class GpayPlugin(private val activity: Activity) : Plugin(activity) {

    init {
        activeInstance = WeakReference(this)
    }

    override fun load(webView: WebView) {
        super.load(webView)
        activeInstance = WeakReference(this)
    }

    override fun onResume(activity: AppCompatActivity) {
        super.onResume(activity)
        activeInstance = WeakReference(this)
        notifyAccessStatusChanged(resolveAccessStatus())
    }

    override fun onDestroy(activity: AppCompatActivity) {
        if (activeInstance?.get() === this) {
            activeInstance = null
        }
        super.onDestroy(activity)
    }

    @Command
    fun getAccessStatus(invoke: Invoke) {
        val status = resolveAccessStatus()
        if (status == "connecting") {
            GpayNotificationListener.requestRebindIfEnabled(activity.applicationContext)
        }
        val result = JSObject()
        result.put("status", status)
        invoke.resolve(result)
    }

    @Command
    fun openNotificationAccessSettings(invoke: Invoke) {
        val targetActivity = presentingActivity(invoke) ?: activity
        val settingsIntent = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).apply {
            if (targetActivity === activity && (targetActivity.isFinishing || targetActivity.isDestroyed)) {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
        }

        try {
            targetActivity.startActivity(settingsIntent)
            val result = JSObject()
            result.put("opened", true)
            invoke.resolve(result)
        } catch (_: ActivityNotFoundException) {
            try {
                targetActivity.startActivity(Intent(Settings.ACTION_SETTINGS))
                val result = JSObject()
                result.put("opened", true)
                invoke.resolve(result)
            } catch (e: Exception) {
                invoke.reject("Unable to open Android Notification Access settings: ${e.message ?: "unknown error"}")
            }
        } catch (e: Exception) {
            invoke.reject("Unable to open Android Notification Access settings: ${e.message ?: "unknown error"}")
        }
    }

    @Command
    fun setActiveAccount(invoke: Invoke) {
        val args = runCatching { invoke.parseArgs(OwnerFilterArgs::class.java) }.getOrNull()
        val norm = GpayTransactionStore.normalizeOwner(args?.owner)
        GpayTransactionStore.setActiveOwner(activity.applicationContext, norm)
        val res = JSObject().apply {
            put("owner", norm)
        }
        invoke.resolve(res)
    }

    @Command
    fun listTransactions(invoke: Invoke) {
        val args = runCatching { invoke.parseArgs(OwnerFilterArgs::class.java) }.getOrNull()
        val store = GpayTransactionStore.getInstance(activity.applicationContext)
        val owner = GpayTransactionStore.normalizeOwner(args?.owner)
        val transactions = if (owner != null) {
            store.list(owner)
        } else {
            emptyList()
        }
        val array = JSArray()
        transactions.forEach { tx -> array.put(tx.toJSObject()) }

        val result = JSObject()
        result.put("transactions", array)
        invoke.resolve(result)
    }

    @Command
    fun listLegacyTransactions(invoke: Invoke) {
        val store = GpayTransactionStore.getInstance(activity.applicationContext)
        val transactions = store.listLegacy()
        val array = JSArray()
        transactions.forEach { tx -> array.put(tx.toJSObject()) }
        val result = JSObject().apply { put("transactions", array) }
        invoke.resolve(result)
    }

    @Command
    fun claimLegacyTransactions(invoke: Invoke) {
        val args = runCatching { invoke.parseArgs(OwnerFilterArgs::class.java) }.getOrNull()
        val owner = GpayTransactionStore.normalizeOwner(args?.owner)
        if (owner == null) {
            invoke.reject("An active signed-in account is required to claim legacy records.")
            return
        }
        val store = GpayTransactionStore.getInstance(activity.applicationContext)
        val claimed = store.claimLegacy(owner)
        val updated = store.list(owner)
        val array = JSArray().apply { updated.forEach { put(it.toJSObject()) } }
        trigger(EVENT_ACTIVITY_UPDATED, JSObject().apply { put("reason", "legacy_claimed") })
        invoke.resolve(JSObject().apply {
            put("claimedCount", claimed)
            put("transactions", array)
        })
    }

    @Command
    fun discardLegacyTransactions(invoke: Invoke) {
        val store = GpayTransactionStore.getInstance(activity.applicationContext)
        val discarded = store.discardLegacy()
        invoke.resolve(JSObject().apply { put("discardedCount", discarded) })
    }

    @Command
    fun clearTransactions(invoke: Invoke) {
        val args = runCatching { invoke.parseArgs(OwnerFilterArgs::class.java) }.getOrNull()
        val owner = GpayTransactionStore.normalizeOwner(args?.owner)
        val store = GpayTransactionStore.getInstance(activity.applicationContext)
        store.clear(owner)

        val payload = JSObject().apply {
            put("reason", "cleared")
        }
        trigger(EVENT_ACTIVITY_UPDATED, payload)

        val result = JSObject().apply {
            put("cleared", true)
            put("transactions", JSArray())
        }
        invoke.resolve(result)
    }

    private fun resolveAccessStatus(): String {
        val appContext = activity.applicationContext
        if (!GpayNotificationListener.isNotificationAccessGranted(appContext)) {
            return "disabled"
        }
        return if (GpayNotificationListener.isConnected) "active" else "connecting"
    }

    companion object {
        const val EVENT_ACTIVITY_UPDATED = "gpayActivityUpdated"
        const val EVENT_ACCESS_STATUS_CHANGED = "gpayAccessStatusChanged"

        @Volatile
        private var activeInstance: WeakReference<GpayPlugin>? = null

        fun notifyActivityUpdated(transaction: GpayTransaction) {
            val plugin = activeInstance?.get() ?: return
            val payload = JSObject().apply {
                put("reason", "transaction_captured")
                put("transaction", transaction.toJSObject())
            }
            plugin.trigger(EVENT_ACTIVITY_UPDATED, payload)
        }

        fun notifyAccessStatusChanged(status: String) {
            val plugin = activeInstance?.get() ?: return
            val payload = JSObject().apply {
                put("status", status)
            }
            plugin.trigger(EVENT_ACCESS_STATUS_CHANGED, payload)
        }
    }
}
