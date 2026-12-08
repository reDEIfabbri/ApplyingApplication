// The native side only provides the window plus the "Save as" dialog and file
// writing. All document processing happens in the frontend (see SPEC.md §2).
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .run(tauri::generate_context!())
        .expect("error while running the application");
}
