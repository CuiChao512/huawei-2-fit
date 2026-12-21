mod commands;
pub mod fit;
mod geo;
pub mod huawei;
pub mod model;
mod state;

use commands::{convert_activities, get_activity_detail, import_sources, reveal_path};
use state::AppState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(AppState::default())
        .invoke_handler(tauri::generate_handler![
            import_sources,
            get_activity_detail,
            convert_activities,
            reveal_path
        ])
        .run(tauri::generate_context!())
        .expect("error while running Huawei2Fit");
}
