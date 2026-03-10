use std::fs;
use std::path::Path;
use tauri::Manager;
use tauri_plugin_deep_link::DeepLinkExt;

#[derive(serde::Serialize)]
struct DirEntry {
    name: String,
    #[serde(rename = "isDirectory")]
    is_directory: bool,
}

#[tauri::command]
fn fs_exists(path: String) -> bool {
    Path::new(&path).exists()
}

#[tauri::command]
fn fs_read_text_file(path: String) -> Result<String, String> {
    fs::read_to_string(&path).map_err(|e| format!("{}: {}", e, path))
}

#[tauri::command]
fn fs_write_text_file(path: String, contents: String) -> Result<(), String> {
    fs::write(&path, &contents).map_err(|e| format!("{}: {}", e, path))
}

#[tauri::command]
fn fs_read_dir(path: String) -> Result<Vec<DirEntry>, String> {
    let entries = fs::read_dir(&path).map_err(|e| format!("{}: {}", e, path))?;
    let mut result = Vec::new();
    for entry in entries {
        let entry = entry.map_err(|e| e.to_string())?;
        let name = entry.file_name().to_string_lossy().into_owned();
        let is_directory = entry
            .file_type()
            .map(|ft| ft.is_dir())
            .unwrap_or(false);
        result.push(DirEntry { name, is_directory });
    }
    Ok(result)
}

#[tauri::command]
fn fs_mkdir(path: String, recursive: bool) -> Result<(), String> {
    if recursive {
        fs::create_dir_all(&path).map_err(|e| format!("{}: {}", e, path))
    } else {
        fs::create_dir(&path).map_err(|e| format!("{}: {}", e, path))
    }
}

#[tauri::command]
fn fs_remove(path: String, recursive: bool) -> Result<(), String> {
    let p = Path::new(&path);
    if !p.exists() {
        return Ok(());
    }
    if recursive && p.is_dir() {
        fs::remove_dir_all(&path).map_err(|e| format!("{}: {}", e, path))
    } else if p.is_dir() {
        fs::remove_dir(&path).map_err(|e| format!("{}: {}", e, path))
    } else {
        fs::remove_file(&path).map_err(|e| format!("{}: {}", e, path))
    }
}

#[tauri::command]
fn fs_rename(from: String, to: String) -> Result<(), String> {
    fs::rename(&from, &to).map_err(|e| format!("{}: {} -> {}", e, from, to))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_os::init())
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            fs_exists,
            fs_read_text_file,
            fs_write_text_file,
            fs_read_dir,
            fs_mkdir,
            fs_remove,
            fs_rename,
        ])
        .setup(|app| {
            #[cfg(desktop)]
            {
                let window = app.get_webview_window("main").unwrap();
                window.set_title("Hermes").unwrap();
                #[cfg(debug_assertions)]
                window.open_devtools();
            }

            // Deep link registration: macOS uses Info.plist (from tauri.conf.json), so register()
            // is only needed on Windows/Linux. On macOS it returns UnsupportedPlatform.
            #[cfg(all(desktop, not(target_os = "macos")))]
            app.deep_link().register("hermes")?;

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Hermes");
}
