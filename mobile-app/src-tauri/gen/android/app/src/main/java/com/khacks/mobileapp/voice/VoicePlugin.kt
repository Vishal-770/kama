package com.khacks.mobileapp.voice

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import app.tauri.PermissionState
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.Permission
import app.tauri.annotation.PermissionCallback
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.util.Locale

@InvokeArg
class StartListeningArgs {
    var locale: String? = null
}

@InvokeArg
class SpeakReplyArgs {
    lateinit var text: String
    var locale: String? = null
    var utteranceId: String? = null
}

@TauriPlugin(
    permissions = [
        Permission(
            strings = [Manifest.permission.RECORD_AUDIO],
            alias = "recordAudio",
        )
    ]
)
class VoicePlugin(private val activity: Activity) : Plugin(activity) {

    private var speechRecognizer: SpeechRecognizer? = null
    private var tts: TextToSpeech? = null
    private var ttsInitialized = false
    private var ttsInitError = false
    private var currentRecognitionMode = "unavailable"
    private var pendingSpeakInvoke: Invoke? = null
    private var pendingSpeakArgs: SpeakReplyArgs? = null
    private var recognitionSessionId: Long = 0L
    private var activeUtteranceId: String? = null
    private var smoothedRmsLevel: Float = 0f
    private var lastRmsEmitMs: Long = 0L

    @Command
    fun checkMicPermission(invoke: Invoke) {
        val result = JSObject()
        result.put("status", resolveMicStatus(getPermissionState(ALIAS_RECORD_AUDIO)))
        invoke.resolve(result)
    }

    @Command
    fun requestMicPermission(invoke: Invoke) {
        if (isMicGranted(getPermissionState(ALIAS_RECORD_AUDIO))) {
            val result = JSObject()
            result.put("status", "granted")
            invoke.resolve(result)
            return
        }
        requestPermissionForAlias(ALIAS_RECORD_AUDIO, invoke, "onRecordAudioPermissionResult")
    }

    @PermissionCallback
    fun onRecordAudioPermissionResult(invoke: Invoke) {
        val result = JSObject()
        result.put(
            "status",
            resolveMicStatus(getPermissionState(ALIAS_RECORD_AUDIO), afterPrompt = true),
        )
        invoke.resolve(result)
    }

    @Command
    fun getVoiceCapabilities(invoke: Invoke) {
        ensureTtsInitialized()
        val appContext = activity.applicationContext
        val onDeviceSupported =
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
                SpeechRecognizer.isOnDeviceRecognitionAvailable(appContext)
        val networkSupported = SpeechRecognizer.isRecognitionAvailable(appContext)
        val processingMode = when {
            onDeviceSupported -> "on_device"
            networkSupported -> "system_service"
            else -> "unavailable"
        }

        val locales = collectAvailableLocales()

        val res = JSObject().apply {
            put("micPermission", resolveMicStatus(getPermissionState(ALIAS_RECORD_AUDIO)))
            put("sttAvailable", onDeviceSupported || networkSupported)
            put("onDeviceSttSupported", onDeviceSupported)
            put("processingMode", processingMode)
            put("ttsReady", ttsInitialized && !ttsInitError)
            put("supportedLocales", locales)
        }
        invoke.resolve(res)
    }

