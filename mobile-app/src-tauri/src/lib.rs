mod export_plugin;
mod gpay_plugin;
mod session_plugin;
mod sms_plugin;
mod voice_plugin;

// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Rust!", name)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_http::init())
        .plugin(sms_plugin::init())
        .plugin(session_plugin::init())
        .plugin(export_plugin::init())
        .plugin(gpay_plugin::init())
        .plugin(voice_plugin::init())
        .invoke_handler(tauri::generate_handler![
            greet,
            export_plugin::export_banking_file,
            session_plugin::read_refresh_token,
            session_plugin::write_refresh_token,
            sms_plugin::check_sms_permission,
            sms_plugin::request_sms_permission,
            sms_plugin::scan_financial_sms,
            gpay_plugin::get_gpay_access_status,
            gpay_plugin::open_gpay_notification_access_settings,
            gpay_plugin::set_gpay_active_account,
            gpay_plugin::list_gpay_transactions,
            gpay_plugin::list_legacy_gpay_transactions,
            gpay_plugin::claim_legacy_gpay_transactions,
            gpay_plugin::discard_legacy_gpay_transactions,
            gpay_plugin::clear_gpay_transactions,
            voice_plugin::check_mic_permission,
            voice_plugin::request_mic_permission,
            voice_plugin::get_voice_capabilities,
            voice_plugin::start_voice_listening,
            voice_plugin::stop_voice_listening,
            voice_plugin::cancel_voice_listening,
            voice_plugin::speak_reply,
            voice_plugin::stop_speaking,
            voice_plugin::release_voice
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
