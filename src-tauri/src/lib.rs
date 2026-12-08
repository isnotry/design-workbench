mod commands;
mod config;
mod openai;

use std::path::PathBuf;
use tauri::Manager;

fn dir_or_temp(app: &tauri::AppHandle, kind: &str) -> PathBuf {
    let fallback = std::env::temp_dir().join("design-workbench").join(kind);
    let resolved = match kind {
        "config" => app.path().app_config_dir(),
        _ => app.path().app_data_dir(),
    };
    match resolved {
        Ok(p) => p,
        Err(_) => fallback,
    }
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let handle = app.handle();
            let config_dir = dir_or_temp(handle, "config");
            let images_dir = dir_or_temp(handle, "images");
            let _ = std::fs::create_dir_all(&images_dir);
            app.manage(commands::AppState::new(config_dir, images_dir));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_config,
            commands::save_config,
            commands::clear_api_key,
            commands::optimize_prompt,
            commands::inpaint,
            commands::save_image_copy
        ])
        .run(tauri::generate_context!())
        .expect("设计工作台启动失败");
}
