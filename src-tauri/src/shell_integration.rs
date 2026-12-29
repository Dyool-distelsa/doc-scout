/// Pure string-building helpers for the HKCU registry keys this app
/// manages. Kept separate from any registry I/O so the key paths can be
/// unit tested without touching the real Windows registry.
///
/// The keys keep the app's former name, JSON Scout, so that an upgrade updates
/// the entries it left instead of adding a second set.
pub mod key_paths {
    /// Extensions that get an "Open in Doc Scout" entry.
    pub const FILE_EXTENSIONS: [&str; 7] = [".json", ".md", ".markdown", ".yaml", ".yml", ".env", ".txt"];

    pub fn file_shell(extension: &str) -> String {
        format!(r"Software\Classes\SystemFileAssociations\{}\shell\JSONScout", extension)
    }

    pub fn file_command(extension: &str) -> String {
        format!(r"{}\command", file_shell(extension))
    }

    pub fn dir_background_shell() -> String {
        r"Software\Classes\Directory\Background\shell\JSONScout".to_string()
    }

    pub fn dir_background_command() -> String {
        format!(r"{}\command", dir_background_shell())
    }

    pub fn dir_shell() -> String {
        r"Software\Classes\Directory\shell\JSONScout".to_string()
    }

    pub fn dir_command() -> String {
        format!(r"{}\command", dir_shell())
    }

    /// Every top-level `shell\JSONScout` key this app installs.
    pub fn all_shell_roots() -> Vec<String> {
        let mut roots: Vec<String> = FILE_EXTENSIONS.iter().map(|ext| file_shell(ext)).collect();
        roots.extend([dir_background_shell(), dir_shell()]);
        roots
    }
}

/// Build the registry `command` key default value: the quoted path to
/// this executable followed by the placeholder Explorer substitutes
/// with the clicked file/folder path.
fn quoted_exe_command(exe_path: &str, arg_placeholder: &str) -> String {
    format!("\"{}\" \"{}\"", exe_path, arg_placeholder)
}

/// Whether `exe_path` is a cargo build output (`target\...\debug` or
/// `target\...\release`) rather than an installed copy of the app.
#[cfg_attr(not(windows), allow(dead_code))]
fn is_build_output(exe_path: &str) -> bool {
    let mut folders: Vec<String> = exe_path.split(['\\', '/']).map(str::to_lowercase).collect();
    folders.pop();
    matches!(folders.last().map(String::as_str), Some("debug" | "release"))
        && folders.iter().any(|folder| folder == "target")
}

#[cfg(windows)]
mod registry {
    use super::{is_build_output, key_paths, quoted_exe_command};
    use winreg::enums::*;
    use winreg::RegKey;

    fn exe_path() -> Result<String, String> {
        std::env::current_exe()
            .map_err(|e| format!("Could not determine executable path: {}", e))
            .map(|p| p.to_string_lossy().to_string())
    }

    fn install_entry(
        hkcu: &RegKey,
        exe: &str,
        shell_key: &str,
        command_key: &str,
        label: &str,
        arg_placeholder: &str,
    ) -> Result<(), String> {
        let (shell, _) = hkcu
            .create_subkey(shell_key)
            .map_err(|e| format!("Failed to create key '{}': {}", shell_key, e))?;
        shell
            .set_value("MUIVerb", &label)
            .map_err(|e| e.to_string())?;
        shell
            .set_value("Icon", &exe.to_string())
            .map_err(|e| e.to_string())?;

        let (command, _) = hkcu
            .create_subkey(command_key)
            .map_err(|e| format!("Failed to create key '{}': {}", command_key, e))?;
        let command_value = quoted_exe_command(exe, arg_placeholder);
        command
            .set_value("", &command_value)
            .map_err(|e| e.to_string())?;

        Ok(())
    }

    fn remove_entry(shell_key: &str) -> Result<(), String> {
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        match hkcu.delete_subkey_all(shell_key) {
            Ok(()) => Ok(()),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(e) => Err(format!("Failed to remove key '{}': {}", shell_key, e)),
        }
    }

    fn entry_exists(hkcu: &RegKey, shell_key: &str) -> bool {
        hkcu.open_subkey(shell_key).is_ok()
    }

    pub fn install() -> Result<(), String> {
        install_in(&RegKey::predef(HKEY_CURRENT_USER), &exe_path()?)
    }

