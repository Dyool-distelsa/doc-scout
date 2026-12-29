mod cli;
mod document;
mod drafts;
mod error_log;
mod fs_ops;
mod git_status;
mod shell_integration;
mod vault;

use std::path::Path;
use std::sync::Mutex;
use tauri::{Emitter, Manager};

/// What the app was asked to open before the frontend could listen: the
/// initial argv, and those of later launches handed over by the
/// single-instance plugin (Explorer starts one process per selected file).
/// `None` once the frontend took them and listens to `startup-payload`.
pub struct StartupState(pub Mutex<Option<Vec<cli::StartupPayload>>>);

impl StartupState {
    /// Keep `payload` for the frontend, or give it back when it already
    /// listens and an event has to be sent instead.
    fn queue(&self, payload: cli::StartupPayload) -> Option<cli::StartupPayload> {
        match self.0.lock().unwrap().as_mut() {
            Some(waiting) => {
                waiting.push(payload);
                None
            }
            None => Some(payload),
        }
    }

    fn take(&self) -> Vec<cli::StartupPayload> {
        self.0.lock().unwrap().take().unwrap_or_default()
    }
}

/// The frontend calls this once, after registering its `startup-payload`
/// listener, so nothing is lost nor opened twice.
#[tauri::command]
fn take_startup_payloads(state: tauri::State<StartupState>) -> Vec<cli::StartupPayload> {
    state.take()
}

/// Start the app again, for a setting that is only read at startup. The
/// frontend has already asked about anything that would be lost.
#[tauri::command]
fn restart_app(app: tauri::AppHandle) {
    app.request_restart();
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let args: Vec<String> = std::env::args().collect();
    let cwd = std::env::current_dir().unwrap_or_default();
    let initial_payload = cli::parse_argv(&args, &cwd);

    tauri::Builder::default()
        // Ensures a second "Open with" / context-menu click reuses this
        // running instance instead of spawning a duplicate window.
        .plugin(tauri_plugin_single_instance::init(|app, argv, cwd| {
            let payload = cli::parse_argv(&argv, Path::new(&cwd));
            let event = match app.try_state::<StartupState>() {
                Some(state) => state.queue(payload),
                None => Some(payload),
            };
            if let Some(window) = app.get_webview_window("main") {
                // A minimized window ignores the focus request.
                let _ = window.unminimize();
                let _ = window.set_focus();
                if let Some(payload) = event {
                    let _ = window.emit("startup-payload", payload);
                }
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        // Opens the Help panel links in the system browser (scoped to the repo).
        .plugin(tauri_plugin_opener::init())
        // Closing the main window MUST end the process. The single-instance
        // plugin owns a hidden helper window that can keep the event loop
        // alive after the real window is gone, leaving an orphaned process.
        // That orphan is worse than a leak: every later launch is forwarded
        // to it by the single-instance handler and silently does nothing, so
        // the app appears to stop opening until it is killed by hand.
        .on_window_event(|window, event| {
            if matches!(event, tauri::WindowEvent::Destroyed) && window.label() == "main" {
                // The workspace is discarded on close. The frontend asks first
                // when a pulled secret still has unpushed edits.
                vault::commands::cleanup_workspace(window.app_handle());
                window.app_handle().exit(0);
            }
        })
        // Startup cleanup also covers a crash, which skips the exit hook above.
        .setup(|app| {
            error_log::log_panics(app.handle());
            vault::commands::cleanup_workspace(app.handle());
            shell_integration::refresh_context_menu();
            Ok(())
        })
        .manage(StartupState(Mutex::new(Some(vec![initial_payload]))))
        // Shared by every vault command call, so a push preview made by one
        // call is seen by the push of the next.
        .manage(vault::preview_gate::PreviewGate::default())
        .invoke_handler(tauri::generate_handler![
            take_startup_payloads,
            restart_app,
            error_log::log_error,
            error_log::show_log,
            fs_ops::read_json_file,
            fs_ops::duplicate_file,
            document::open_document,
            document::save_document,
            fs_ops::scan_dir_for_json,
            fs_ops::scan_dir_tree,
            fs_ops::create_json_file,
            fs_ops::rename_path,
            fs_ops::transform_json_files,
            git_status::git_changed_json,
            git_status::git_head_text,
            drafts::drafts_list,
            drafts::draft_save,
            drafts::draft_delete,
            shell_integration::install_context_menu,
            shell_integration::uninstall_context_menu,
            shell_integration::is_context_menu_installed,
            vault::commands::vault_status,
            vault::commands::vault_login,
            vault::commands::vault_list,
            vault::commands::vault_pull,
            vault::commands::vault_clean,
            vault::commands::vault_push_preview,
            vault::commands::vault_push,
            vault::commands::vault_local_changes,
        ])
        .run(tauri::generate_context!())
        .expect("error while running doc-scout");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn launches_wait_until_the_frontend_takes_them_and_then_are_sent() {
        let file = |name: &str| cli::StartupPayload {
            kind: cli::PayloadKind::File,
            path: Some(name.to_string()),
        };
        let state = StartupState(Mutex::new(Some(vec![file("a")])));
        assert!(state.queue(file("b")).is_none());
        let taken: Vec<_> = state.take().into_iter().filter_map(|p| p.path).collect();
        assert_eq!(taken, ["a", "b"]);
        assert_eq!(state.queue(file("c")).and_then(|p| p.path).as_deref(), Some("c"));
        assert!(state.take().is_empty());
    }
}
