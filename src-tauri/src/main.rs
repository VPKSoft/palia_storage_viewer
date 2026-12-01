// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // A copy of the executable started to relaunch the app after an update does only that.
    if tauri_app_lib::relaunch::run_watcher_if_requested() {
        return;
    }
    tauri_app_lib::run()
}
