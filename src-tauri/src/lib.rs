use std::sync::Arc;

use config::{get_app_config, get_config_path, set_app_config, AppConfig};
use palia::{PaliaState, StorageSnapshot};

mod config;
mod export;
pub mod palia;
pub mod relaunch;
mod storage_cache;

/// Reads the player storage from the running Palia client.
///
/// The memory scan is blocking, so it runs on the blocking thread pool. A complete read is also
/// saved as the latest known storage (see [`load_saved_storage`]).
#[tauri::command(async)]
async fn read_palia_storage(
    state: tauri::State<'_, Arc<PaliaState>>,
    app_handle: tauri::AppHandle,
) -> Result<StorageSnapshot, String> {
    let state = Arc::clone(&state);
    tokio::task::spawn_blocking(move || {
        let snapshot = palia::read_storage_onto(&state, || storage_cache::load(&app_handle));
        if snapshot.is_complete() {
            // A failed save only means the copy is not updated; the read itself succeeded.
            let _ = storage_cache::save(&app_handle, &snapshot);
        }
        snapshot
    })
    .await
    .map_err(|e| e.to_string())
}

/// Loads the latest storage saved by [`read_palia_storage`], so the inventory can be shown while
/// the Palia client is not running.
///
/// # Returns
/// The saved snapshot (with `cached` set), or `None` if no storage has been saved yet.
#[tauri::command(async)]
async fn load_saved_storage(
    app_handle: tauri::AppHandle,
) -> Result<Option<StorageSnapshot>, String> {
    tokio::task::spawn_blocking(move || storage_cache::load(&app_handle))
        .await
        .map_err(|e| e.to_string())
}

/// Saves the exported items as a JSON array to the file the user chose.
///
/// # Arguments
///
/// `path` - the file to write.
/// `items` - the items to export.
#[tauri::command(async)]
async fn export_storage(path: String, items: Vec<export::ExportItem>) -> Result<(), String> {
    tokio::task::spawn_blocking(move || export::write(&path, &items))
        .await
        .map_err(|e| e.to_string())?
}

/// Starts a watcher that relaunches the application once the update is installed.
/// The frontend calls this right before installing the update, which exits the application on Windows.
#[tauri::command]
fn schedule_relaunch_after_update() -> Result<(), String> {
    relaunch::schedule_after_update()
}

#[tokio::main]
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub async fn run() {
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        tauri::Builder::default()
            .manage(Arc::new(PaliaState::default()))
            .plugin(tauri_plugin_os::init())
            .plugin(tauri_plugin_dialog::init())
            .plugin(tauri_plugin_process::init())
            .plugin(tauri_plugin_shell::init())
            .plugin(tauri_plugin_updater::Builder::default().build())
            .invoke_handler(tauri::generate_handler![
                read_palia_storage,
                load_saved_storage,
                export_storage,
                schedule_relaunch_after_update,
                load_settings,
                save_settings,
            ])
            .run(tauri::generate_context!())
            .expect("error while running tauri application");
    }

    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        tauri::Builder::default()
            .manage(Arc::new(PaliaState::default()))
            .plugin(tauri_plugin_process::init())
            .plugin(tauri_plugin_shell::init())
            .plugin(tauri_plugin_updater::Builder::default().build())
            .plugin(tauri_plugin_os::init())
            .plugin(tauri_plugin_dialog::init())
            // The frontend restores the window state only when the "save window state" setting is enabled,
            // so the plugin must not restore it automatically when the window is created.
            .plugin(
                tauri_plugin_window_state::Builder::default()
                    .skip_initial_state("main")
                    .build(),
            )
            .invoke_handler(tauri::generate_handler![
                read_palia_storage,
                load_saved_storage,
                export_storage,
                schedule_relaunch_after_update,
                load_settings,
                save_settings,
            ])
            .run(tauri::generate_context!())
            .expect("error while running tauri application");
    }
}

/// Loads the application settings requested by the frontend.
///
/// # Returns
/// Application settings.
#[tauri::command(async)]
async fn load_settings(app_handle: tauri::AppHandle) -> AppConfig {
    let cfg_path = get_config_path(&app_handle).await;
    get_app_config(&cfg_path).await
}

/// Saves the settings passed from the frontend.
///
/// # Arguments
///
/// `config` - the application configuration.
///
/// # Returns
/// `true` if the settings were saved successfully; `false` otherwise.
#[tauri::command(async)]
async fn save_settings(config: AppConfig, app_handle: tauri::AppHandle) -> bool {
    let cfg_path = get_config_path(&app_handle).await;
    set_app_config(&cfg_path, config).await
}
