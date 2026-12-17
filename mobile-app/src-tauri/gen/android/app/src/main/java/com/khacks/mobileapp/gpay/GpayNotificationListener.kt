package com.khacks.mobileapp.gpay

import android.app.Notification
import android.app.NotificationManager
import android.content.ComponentName
import android.content.Context
import android.os.Build
import android.provider.Settings
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

/**
 * Listens for newly posted Android notifications from Google Pay India
 * (`com.google.android.apps.nbu.paisa.user`) when Notification Access is granted.
 *
 * Raw notification text is only inspected transiently in memory and is never
 * persisted, logged, or sent off-device.
 */
class GpayNotificationListener : NotificationListenerService() {

    override fun onListenerConnected() {
        super.onListenerConnected()
        isConnected = true
        GpayPlugin.notifyAccessStatusChanged("active")
    }

    override fun onListenerDisconnected() {
        isConnected = false
        val status = if (isNotificationAccessGranted(applicationContext)) {
            "connecting"
        } else {
            "disabled"
        }
        GpayPlugin.notifyAccessStatusChanged(status)
        super.onListenerDisconnected()
    }

    override fun onDestroy() {
        isConnected = false
        super.onDestroy()
    }

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        if (sbn == null) return

        // Package filter must run before reading any notification content.
        if (sbn.packageName != GpayNotificationParser.GPAY_INDIA_PACKAGE) return

        // Stop capturing immediately if user revoked Notification Access.
        if (!isNotificationAccessGranted(applicationContext)) return

        val notification = sbn.notification ?: return
        val flags = notification.flags
        val isGroupSummary = (flags and Notification.FLAG_GROUP_SUMMARY) != 0
        val isForegroundService = (flags and Notification.FLAG_FOREGROUND_SERVICE) != 0
        if (isGroupSummary || sbn.isOngoing || isForegroundService) return

        val extras = notification.extras ?: return
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()
        val text = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()
        val bigText = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()
        val subText = extras.getCharSequence(Notification.EXTRA_SUB_TEXT)?.toString()

        val timestampMs = when {
            sbn.postTime > 0L -> sbn.postTime
            notification.`when` > 0L -> notification.`when`
            else -> System.currentTimeMillis()
        }

        val parsed = GpayNotificationParser.parse(
            packageName = sbn.packageName,
            title = title,
            text = text,
            bigText = bigText,
            subText = subText,
            isGroupSummary = false,
            isOngoing = false,
            timestampMs = timestampMs,
        ) ?: return

        val activeOwner = GpayTransactionStore.getActiveOwner(applicationContext)
        val result = GpayTransactionStore
            .getInstance(applicationContext)
            .upsert(
                parsed,
                notificationKey = sbn.key,
                postTimeMs = timestampMs,
                owner = activeOwner,
            )

        // Write to durable storage before emitting an update to the UI.
        if (result.changed) {
            GpayPlugin.notifyActivityUpdated(result.transaction)
        }
    }

    companion object {
        @Volatile
        var isConnected: Boolean = false
            private set

        fun componentName(context: Context): ComponentName {
            return ComponentName(context.applicationContext, GpayNotificationListener::class.java)
        }

        fun isNotificationAccessGranted(context: Context): Boolean {
            val appContext = context.applicationContext
            val component = componentName(appContext)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
                val manager = appContext.getSystemService(NotificationManager::class.java)
                if (manager != null) {
                    return manager.isNotificationListenerAccessGranted(component)
                }
            }
            val enabledListeners = Settings.Secure.getString(
                appContext.contentResolver,
                "enabled_notification_listeners"
            ) ?: return false
            val fullName = component.flattenToString()
            val shortName = component.flattenToShortString()
            return enabledListeners.split(':').any { entry ->
                val trimmed = entry.trim()
                trimmed == fullName || trimmed == shortName
            }
        }

        fun requestRebindIfEnabled(context: Context) {
            if (!isNotificationAccessGranted(context) || isConnected) return
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                runCatching {
                    requestRebind(componentName(context))
                }
            }
        }
    }
}
