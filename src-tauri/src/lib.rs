mod shots;
mod state_store;
mod xlsx;

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            xlsx::import_xlsx,
            state_store::load_state,
            state_store::save_state,
            state_store::log_client_status,
            shots::save_clipboard_screenshot,
            shots::list_step_shots,
            shots::read_shot_data_url,
            shots::load_case_thumbs,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