    /// `hkcu` is the key the entries go under, so tests can use a scratch one.
    fn install_in(hkcu: &RegKey, exe: &str) -> Result<(), String> {
        // "Open in Doc Scout" on a right-clicked file: %1 expands to the
        // clicked file's full path.
        for extension in key_paths::FILE_EXTENSIONS {
            install_entry(
                hkcu,
                exe,
                &key_paths::file_shell(extension),
                &key_paths::file_command(extension),
                "Open in Doc Scout",
                "%1",
            )?;
        }
        // "Doc Scout here" on a folder background: %V expands to the
        // full path of the folder being viewed.
        install_entry(
            hkcu,
            exe,
            &key_paths::dir_background_shell(),
            &key_paths::dir_background_command(),
            "Doc Scout here",
            "%V",
        )?;
        // "Doc Scout here" on a right-clicked folder: %1 expands to the
        // full path of the clicked folder.
        install_entry(
            hkcu,
            exe,
            &key_paths::dir_shell(),
            &key_paths::dir_command(),
            "Doc Scout here",
            "%1",
        )?;
        Ok(())
    }

    pub fn uninstall() -> Result<(), String> {
        for root in key_paths::all_shell_roots() {
            remove_entry(&root)?;
        }
        Ok(())
    }

    pub fn is_installed() -> bool {
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        key_paths::all_shell_roots().iter().all(|root| entry_exists(&hkcu, root))
    }

    /// Bring entries written by an earlier version, or by another copy of the
    /// app, up to date. Does nothing unless the user installed them, and a
    /// development build never takes them over.
    pub fn refresh() -> Result<(), String> {
        refresh_in(&RegKey::predef(HKEY_CURRENT_USER), &exe_path()?)
    }

    fn refresh_in(hkcu: &RegKey, exe: &str) -> Result<(), String> {
        if is_build_output(exe) || !entry_exists(hkcu, &key_paths::file_shell(".json")) {
            return Ok(());
        }
        let ours = format!("\"{}\" ", exe).to_lowercase();
        let current = key_paths::all_shell_roots().iter().all(|root| {
            hkcu.open_subkey(format!(r"{}\command", root))
                .and_then(|key| key.get_value::<String, _>(""))
                .is_ok_and(|command| command.to_lowercase().starts_with(&ours))
        });
        if current {
            Ok(())
        } else {
            install_in(hkcu, exe)
        }
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        const INSTALLED: &str = r"C:\Apps\Doc Scout\doc-scout.exe";
        const OLD_BUILD: &str = r"C:\src\target\release\doc-scout.exe";

        /// Run `check` on an empty scratch key, removed afterwards.
        fn with_scratch(name: &str, check: impl FnOnce(&RegKey) + std::panic::UnwindSafe) {
            let hkcu = RegKey::predef(HKEY_CURRENT_USER);
            let path = format!(r"Software\JSONScoutTests\{}-{}", name, std::process::id());
            let (scratch, _) = hkcu.create_subkey(&path).unwrap();
            let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| check(&scratch)));
            hkcu.delete_subkey_all(&path).unwrap();
            // Only goes once the last test using it is done.
            let _ = hkcu.delete_subkey(r"Software\JSONScoutTests");
            if let Err(panic) = result {
                std::panic::resume_unwind(panic);
            }
        }

        fn command(root: &RegKey, shell_key: &str) -> Option<String> {
            root.open_subkey(format!(r"{}\command", shell_key)).ok()?.get_value("").ok()
        }

        #[test]
        fn refresh_adds_markdown_and_repoints_entries_of_another_copy() {
            with_scratch("refresh", |root| {
                // What an earlier version left: no Markdown, another executable.
                install_in(root, OLD_BUILD).unwrap();
                for extension in [".md", ".markdown"] {
                    root.delete_subkey_all(key_paths::file_shell(extension)).unwrap();
                }
                refresh_in(root, INSTALLED).unwrap();
                for extension in key_paths::FILE_EXTENSIONS {
                    assert_eq!(
                        command(root, &key_paths::file_shell(extension)),
                        Some(format!("\"{}\" \"%1\"", INSTALLED))
                    );
                }
                assert_eq!(
                    command(root, &key_paths::dir_background_shell()),
                    Some(format!("\"{}\" \"%V\"", INSTALLED))
                );
            });
        }

        #[test]
        fn refresh_respects_a_menu_that_was_never_installed() {
            with_scratch("absent", |root| {
                refresh_in(root, INSTALLED).unwrap();
                assert!(key_paths::all_shell_roots().iter().all(|key| !entry_exists(root, key)));
            });
        }

        #[test]
        fn refresh_from_a_development_build_changes_nothing() {
            with_scratch("dev", |root| {
                install_in(root, INSTALLED).unwrap();
                refresh_in(root, OLD_BUILD).unwrap();
                let json = command(root, &key_paths::file_shell(".json")).unwrap();
                assert!(json.contains(INSTALLED));
            });
        }
    }
}

#[cfg(not(windows))]
mod registry {
    pub fn install() -> Result<(), String> {
        Err("Explorer context-menu integration is only available on Windows".to_string())
    }

