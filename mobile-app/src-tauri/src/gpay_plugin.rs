use serde::{Deserialize, Serialize};
use tauri::{
    plugin::{Builder, TauriPlugin},
    AppHandle, Runtime,
};

#[cfg(target_os = "android")]
use tauri::{plugin::PluginHandle, Emitter, Manager};

#[cfg(target_os = "android")]
pub const GPAY_ACTIVITY_UPDATED_EVENT: &str = "gpay://activity-updated";
#[cfg(target_os = "android")]
pub const GPAY_ACCESS_STATUS_EVENT: &str = "gpay://access-status-changed";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GpayAccessStatusResponse {
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenSettingsResponse {
    pub opened: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GpayTransaction {
    pub id: String,
    pub source: String,
    pub direction: String,
    pub amount_minor: i64,
    pub currency: String,
    pub notification_timestamp_ms: i64,
    pub reference: Option<String>,
    pub owner: Option<String>,
    pub supersedes_id: Option<String>,
}

#[cfg(target_os = "android")]
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OwnerFilterArgs {
    pub owner: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClaimLegacyResponse {
    pub claimed_count: i64,
    pub transactions: Vec<GpayTransaction>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscardLegacyResponse {
    pub discarded_count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ListGpayTransactionsResponse {
    pub transactions: Vec<GpayTransaction>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClearGpayTransactionsResponse {
    pub cleared: bool,
    pub transactions: Vec<GpayTransaction>,
}

#[cfg(target_os = "android")]
struct AndroidGpayState<R: Runtime>(PluginHandle<R>);

#[cfg(target_os = "android")]
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RegisterListenerRequest {
    event: String,
    handler: tauri::ipc::Channel<serde_json::Value>,
}

#[cfg(target_os = "android")]
async fn register_android_event_bridge<R: Runtime>(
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
    Builder::new("gpay-listener")
        .setup(|app, api| {
            #[cfg(target_os = "android")]
            {
                let handle =
                    api.register_android_plugin("com.khacks.mobileapp.gpay", "GpayPlugin")?;
                app.manage(AndroidGpayState(handle.clone()));

                let app_handle = app.clone();
                let listener_handle = handle;
                tauri::async_runtime::spawn(async move {
                    let _ = register_android_event_bridge(
                        &app_handle,
                        &listener_handle,
                        "gpayActivityUpdated",
                        GPAY_ACTIVITY_UPDATED_EVENT,
                    )
                    .await;
                    let _ = register_android_event_bridge(
                        &app_handle,
                        &listener_handle,
                        "gpayAccessStatusChanged",
                        GPAY_ACCESS_STATUS_EVENT,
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
pub async fn get_gpay_access_status<R: Runtime>(
    app: AppHandle<R>,
) -> Result<GpayAccessStatusResponse, String> {
    #[cfg(target_os = "android")]
    {
        let state = app.state::<AndroidGpayState<R>>();
        state
            .0
            .run_mobile_plugin_async("getAccessStatus", ())
            .await
            .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        Ok(GpayAccessStatusResponse {
            status: "unsupported".to_string(),
        })
    }
}

#[tauri::command]
pub async fn open_gpay_notification_access_settings<R: Runtime>(
    app: AppHandle<R>,
) -> Result<OpenSettingsResponse, String> {
    #[cfg(target_os = "android")]
    {
        let state = app.state::<AndroidGpayState<R>>();
        state
            .0
            .run_mobile_plugin_async("openNotificationAccessSettings", ())
            .await
            .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        Err("Google Pay notification access is only supported on Android devices.".to_string())
    }
}

#[tauri::command]
pub async fn set_gpay_active_account<R: Runtime>(
    app: AppHandle<R>,
    owner: Option<String>,
) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        let state = app.state::<AndroidGpayState<R>>();
        let _: serde_json::Value = state
            .0
            .run_mobile_plugin_async("setActiveAccount", OwnerFilterArgs { owner })
            .await
            .map_err(|e| e.to_string())?;
        Ok(())
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = (app, owner);
        Ok(())
    }
}

#[tauri::command]
pub async fn list_gpay_transactions<R: Runtime>(
    app: AppHandle<R>,
    owner: Option<String>,
) -> Result<ListGpayTransactionsResponse, String> {
    #[cfg(target_os = "android")]
    {
        let state = app.state::<AndroidGpayState<R>>();
        state
            .0
            .run_mobile_plugin_async("listTransactions", OwnerFilterArgs { owner })
            .await
            .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = (app, owner);
        Ok(ListGpayTransactionsResponse {
            transactions: Vec::new(),
        })
    }
}

#[tauri::command]
pub async fn list_legacy_gpay_transactions<R: Runtime>(
    app: AppHandle<R>,
) -> Result<ListGpayTransactionsResponse, String> {
    #[cfg(target_os = "android")]
    {
        let state = app.state::<AndroidGpayState<R>>();
        state
            .0
            .run_mobile_plugin_async("listLegacyTransactions", ())
            .await
            .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        Ok(ListGpayTransactionsResponse {
            transactions: Vec::new(),
        })
    }
}

#[tauri::command]
pub async fn claim_legacy_gpay_transactions<R: Runtime>(
    app: AppHandle<R>,
    owner: String,
) -> Result<ClaimLegacyResponse, String> {
    #[cfg(target_os = "android")]
    {
        let state = app.state::<AndroidGpayState<R>>();
        state
            .0
            .run_mobile_plugin_async("claimLegacyTransactions", OwnerFilterArgs { owner: Some(owner) })
            .await
            .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = (app, owner);
        Ok(ClaimLegacyResponse {
            claimed_count: 0,
            transactions: Vec::new(),
        })
    }
}

#[tauri::command]
pub async fn discard_legacy_gpay_transactions<R: Runtime>(
    app: AppHandle<R>,
) -> Result<DiscardLegacyResponse, String> {
    #[cfg(target_os = "android")]
    {
        let state = app.state::<AndroidGpayState<R>>();
        state
            .0
            .run_mobile_plugin_async("discardLegacyTransactions", ())
            .await
            .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        Ok(DiscardLegacyResponse { discarded_count: 0 })
    }
}

#[tauri::command]
pub async fn clear_gpay_transactions<R: Runtime>(
    app: AppHandle<R>,
    owner: Option<String>,
) -> Result<ClearGpayTransactionsResponse, String> {
    #[cfg(target_os = "android")]
    {
        let state = app.state::<AndroidGpayState<R>>();
        state
            .0
            .run_mobile_plugin_async("clearTransactions", OwnerFilterArgs { owner })
            .await
            .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = (app, owner);
        Ok(ClearGpayTransactionsResponse {
            cleared: true,
            transactions: Vec::new(),
        })
    }
}
