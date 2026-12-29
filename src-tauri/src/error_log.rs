//! A plain text log of unexpected errors, kept on this computer so a failure
//! can be looked into later. The frontend decides what goes in: never the text
//! of a document nor a secret.

use std::fs::{self, OpenOptions};
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};

const FILE_NAME: &str = "doc-scout.log";
const PREVIOUS_NAME: &str = "doc-scout.previous.log";
/// Past this size the log starts over; one previous file is kept.
const MAX_FILE_BYTES: u64 = 512 * 1024;
const MAX_ENTRY_CHARS: usize = 8 * 1024;

/// Add `entry` to the log in `dir`, creating both when missing.
fn append(dir: &Path, entry: &str) -> std::io::Result<()> {
    fs::create_dir_all(dir)?;
    let file = dir.join(FILE_NAME);
    match fs::metadata(&file) {
        Ok(meta) if meta.len() >= MAX_FILE_BYTES => fs::rename(&file, dir.join(PREVIOUS_NAME))?,
        Err(e) if e.kind() != ErrorKind::NotFound => return Err(e),
        _ => {}
    }
    let entry: String = entry.trim_end().chars().take(MAX_ENTRY_CHARS).collect();
    let mut log = OpenOptions::new().create(true).append(true).open(file)?;
    log.write_all(format!("{entry}\n\n").as_bytes())
}

fn log_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path().app_log_dir().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn log_error(app: AppHandle, entry: String) -> Result<(), String> {
    append(&log_dir(&app)?, &entry).map_err(|e| e.to_string())
}

/// Show the log in the file manager. False when nothing was logged yet.
#[tauri::command]
pub fn show_log(app: AppHandle) -> Result<bool, String> {
    let file = log_dir(&app)?.join(FILE_NAME);
    if !file.exists() {
        return Ok(false);
    }
    tauri_plugin_opener::reveal_item_in_dir(file).map_err(|e| e.to_string())?;
    Ok(true)
}

/// Log where the Rust side panicked, on top of what already happens. The
/// message is left out: it could quote data.
pub fn log_panics(app: &AppHandle) {
    let Ok(dir) = log_dir(app) else { return };
    let default_hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        let place = info.location().map(ToString::to_string).unwrap_or_default();
        let time = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |elapsed| elapsed.as_secs());
        let version = env!("CARGO_PKG_VERSION");
        let _ = append(&dir, &format!("unix time {time} | v{version} | panic at {place}"));
        default_hook(info);
    }));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn entries_are_added_one_after_another() {
        let root = tempfile::tempdir().unwrap();
        let dir = root.path().join("logs");
        append(&dir, "first\n").unwrap();
        append(&dir, "second").unwrap();
        let text = fs::read_to_string(dir.join(FILE_NAME)).unwrap();
        assert_eq!(text, "first\n\nsecond\n\n");
    }

    #[test]
    fn a_full_log_starts_over_and_keeps_the_previous_one() {
        let dir = tempfile::tempdir().unwrap();
        let full = "x".repeat(MAX_FILE_BYTES as usize);
        fs::write(dir.path().join(FILE_NAME), &full).unwrap();
        append(dir.path(), "new").unwrap();
        assert_eq!(fs::read_to_string(dir.path().join(FILE_NAME)).unwrap(), "new\n\n");
        assert_eq!(fs::read_to_string(dir.path().join(PREVIOUS_NAME)).unwrap(), full);
    }

    #[test]
    fn a_very_long_entry_is_cut() {
        let dir = tempfile::tempdir().unwrap();
        append(dir.path(), &"ñ".repeat(MAX_ENTRY_CHARS + 50)).unwrap();
        let text = fs::read_to_string(dir.path().join(FILE_NAME)).unwrap();
        assert_eq!(text.trim_end().chars().count(), MAX_ENTRY_CHARS);
    }
}
