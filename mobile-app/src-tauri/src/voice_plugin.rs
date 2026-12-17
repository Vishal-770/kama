use serde::{Deserialize, Serialize};
use tauri::{
    plugin::{Builder, TauriPlugin},
    AppHandle, Runtime,
};

#[cfg(target_os = "android")]
use tauri::{plugin::PluginHandle, Emitter, Manager};

#[cfg(target_os = "android")]
pub const VOICE_STT_EVENT: &str = "voice://stt-event";
#[cfg(target_os = "android")]
pub const VOICE_TTS_EVENT: &str = "voice://tts-event";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MicPermissionStatus {
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceCapabilities {
    pub mic_permission: String,
    pub stt_available: bool,
    pub on_device_stt_supported: bool,
    pub processing_mode: String,
    pub tts_ready: bool,
    pub supported_locales: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StartListeningResponse {
    pub started: bool,
    pub processing_mode: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpeakReplyResponse {
    pub started: bool,
    pub utterance_id: Option<String>,
    pub active_locale: Option<String>,
    pub warning: Option<String>,
}

#[cfg(target_os = "android")]
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct StartListeningArgs {
    locale: Option<String>,
}

#[cfg(target_os = "android")]
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SpeakReplyArgs {
    text: String,
    locale: Option<String>,
    utterance_id: Option<String>,
}

#[cfg(target_os = "android")]
struct AndroidVoiceState<R: Runtime>(PluginHandle<R>);

#[cfg(target_os = "android")]
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RegisterListenerRequest {
    event: String,
    handler: tauri::ipc::Channel<serde_json::Value>,
}

#[cfg(target_os = "android")]
async fn register_voice_bridge<R: Runtime>(
    app: &AppHandle<R>,
    handle: &PluginHandle<R>,
    plugin_event: &str,
    frontend_event: &'static str,
) -> Result<(), String> {
    let app_handle = app.clone();
    let channel = tauri::ipc::Channel::new(move |body| {
        if let tauri::ipc::InvokeResponseBody::Json(json) = body {
            if let Ok(payload) = serde_json::from_str::<serde_json::Value>(&json) {
                let _ = app_handle.emit(frontend_event, payload);
            }
        }
        Ok(())
    });

    handle
        .run_mobile_plugin_async::<serde_json::Value>(
            "registerListener",
            RegisterListenerRequest {
                event: plugin_event.to_string(),
                handler: channel,
            },
        )
        .await
        .map(|_| ())
        .map_err(|e| e.to_string())
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("aay-voice")
        .setup(|app, api| {
            #[cfg(target_os = "android")]
            {
                let handle =
                    api.register_android_plugin("com.khacks.mobileapp.voice", "VoicePlugin")?;
                app.manage(AndroidVoiceState(handle.clone()));

                let app_handle = app.clone();
                let voice_handle = handle;
                tauri::async_runtime::spawn(async move {
                    let _ = register_voice_bridge(
                        &app_handle,
                        &voice_handle,
                        "voiceEvent",
                        VOICE_STT_EVENT,
                    )
                    .await;
                    let _ = register_voice_bridge(
                        &app_handle,
                        &voice_handle,
                        "ttsEvent",
                        VOICE_TTS_EVENT,
                    )
                    .await;
                });
            }
            #[cfg(not(target_os = "android"))]
            let _ = (app, api);
            Ok(())
        })
        .build()
}

#[tauri::command]
pub async fn check_mic_permission<R: Runtime>(
    app: AppHandle<R>,
) -> Result<MicPermissionStatus, String> {
    #[cfg(target_os = "android")]
    {
        let state = app.state::<AndroidVoiceState<R>>();
        state
            .0
            .run_mobile_plugin_async("checkMicPermission", ())
            .await
            .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        Ok(MicPermissionStatus {
            status: "unsupported".to_string(),
        })
    }
}

#[tauri::command]
pub async fn request_mic_permission<R: Runtime>(
    app: AppHandle<R>,
) -> Result<MicPermissionStatus, String> {
    #[cfg(target_os = "android")]
    {
        let state = app.state::<AndroidVoiceState<R>>();
        state
            .0
            .run_mobile_plugin_async("requestMicPermission", ())
            .await
            .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        Ok(MicPermissionStatus {
            status: "unsupported".to_string(),
        })
    }
}

#[tauri::command]
pub async fn get_voice_capabilities<R: Runtime>(
    app: AppHandle<R>,
) -> Result<VoiceCapabilities, String> {
    #[cfg(target_os = "android")]
    {
        let state = app.state::<AndroidVoiceState<R>>();
        state
            .0
            .run_mobile_plugin_async("getVoiceCapabilities", ())
            .await
            .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        Ok(VoiceCapabilities {
            mic_permission: "unsupported".to_string(),
            stt_available: false,
            on_device_stt_supported: false,
            processing_mode: "unavailable".to_string(),
            tts_ready: false,
            supported_locales: Vec::new(),
        })
    }
}

#[tauri::command]
pub async fn start_voice_listening<R: Runtime>(
    app: AppHandle<R>,
    locale: Option<String>,
) -> Result<StartListeningResponse, String> {
    #[cfg(target_os = "android")]
    {
        let state = app.state::<AndroidVoiceState<R>>();
        state
            .0
            .run_mobile_plugin_async("startListening", StartListeningArgs { locale })
            .await
            .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = (app, locale);
        Err("Voice input is only available on Android devices. Please type your question.".to_string())
    }
}

#[tauri::command]
pub async fn stop_voice_listening<R: Runtime>(app: AppHandle<R>) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        let state = app.state::<AndroidVoiceState<R>>();
        let _: serde_json::Value = state
            .0
            .run_mobile_plugin_async("stopListening", ())
            .await
            .map_err(|e| e.to_string())?;
        Ok(())
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        Ok(())
    }
}

#[tauri::command]
pub async fn cancel_voice_listening<R: Runtime>(app: AppHandle<R>) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        let state = app.state::<AndroidVoiceState<R>>();
        let _: serde_json::Value = state
            .0
            .run_mobile_plugin_async("cancelListening", ())
            .await
            .map_err(|e| e.to_string())?;
        Ok(())
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        Ok(())
    }
}

#[tauri::command]
pub async fn speak_reply<R: Runtime>(
    app: AppHandle<R>,
    text: String,
    locale: Option<String>,
    utterance_id: Option<String>,
) -> Result<SpeakReplyResponse, String> {
    #[cfg(target_os = "android")]
    {
        let state = app.state::<AndroidVoiceState<R>>();
        state
            .0
            .run_mobile_plugin_async(
                "speakReply",
                SpeakReplyArgs {
                    text,
                    locale,
                    utterance_id,
                },
            )
            .await
            .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = (app, text, locale, utterance_id);
        Err("Text-to-speech playback is only available on Android devices.".to_string())
    }
}

#[tauri::command]
pub async fn stop_speaking<R: Runtime>(app: AppHandle<R>) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        let state = app.state::<AndroidVoiceState<R>>();
        let _: serde_json::Value = state
            .0
            .run_mobile_plugin_async("stopSpeaking", ())
            .await
            .map_err(|e| e.to_string())?;
        Ok(())
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        Ok(())
    }
}

#[tauri::command]
pub async fn release_voice<R: Runtime>(app: AppHandle<R>) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        let state = app.state::<AndroidVoiceState<R>>();
        let _: serde_json::Value = state
            .0
            .run_mobile_plugin_async("releaseVoice", ())
            .await
            .map_err(|e| e.to_string())?;
        Ok(())
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        Ok(())
    }
}
