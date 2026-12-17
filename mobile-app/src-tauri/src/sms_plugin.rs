use serde::{Deserialize, Serialize};
use tauri::{
    plugin::{Builder, TauriPlugin},
    AppHandle, Runtime,
};

#[cfg(target_os = "android")]
use tauri::{plugin::PluginHandle, Manager};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PermissionStatusResponse {
    pub status: String,
}

#[cfg(target_os = "android")]
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanSmsRequest {
    pub start_date: i64,
    pub end_date: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FinancialTransaction {
    pub id: String,
    pub institution_id: String,
    pub institution: String,
    pub sender_id: String,
    pub normalized_header: String,
    pub classification: String,
    pub direction: String,
    pub amount_minor: i64,
    pub currency: String,
    pub payment_method: Option<String>,
    pub account_last_four: Option<String>,
    pub reference: Option<String>,
    pub available_balance_minor: Option<i64>,
    pub transaction_date: Option<String>,
    pub sms_received_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SmsDebugEntry {
    pub id: String,
    pub sender_id: String,
    pub normalized_header: String,
    pub institution: String,
    pub received_at: String,
    pub status: String,
    pub reason: String,
    pub masked_body: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanSmsResponse {
    pub registry_version: String,
    pub total_inbox_checked: u32,
    pub total_matching_messages: u32,
    pub unmatched_commercial_headers: Vec<String>,
    pub parsed_count: u32,
    pub unparsed_count: u32,
    pub discarded_count: u32,
    pub refund_count: u32,
    pub reversal_count: u32,
    pub total_credit_minor: i64,
    pub total_debit_minor: i64,
    pub transactions: Vec<FinancialTransaction>,
    pub debug_messages: Vec<SmsDebugEntry>,
}

#[cfg(target_os = "android")]
struct AndroidSmsState<R: Runtime>(PluginHandle<R>);

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("sms-reader")
        .setup(|app, api| {
            #[cfg(target_os = "android")]
            {
                let handle =
                    api.register_android_plugin("com.khacks.mobileapp", "FinancialSmsPlugin")?;
                app.manage(AndroidSmsState(handle));
            }
            #[cfg(not(target_os = "android"))]
            let _ = (app, api);
            Ok(())
        })
        .build()
}

#[tauri::command]
pub async fn check_sms_permission<R: Runtime>(
    app: AppHandle<R>,
) -> Result<PermissionStatusResponse, String> {
    #[cfg(target_os = "android")]
    {
        let state = app.state::<AndroidSmsState<R>>();
        state
            .0
            .run_mobile_plugin("checkSmsPermission", ())
            .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        Ok(PermissionStatusResponse {
            status: "unsupported".to_string(),
        })
    }
}

#[tauri::command]
pub async fn request_sms_permission<R: Runtime>(
    app: AppHandle<R>,
) -> Result<PermissionStatusResponse, String> {
    #[cfg(target_os = "android")]
    {
        let state = app.state::<AndroidSmsState<R>>();
        state
            .0
            .run_mobile_plugin("requestSmsPermission", ())
            .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        Ok(PermissionStatusResponse {
            status: "unsupported".to_string(),
        })
    }
}

#[tauri::command]
pub async fn scan_financial_sms<R: Runtime>(
    app: AppHandle<R>,
    start_date: i64,
    end_date: i64,
) -> Result<ScanSmsResponse, String> {
    #[cfg(target_os = "android")]
    {
        let state = app.state::<AndroidSmsState<R>>();
        state
            .0
            .run_mobile_plugin("scanFinancialSms", ScanSmsRequest { start_date, end_date })
            .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = (app, start_date, end_date);
        Err("SMS reading is only supported on Android devices.".to_string())
    }
}
