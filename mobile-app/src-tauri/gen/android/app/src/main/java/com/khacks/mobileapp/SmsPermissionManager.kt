package com.khacks.mobileapp

import android.Manifest
import android.app.Activity
import android.content.pm.PackageManager
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import app.tauri.PermissionState

/** Manages READ_SMS runtime permission checks and graceful status mapping. */
class SmsPermissionManager(private val activity: Activity) {

    fun isGranted(pluginState: PermissionState?): Boolean {
        return ContextCompat.checkSelfPermission(
            activity,
            Manifest.permission.READ_SMS
        ) == PackageManager.PERMISSION_GRANTED || pluginState == PermissionState.GRANTED
    }

    fun resolveStatus(pluginState: PermissionState?, afterPrompt: Boolean = false): String {
        if (isGranted(pluginState)) return "granted"

        return when (pluginState) {
            PermissionState.GRANTED -> "granted"
            PermissionState.DENIED -> {
                if (afterPrompt && !ActivityCompat.shouldShowRequestPermissionRationale(
                        activity,
                        Manifest.permission.READ_SMS
                    )
                ) {
                    "restricted"
                } else {
                    "denied"
                }
            }
            PermissionState.PROMPT, PermissionState.PROMPT_WITH_RATIONALE, null -> "prompt"
        }
    }
}
