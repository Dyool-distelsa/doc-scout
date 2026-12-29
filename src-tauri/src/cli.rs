use serde::Serialize;
use std::path::Path;

/// What kind of thing the app was launched with, so the frontend knows
/// whether to load a single file or scan a folder.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum PayloadKind {
    File,
    Dir,
    None,
}

#[derive(Debug, Clone, Serialize)]
pub struct StartupPayload {
    pub kind: PayloadKind,
    pub path: Option<String>,
}

impl StartupPayload {
    pub fn none() -> Self {
        StartupPayload {
            kind: PayloadKind::None,
            path: None,
        }
    }
}

/// Parse process argv into a startup payload.
///
/// `args` is expected to include the executable name as `args[0]`
/// (i.e. the raw output of `std::env::args()` or the argv handed to the
/// single-instance plugin's second-instance callback). The first
/// argument that is not a flag (does not start with `-`) and points to
/// an existing file or directory on disk wins. A relative one is looked up
/// in `cwd`, the folder that launch was made from.
pub fn parse_argv(args: &[String], cwd: &Path) -> StartupPayload {
    for arg in args.iter().skip(1) {
        if arg.starts_with('-') {
            continue;
        }
        // An absolute argument replaces `cwd`.
        let path = cwd.join(arg);
        if path.is_file() {
            return StartupPayload {
                kind: PayloadKind::File,
                path: Some(path.to_string_lossy().into_owned()),
            };
        }
        if path.is_dir() {
            return StartupPayload {
                kind: PayloadKind::Dir,
                path: Some(path.to_string_lossy().into_owned()),
            };
        }
    }
    StartupPayload::none()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use tempfile::tempdir;

    #[test]
    fn returns_none_payload_for_no_arguments() {
        let payload = parse_argv(&["doc-scout.exe".to_string()], Path::new(""));
        assert_eq!(payload.kind, PayloadKind::None);
        assert_eq!(payload.path, None);
    }

    #[test]
    fn returns_none_payload_when_only_flags_are_present() {
        let payload = parse_argv(&["doc-scout.exe".to_string(), "--flag".to_string()], Path::new(""));
        assert_eq!(payload.kind, PayloadKind::None);
    }

    #[test]
    fn detects_an_existing_file_argument() {
        let dir = tempdir().unwrap();
        let file_path = dir.path().join("data.json");
        fs::write(&file_path, "{}").unwrap();

        let payload = parse_argv(&[
            "doc-scout.exe".to_string(),
            file_path.to_string_lossy().to_string(),
        ], Path::new(""));
        assert_eq!(payload.kind, PayloadKind::File);
        assert_eq!(payload.path, Some(file_path.to_string_lossy().to_string()));
    }

    #[test]
    fn detects_an_existing_directory_argument() {
        let dir = tempdir().unwrap();

        let payload = parse_argv(&[
            "doc-scout.exe".to_string(),
            dir.path().to_string_lossy().to_string(),
        ], Path::new(""));
        assert_eq!(payload.kind, PayloadKind::Dir);
    }

    #[test]
    fn ignores_a_nonexistent_path_argument() {
        let payload = parse_argv(&[
            "doc-scout.exe".to_string(),
            "Z:\\this\\path\\does\\not\\exist.json".to_string(),
        ], Path::new(""));
        assert_eq!(payload.kind, PayloadKind::None);
    }

    #[test]
    fn skips_leading_flags_to_find_the_path_argument() {
        let dir = tempdir().unwrap();
        let file_path = dir.path().join("data.json");
        fs::write(&file_path, "{}").unwrap();

        let payload = parse_argv(&[
            "doc-scout.exe".to_string(),
            "--updated".to_string(),
            file_path.to_string_lossy().to_string(),
        ], Path::new(""));
        assert_eq!(payload.kind, PayloadKind::File);
    }

    #[test]
    fn a_relative_path_is_looked_up_where_the_app_was_launched_from() {
        let dir = tempdir().unwrap();
        fs::write(dir.path().join("data.json"), "{}").unwrap();
        let args = ["doc-scout.exe".to_string(), "data.json".to_string()];
        let payload = parse_argv(&args, dir.path());
        let expected = dir.path().join("data.json").to_string_lossy().into_owned();
        assert_eq!(payload.path, Some(expected));
    }
}