    @Command
    fun startListening(invoke: Invoke) {
        if (!isMicGranted(getPermissionState(ALIAS_RECORD_AUDIO))) {
            invoke.reject("Microphone permission is required for push-to-talk.")
            return
        }

        val args = invoke.parseArgs(StartListeningArgs::class.java)
        val localeTag = args.locale?.trim()?.takeIf { it.isNotEmpty() } ?: "en-IN"
        val appContext = activity.applicationContext

        val onDeviceSupported =
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
                SpeechRecognizer.isOnDeviceRecognitionAvailable(appContext)
        val networkSupported = SpeechRecognizer.isRecognitionAvailable(appContext)
        if (!onDeviceSupported && !networkSupported) {
            invoke.reject("Speech recognition engine is not available on this device.")
            return
        }

        activity.runOnUiThread {
            try {
                // Always stop active TTS playback before opening microphone
                activeUtteranceId = null
                tts?.stop()
                emitTtsEvent("stopped", JSObject())

                recognitionSessionId += 1L
                val sessionId = recognitionSessionId
                smoothedRmsLevel = 0f
                lastRmsEmitMs = 0L

                speechRecognizer?.destroy()
                speechRecognizer = null

                val recognizer = if (onDeviceSupported) {
                    currentRecognitionMode = "on_device"
                    SpeechRecognizer.createOnDeviceSpeechRecognizer(appContext)
                } else {
                    currentRecognitionMode = "system_service"
                    SpeechRecognizer.createSpeechRecognizer(appContext)
                }
                recognizer.setRecognitionListener(buildRecognitionListener(sessionId))
                speechRecognizer = recognizer

                val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                    putExtra(
                        RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                        RecognizerIntent.LANGUAGE_MODEL_FREE_FORM,
                    )
                    putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE, localeTag)
                    putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
                    if (onDeviceSupported && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                        putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
                    }
                }
                recognizer.startListening(intent)

                val res = JSObject().apply {
                    put("started", true)
                    put("processingMode", currentRecognitionMode)
                    put("sessionId", sessionId)
                }
                invoke.resolve(res)
            } catch (e: Exception) {
                invoke.reject("Unable to start speech recognition: ${e.message ?: "unknown error"}")
            }
        }
    }

    @Command
    fun stopListening(invoke: Invoke) {
        activity.runOnUiThread {
            speechRecognizer?.stopListening()
            val res = JSObject().apply { put("stopped", true) }
            invoke.resolve(res)
        }
    }

    @Command
    fun cancelListening(invoke: Invoke) {
        activity.runOnUiThread {
            val cancelledSession = recognitionSessionId
            recognitionSessionId += 1L
            speechRecognizer?.cancel()
            speechRecognizer?.destroy()
            speechRecognizer = null
            emitVoiceEvent("cancelled", JSObject().apply { put("sessionId", cancelledSession) })
            val res = JSObject().apply { put("cancelled", true) }
            invoke.resolve(res)
        }
    }

    @Command
    fun speakReply(invoke: Invoke) {
        val args = invoke.parseArgs(SpeakReplyArgs::class.java)
        val cleanText = sanitizeForSpeech(args.text)
        if (cleanText.isEmpty()) {
            invoke.reject("No text available to speak.")
            return
        }

        activity.runOnUiThread {
            if (ttsInitError) {
                invoke.reject("Text-to-speech engine is unavailable on this device.")
                return@runOnUiThread
            }
            if (!ttsInitialized) {
                pendingSpeakInvoke = invoke
                pendingSpeakArgs = args
                ensureTtsInitialized()
                return@runOnUiThread
            }
            dispatchSpeak(invoke, args)
        }
    }

    @Command
    fun stopSpeaking(invoke: Invoke) {
        activity.runOnUiThread {
            activeUtteranceId = null
            tts?.stop()
            emitTtsEvent("stopped", JSObject())
            val res = JSObject().apply { put("stopped", true) }
            invoke.resolve(res)
        }
    }

    @Command
    fun releaseVoice(invoke: Invoke) {
        releaseResources()
        val res = JSObject().apply { put("released", true) }
        invoke.resolve(res)
    }

    override fun onPause(activity: AppCompatActivity) {
        super.onPause(activity)
        activity.runOnUiThread {
            speechRecognizer?.cancel()
            speechRecognizer?.destroy()
            speechRecognizer = null
            tts?.stop()
        }
    }

    override fun onDestroy(activity: AppCompatActivity) {
        releaseResources()
        super.onDestroy(activity)
    }

    private fun releaseResources() {
        activity.runOnUiThread {
            recognitionSessionId += 1L
            activeUtteranceId = null
            speechRecognizer?.cancel()
            speechRecognizer?.destroy()
            speechRecognizer = null
            tts?.stop()
            tts?.shutdown()
            tts = null
            ttsInitialized = false
            ttsInitError = false
            pendingSpeakInvoke = null
            pendingSpeakArgs = null
        }
    }

    private fun collectAvailableLocales(): JSArray {
        val locales = JSArray()
        if (ttsInitialized && !ttsInitError) {
            for (tag in CANDIDATE_LOCALES) {
                val loc = Locale.forLanguageTag(tag)
                val status = tts?.isLanguageAvailable(loc) ?: TextToSpeech.LANG_NOT_SUPPORTED
                if (status >= TextToSpeech.LANG_AVAILABLE) {
                    locales.put(tag)
                }
            }
        } else {
            locales.put("en-IN")
            locales.put("en-US")
        }
        return locales
    }

    private fun ensureTtsInitialized() {
        if (tts != null || ttsInitError) return
        val appContext = activity.applicationContext
        tts = TextToSpeech(appContext) { status ->
            activity.runOnUiThread {
                if (status == TextToSpeech.SUCCESS) {
                    ttsInitialized = true
                    tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                        override fun onStart(utteranceId: String?) {
                            if (utteranceId == null || utteranceId != activeUtteranceId) return
                            emitTtsEvent("started", JSObject().apply { put("utteranceId", utteranceId) })
                        }

                        override fun onDone(utteranceId: String?) {
                            if (utteranceId == null || utteranceId != activeUtteranceId) return
                            activeUtteranceId = null
                            emitTtsEvent("done", JSObject().apply { put("utteranceId", utteranceId) })
                        }

                        @Deprecated("Deprecated in Java")
                        override fun onError(utteranceId: String?) {
                            if (utteranceId == null || utteranceId != activeUtteranceId) return
                            activeUtteranceId = null
                            emitTtsEvent(
                                "error",
                                JSObject().apply {
                                    put("utteranceId", utteranceId)
                                    put("message", "Speech playback failed.")
                                },
                            )
                        }

                        override fun onError(utteranceId: String?, errorCode: Int) {
                            if (utteranceId == null || utteranceId != activeUtteranceId) return
                            activeUtteranceId = null
                            emitTtsEvent(
                                "error",
                                JSObject().apply {
                                    put("utteranceId", utteranceId)
                                    put("message", "Speech playback failed (code $errorCode).")
                                },
                            )
                        }

                        override fun onStop(utteranceId: String?, interrupted: Boolean) {
                            if (utteranceId != null && utteranceId == activeUtteranceId) {
                                activeUtteranceId = null
                            }
                            emitTtsEvent("stopped", JSObject().apply { put("utteranceId", utteranceId) })
                        }
                    })
                    emitTtsEvent(
                        "ready",
                        JSObject().apply {
                            put("ttsReady", true)
                            put("supportedLocales", collectAvailableLocales())
                        },
                    )
                    val queuedInvoke = pendingSpeakInvoke
                    val queuedArgs = pendingSpeakArgs
                    pendingSpeakInvoke = null
                    pendingSpeakArgs = null
                    if (queuedInvoke != null && queuedArgs != null) {
                        dispatchSpeak(queuedInvoke, queuedArgs)
                    }
                } else {
                    ttsInitError = true
                    emitTtsEvent(
                        "ready",
                        JSObject().apply {
                            put("ttsReady", false)
                            put("supportedLocales", JSArray())
                        },
                    )
                    val queuedInvoke = pendingSpeakInvoke
                    pendingSpeakInvoke = null
                    pendingSpeakArgs = null
                    queuedInvoke?.reject("Text-to-speech engine is unavailable on this device.")
                }
            }
        }
    }

    private fun dispatchSpeak(invoke: Invoke, args: SpeakReplyArgs) {
        val engine = tts
        if (engine == null || !ttsInitialized || ttsInitError) {
            invoke.reject("Text-to-speech engine is unavailable.")
            return
        }

        val requestedTag = args.locale?.trim()?.takeIf { it.isNotEmpty() } ?: "en-IN"
        val requestedLocale = Locale.forLanguageTag(requestedTag)
        var warning: String? = null
        var activeLocale = requestedTag

        val availability = engine.isLanguageAvailable(requestedLocale)
        if (availability < TextToSpeech.LANG_AVAILABLE) {
            val fallbackLocale = Locale.ENGLISH
            if (engine.isLanguageAvailable(fallbackLocale) >= TextToSpeech.LANG_AVAILABLE) {
                engine.language = fallbackLocale
                activeLocale = "en"
                warning = "Language $requestedTag is not installed; playing in English."
            } else {
                invoke.reject("Requested speech language ($requestedTag) is not supported on this device.")
                return
            }
        } else {
            engine.language = requestedLocale
        }

        val utteranceId = args.utteranceId ?: "kama_${System.currentTimeMillis()}"
        activeUtteranceId = utteranceId
        val cleanText = sanitizeForSpeech(args.text)
        val result = engine.speak(cleanText, TextToSpeech.QUEUE_FLUSH, null, utteranceId)
        if (result == TextToSpeech.ERROR) {
            activeUtteranceId = null
            invoke.reject("Unable to start spoken playback.")
            return
        }

        val res = JSObject().apply {
            put("started", true)
            put("utteranceId", utteranceId)
            put("activeLocale", activeLocale)
            put("warning", warning)
        }
        invoke.resolve(res)
    }

    private fun buildRecognitionListener(sessionId: Long): RecognitionListener {
        return object : RecognitionListener {
            override fun onReadyForSpeech(params: Bundle?) {
                if (sessionId != recognitionSessionId) return
                emitVoiceEvent(
                    "listening",
                    JSObject().apply {
                        put("sessionId", sessionId)
                        put("processingMode", currentRecognitionMode)
                    },
                )
            }

            override fun onBeginningOfSpeech() {}

            override fun onRmsChanged(rmsdB: Float) {
                if (sessionId != recognitionSessionId) return
                val now = System.currentTimeMillis()
                if (now - lastRmsEmitMs < RMS_THROTTLE_MS) return
                lastRmsEmitMs = now
                // Normalize Android RMS dB (typically -2..12 dB) into 0.0..1.0 and smooth via EMA
                val normalized = ((rmsdB + 2f) / 12f).coerceIn(0f, 1f)
                smoothedRmsLevel = (smoothedRmsLevel * 0.65f) + (normalized * 0.35f)
                emitVoiceEvent(
                    "rms",
                    JSObject().apply {
                        put("sessionId", sessionId)
                        put("level", smoothedRmsLevel.toDouble())
                    },
                )
            }

            override fun onBufferReceived(buffer: ByteArray?) {}

            override fun onEndOfSpeech() {
                if (sessionId != recognitionSessionId) return
                emitVoiceEvent("processing", JSObject().apply { put("sessionId", sessionId) })
            }

            override fun onError(error: Int) {
                if (sessionId != recognitionSessionId) return
                val message = mapSpeechError(error)
                emitVoiceEvent(
                    "error",
                    JSObject().apply {
                        put("sessionId", sessionId)
                        put("code", error)
                        put("message", message)
                    },
                )
            }

            override fun onResults(results: Bundle?) {
                if (sessionId != recognitionSessionId) return
                val matches = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                val transcript = matches?.firstOrNull()?.trim().orEmpty()
                if (transcript.isEmpty()) {
                    emitVoiceEvent(
                        "error",
                        JSObject().apply {
                            put("sessionId", sessionId)
                            put("code", SpeechRecognizer.ERROR_NO_MATCH)
                            put("message", "No speech recognized. Please try again or type your question.")
                        },
                    )
                } else {
                    emitVoiceEvent(
                        "result",
                        JSObject().apply {
                            put("sessionId", sessionId)
                            put("transcript", transcript)
                            put("processingMode", currentRecognitionMode)
                        },
                    )
                }
            }

            override fun onPartialResults(partialResults: Bundle?) {
                if (sessionId != recognitionSessionId) return
                val matches = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                val transcript = matches?.firstOrNull()?.trim().orEmpty()
                if (transcript.isNotEmpty()) {
                    emitVoiceEvent(
                        "partial",
                        JSObject().apply {
                            put("sessionId", sessionId)
                            put("transcript", transcript)
                        },
                    )
                }
            }

            override fun onEvent(eventType: Int, params: Bundle?) {}
        }
    }

    private fun emitVoiceEvent(type: String, payload: JSObject) {
        payload.put("type", type)
        trigger(EVENT_VOICE, payload)
    }

    private fun emitTtsEvent(type: String, payload: JSObject) {
        payload.put("type", type)
        trigger(EVENT_TTS, payload)
    }

    private fun isMicGranted(pluginState: PermissionState?): Boolean {
        return ContextCompat.checkSelfPermission(
            activity,
            Manifest.permission.RECORD_AUDIO,
        ) == PackageManager.PERMISSION_GRANTED || pluginState == PermissionState.GRANTED
    }

    private fun resolveMicStatus(
        pluginState: PermissionState?,
        afterPrompt: Boolean = false,
    ): String {
        if (isMicGranted(pluginState)) return "granted"
        return when (pluginState) {
            PermissionState.GRANTED -> "granted"
            PermissionState.DENIED -> {
                if (afterPrompt && !ActivityCompat.shouldShowRequestPermissionRationale(
                        activity,
                        Manifest.permission.RECORD_AUDIO,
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

    companion object {
        private const val ALIAS_RECORD_AUDIO = "recordAudio"
        private const val EVENT_VOICE = "voiceEvent"
        private const val EVENT_TTS = "ttsEvent"
        private const val RMS_THROTTLE_MS = 65L

        private val CANDIDATE_LOCALES = listOf("en-IN", "en-US", "hi-IN", "ta-IN", "te-IN", "kn-IN", "mr-IN", "bn-IN")

        private fun sanitizeForSpeech(raw: String): String {
            return raw
                .replace(Regex("""[*_`#]+"""), " ")
                .replace(Regex("""\s+"""), " ")
                .trim()
        }

        private fun mapSpeechError(error: Int): String {
            return when (error) {
                SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS ->
                    "Microphone permission denied. Allow microphone access or type your question."
                SpeechRecognizer.ERROR_NO_MATCH ->
                    "Could not hear clearly. Tap the mic to retry or type your question."
                SpeechRecognizer.ERROR_SPEECH_TIMEOUT ->
                    "No speech detected. Tap the mic when ready or type your question."
                SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT ->
                    "Speech service network unavailable. Please type your question."
                SpeechRecognizer.ERROR_AUDIO ->
                    "Audio recording error. Check microphone availability."
                SpeechRecognizer.ERROR_RECOGNIZER_BUSY ->
                    "Speech recognizer is busy. Wait a moment and retry."
                else -> "Voice input unavailable right now. Please type your question."
            }
        }
    }
}