    pub fn uninstall() -> Result<(), String> {
        Err("Explorer context-menu integration is only available on Windows".to_string())
    }

    pub fn is_installed() -> bool {
        false
    }

    pub fn refresh() -> Result<(), String> {
        Ok(())
    }
}

/// Update already installed context-menu entries at startup (see `refresh`).
pub fn refresh_context_menu() {
    if let Err(e) = registry::refresh() {
        eprintln!("Could not update the context-menu entries: {}", e);
    }
}

/// Install the HKCU context-menu entries (no admin rights needed).
#[tauri::command]
pub fn install_context_menu() -> Result<(), String> {
    registry::install()
}

/// Remove the HKCU context-menu entries, if present.
#[tauri::command]
pub fn uninstall_context_menu() -> Result<(), String> {
    registry::uninstall()
}

/// Whether all context-menu entries are currently installed.
#[tauri::command]
pub fn is_context_menu_installed() -> bool {
    registry::is_installed()
}

#[cfg(test)]
mod tests {
    use super::key_paths;

    #[test]
    fn the_uninstaller_removes_every_entry() {
        let hooks = include_str!("../installer-hooks.nsh");
        for root in key_paths::all_shell_roots() {
            let key = root.strip_prefix(r"Software\Classes\").unwrap();
            assert!(hooks.contains(&format!("RemoveExplorerEntry \"{key}\"")), "{key}");
        }
    }

    #[test]
    fn file_shell_keys_live_under_system_file_associations_for_each_extension() {
        let keys = key_paths::FILE_EXTENSIONS.map(key_paths::file_shell);
        assert_eq!(
            keys[..3],
            [
                r"Software\Classes\SystemFileAssociations\.json\shell\JSONScout",
                r"Software\Classes\SystemFileAssociations\.md\shell\JSONScout",
                r"Software\Classes\SystemFileAssociations\.markdown\shell\JSONScout",
            ]
        );
        let roots = key_paths::all_shell_roots();
        assert!(keys.iter().all(|key| roots.contains(key)));
    }

    #[test]
    fn file_command_key_is_nested_under_the_shell_key() {
        assert_eq!(
            key_paths::file_command(".json"),
            r"Software\Classes\SystemFileAssociations\.json\shell\JSONScout\command"
        );
    }

    #[test]
    fn dir_background_shell_key_targets_the_folder_background_verb() {
        assert_eq!(
            key_paths::dir_background_shell(),
            r"Software\Classes\Directory\Background\shell\JSONScout"
        );
    }

    #[test]
    fn dir_background_command_key_is_nested_under_the_shell_key() {
        assert_eq!(
            key_paths::dir_background_command(),
            r"Software\Classes\Directory\Background\shell\JSONScout\command"
        );
    }

    #[test]
    fn dir_shell_key_targets_the_folder_itself() {
        assert_eq!(
            key_paths::dir_shell(),
            r"Software\Classes\Directory\shell\JSONScout"
        );
    }

    #[test]
    fn dir_command_key_is_nested_under_the_shell_key() {
        assert_eq!(
            key_paths::dir_command(),
            r"Software\Classes\Directory\shell\JSONScout\command"
        );
    }

    #[test]
    fn all_shell_roots_returns_distinct_keys() {
        let roots = key_paths::all_shell_roots();
        assert_eq!(roots.len(), 9);
        let unique: std::collections::HashSet<_> = roots.iter().collect();
        assert_eq!(unique.len(), 9);
    }

    #[test]
    fn only_cargo_outputs_count_as_development_builds() {
        assert!(super::is_build_output(r"C:\src\doc-scout\src-tauri\target\release\doc-scout.exe"));
        assert!(super::is_build_output(r"C:\src\target\x86_64-pc-windows-msvc\debug\doc-scout.exe"));
        assert!(!super::is_build_output(r"C:\Users\me\AppData\Local\Doc Scout\doc-scout.exe"));
        assert!(!super::is_build_output(r"D:\target\Doc Scout\doc-scout.exe"));
    }

    #[test]
    fn none_of_the_managed_keys_reference_hklm_and_all_start_under_hkcu_software() {
        for root in key_paths::all_shell_roots() {
            assert!(!root.to_uppercase().contains("HKEY_LOCAL_MACHINE"));
            assert!(root.starts_with("Software"));
        }
    }

    #[test]
    fn quoted_exe_command_quotes_both_the_exe_path_and_the_placeholder() {
        assert_eq!(
            super::quoted_exe_command("C:\\Program Files\\doc-scout.exe", "%1"),
            "\"C:\\Program Files\\doc-scout.exe\" \"%1\""
        );
    }
}
