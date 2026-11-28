use std::sync::Arc;

use config::{get_app_config, get_config_path, set_app_config, AppConfig};
use palia::{PaliaState, StorageSnapshot};

mod config;
pub mod palia;

/// Reads the player storage from the running Palia client.
///
/// The memory scan is blocking, so it runs on the blocking thread pool.
#[tauri::command(async)]
async fn read_palia_storage(
    state: tauri::State<'_, Arc<PaliaState>>,
) -> Result<StorageSnapshot, String> {
    let state = Arc::clone(&state);
    tokio::task::spawn_blocking(move || palia::read_storage(&state))
        .await
        .map_err(|e| e.to_string())
}

#[tokio::main]
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub async fn run() {
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        tauri::Builder::default()
            .manage(Arc::new(PaliaState::default()))
            .plugin(tauri_plugin_os::init())
            .plugin(tauri_plugin_process::init())
            .plugin(tauri_plugin_shell::init())
            .plugin(tauri_plugin_updater::Builder::default().build())
            .invoke_handler(tauri::generate_handler![
                read_palia_storage,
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
            // The frontend restores the window state only when the "save window state" setting is enabled,
            // so the plugin must not restore it automatically when the window is created.
            .plugin(
                tauri_plugin_window_state::Builder::default()
                    .skip_initial_state("main")
                    .build(),
            )
            .invoke_handler(tauri::generate_handler![
                read_palia_storage,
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
