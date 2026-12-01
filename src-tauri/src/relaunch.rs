//! Restarts the application after the updater has installed a new version.
//!
//! On Windows the updater plugin starts the installer and exits the application right away, so the
//! frontend cannot relaunch it. Instead, [`schedule_after_update`] starts a copy of the application
//! executable from the temporary directory in a watcher mode ([`run_watcher_if_requested`]). The
//! watcher waits for the application to exit and for the installer to replace the executable, then
//! starts the new version. The copy has a different file name, so the installer, which closes every
//! running instance of the application, leaves it alone.

/// The command line switch that starts the watcher mode instead of the application.
#[cfg(windows)]
const WATCHER_SWITCH: &str = "--relaunch-after-update";

/// The file name of the watcher copy in the temporary directory.
#[cfg(windows)]
const WATCHER_FILE_NAME: &str = "psv_update_relauncher";

/// How long the watcher waits for the application to exit and for the installer to finish.
#[cfg(windows)]
const WATCHER_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(10 * 60);

/// Starts a watcher that launches the application again once the update has been installed.
///
/// Call this right before installing the update. If the installation does not happen, the watcher
/// gives up when the application keeps running or the executable is not replaced in time.
#[cfg(windows)]
pub fn schedule_after_update() -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    use std::process::{Command, Stdio};

    /// Keep the watcher out of the application's process group.
    const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;

    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let modified = modified_nanos(&exe).ok_or("Cannot read the application executable")?;

    // A watcher of an earlier attempt may still be running and lock its copy, so fall back to a
    // name with the process id.
    let temp = std::env::temp_dir();
    let watcher = [
        temp.join(format!("{WATCHER_FILE_NAME}.exe")),
        temp.join(format!("{WATCHER_FILE_NAME}_{}.exe", std::process::id())),
    ]
    .into_iter()
    .find(|path| std::fs::copy(&exe, path).is_ok())
    .ok_or("Cannot copy the application executable to the temporary directory")?;

    Command::new(watcher)
        .arg(WATCHER_SWITCH)
        .arg(std::process::id().to_string())
        .arg(modified.to_string())
        .arg(&exe)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .creation_flags(CREATE_NEW_PROCESS_GROUP)
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

/// On other platforms the frontend relaunches the application itself after the installation.
#[cfg(not(windows))]
pub fn schedule_after_update() -> Result<(), String> {
    Ok(())
}

/// Runs the watcher if the command line asks for it.
///
/// # Returns
/// `true` if this process was a watcher and must exit instead of starting the application.
#[cfg(windows)]
pub fn run_watcher_if_requested() -> bool {
    let args: Vec<std::ffi::OsString> = std::env::args_os().collect();
    if args.len() != 5 || args[1] != WATCHER_SWITCH {
        return false;
    }

    let app_pid = args[2].to_str().and_then(|s| s.parse::<u32>().ok());
    let modified = args[3].to_str().and_then(|s| s.parse::<u128>().ok());
    if let (Some(app_pid), Some(modified)) = (app_pid, modified) {
        watch(app_pid, modified, std::path::Path::new(&args[4]));
    }
    true
}

/// The watcher mode exists on Windows only.
#[cfg(not(windows))]
pub fn run_watcher_if_requested() -> bool {
    false
}

/// Waits for the application to exit and the installer to replace `exe`, then starts `exe`.
#[cfg(windows)]
fn watch(app_pid: u32, modified: u128, exe: &std::path::Path) {
    use crate::palia::process::running_processes;
    use std::thread::sleep;
    use std::time::{Duration, Instant};

    let deadline = Instant::now() + WATCHER_TIMEOUT;
    let poll = Duration::from_millis(500);

    // The application exits as soon as the installer has started.
    while running_processes().iter().any(|p| p.pid == app_pid) {
        if Instant::now() > deadline {
            return;
        }
        sleep(poll);
    }

    // The installer has replaced the executable once its modification time changes.
    while modified_nanos(exe).is_none_or(|current| current == modified) {
        if Instant::now() > deadline {
            return;
        }
        sleep(poll);
    }

    // Let the installer finish writing the rest of the files.
    sleep(Duration::from_secs(3));

    let exe_name = exe
        .file_name()
        .map(|name| name.to_string_lossy().to_string())
        .unwrap_or_default();
    let already_running = running_processes()
        .iter()
        .any(|p| p.exe_name.eq_ignore_ascii_case(&exe_name));
    if !already_running {
        let _ = std::process::Command::new(exe).spawn();
    }
}

/// The modification time of `path` in nanoseconds since the Unix epoch.
#[cfg(windows)]
fn modified_nanos(path: &std::path::Path) -> Option<u128> {
    std::fs::metadata(path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_nanos())
}
