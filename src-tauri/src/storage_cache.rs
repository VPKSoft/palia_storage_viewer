//! Keeps a copy of the latest successfully read storage in the app data directory, so the
//! inventory can still be viewed after the Palia client has been shut down.

use std::path::PathBuf;

use tauri::Manager;

use crate::palia::StorageSnapshot;

/// The file name of the saved storage snapshot.
const FILE_NAME: &str = "last_storage.json";

/// Gets the path of the saved storage snapshot, creating the app data directory if needed.
fn cache_path(app_handle: &tauri::AppHandle) -> Option<PathBuf> {
    let dir = app_handle.path().app_data_dir().ok()?;
    if !dir.exists() {
        std::fs::create_dir_all(&dir).ok()?;
    }
    Some(dir.join(FILE_NAME))
}

/// Saves the snapshot as the latest known storage.
///
/// The file is written to a temporary file first and then renamed, so a crash during the write
/// never leaves a truncated copy behind.
///
/// # Returns
/// `true` if the snapshot was saved; `false` otherwise.
pub fn save(app_handle: &tauri::AppHandle, snapshot: &StorageSnapshot) -> bool {
    let Some(path) = cache_path(app_handle) else {
        return false;
    };
    let Ok(json) = serde_json::to_string(snapshot) else {
        return false;
    };
    let temp = path.with_extension("json.tmp");
    std::fs::write(&temp, json).is_ok() && std::fs::rename(&temp, &path).is_ok()
}

/// Loads the latest saved storage snapshot.
///
/// # Returns
/// The saved snapshot marked as `cached`, or `None` if there is none or it cannot be read.
pub fn load(app_handle: &tauri::AppHandle) -> Option<StorageSnapshot> {
    let data = std::fs::read(cache_path(app_handle)?).ok()?;
    let mut snapshot: StorageSnapshot = serde_json::from_slice(&data).ok()?;
    snapshot.cached = true;
    Some(snapshot)
}
