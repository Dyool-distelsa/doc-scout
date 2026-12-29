//! Opening and saving the document of an editor tab.
//!
//! The editor works on plain text with `\n` line breaks. What it cannot
//! represent (line endings, a BOM, whether the bytes were valid UTF-8) and the
//! version of the file that was read travel beside the text as a [`Disk`], so
//! a save writes the file back the way it was and notices a change made by
//! another program meanwhile.

use crate::fs_ops::{read_bytes, write_bytes_atomic};
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::ErrorKind;
use std::path::Path;

const BOM: char = '\u{FEFF}';

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Eol {
    #[default]
    Lf,
    Crlf,
}

/// How a file's text is stored.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct TextFormat {
    pub eol: Eol,
    pub bom: bool,
}

/// A file as it was last read or written by the app.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Disk {
    /// Identifies this version of the file; opaque to the frontend.
    pub stamp: String,
    #[serde(flatten)]
    pub format: TextFormat,
    /// The bytes were not valid UTF-8, so the text holds replacement
    /// characters and must not be written over the original.
    pub lossy: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct OpenedDocument {
    pub text: String,
    pub disk: Disk,
}

/// Size and modification time: cheap even for a very large file.
fn stamp_of(metadata: &fs::Metadata) -> String {
    let modified = metadata
        .modified()
        .ok()
        .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|elapsed| elapsed.as_nanos())
        .unwrap_or(0);
    format!("{}-{modified}", metadata.len())
}

/// The line ending most of the text uses.
fn detect_eol(text: &str) -> Eol {
    let crlf = text.matches("\r\n").count();
    let lf = text.matches('\n').count() - crlf;
    if crlf > lf {
        Eol::Crlf
    } else {
        Eol::Lf
    }
}

fn decode(bytes: Vec<u8>) -> (String, TextFormat, bool) {
    let (text, lossy) = match String::from_utf8(bytes) {
        Ok(text) => (text, false),
        Err(err) => (String::from_utf8_lossy(err.as_bytes()).into_owned(), true),
    };
    let (text, bom) = match text.strip_prefix(BOM) {
        Some(rest) => (rest.to_string(), true),
        None => (text, false),
    };
    let eol = detect_eol(&text);
    (text, TextFormat { eol, bom }, lossy)
}

pub(crate) fn encode(text: &str, format: TextFormat) -> String {
    let unified = text.replace("\r\n", "\n");
    let body = match format.eol {
        Eol::Lf => unified,
        Eol::Crlf => unified.replace('\n', "\r\n"),
    };
    if format.bom {
        format!("{BOM}{body}")
    } else {
        body
    }
}

pub(crate) fn open(path: &str) -> Result<OpenedDocument, String> {
    // Taken before reading: a write that lands in between makes the stamp
    // stale, which the next save reports, rather than hiding that write.
    let metadata = fs::metadata(path).map_err(|e| format!("Failed to read '{path}': {e}"))?;
    let (text, format, lossy) = decode(read_bytes(path)?);
    Ok(OpenedDocument {
        text,
        disk: Disk {
            stamp: stamp_of(&metadata),
            format,
            lossy,
        },
    })
}

/// Write `contents` in `format`. With `expected`, the file must still be the
/// version that stamp names; `None` comes back, and nothing is written, when
/// it is not. A file deleted meanwhile is simply created again.
pub(crate) fn save(
    path: &str,
    contents: &str,
    format: TextFormat,
    expected: Option<&str>,
) -> Result<Option<Disk>, String> {
    let failed = |e: std::io::Error| format!("Failed to write '{path}': {e}");
    if let Some(expected) = expected {
        match fs::metadata(path) {
            Ok(metadata) if stamp_of(&metadata) != expected => return Ok(None),
            Ok(_) => {}
            Err(e) if e.kind() == ErrorKind::NotFound => {}
            Err(e) => return Err(failed(e)),
        }
    }
    let written = write_bytes_atomic(Path::new(path), encode(contents, format).as_bytes())
        .map_err(failed)?;
    Ok(Some(Disk {
        stamp: stamp_of(&written),
        format,
        lossy: false,
    }))
}

#[tauri::command(async)]
pub fn open_document(path: String) -> Result<OpenedDocument, String> {
    open(&path)
}

#[tauri::command(async)]
pub fn save_document(
    path: String,
    contents: String,
    format: Option<TextFormat>,
    expected: Option<String>,
) -> Result<Option<Disk>, String> {
    save(&path, &contents, format.unwrap_or_default(), expected.as_deref())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    fn file(bytes: &[u8]) -> (tempfile::TempDir, String) {
        let dir = tempdir().unwrap();
        let path = dir.path().join("a.json");
        fs::write(&path, bytes).unwrap();
        let path = path.to_string_lossy().into_owned();
        (dir, path)
    }

    #[test]
    fn saving_keeps_the_line_endings_and_bom_of_the_file() {
        for original in ["a\nb\n", "a\r\nb\r\n", "\u{FEFF}a\r\nb\r\n", "\u{FEFF}a\nb\n", ""] {
            let (_dir, path) = file(original.as_bytes());
            let opened = open(&path).unwrap();
            assert!(!opened.text.starts_with(BOM));
            // The editor hands the text back with `\n` only.
            let edited = opened.text.replace("\r\n", "\n");
            let saved = save(&path, &edited, opened.disk.format, Some(&opened.disk.stamp)).unwrap();
            assert!(saved.is_some());
            assert_eq!(fs::read(&path).unwrap(), original.as_bytes(), "{original:?}");
        }
    }

    #[test]
    fn mixed_line_endings_follow_the_majority() {
        assert_eq!(detect_eol("a\r\nb\r\nc\n"), Eol::Crlf);
        assert_eq!(detect_eol("a\r\nb\nc\n"), Eol::Lf);
    }

    #[test]
    fn a_file_changed_by_another_program_is_not_overwritten() {
        let (_dir, path) = file(b"one");
        let opened = open(&path).unwrap();
        fs::write(&path, "changed elsewhere").unwrap();

        let result = save(&path, "mine", opened.disk.format, Some(&opened.disk.stamp)).unwrap();

        assert_eq!(result, None);
        assert_eq!(fs::read_to_string(&path).unwrap(), "changed elsewhere");
        // Without an expected version the user has already chosen to overwrite.
        assert!(save(&path, "mine", opened.disk.format, None).unwrap().is_some());
        assert_eq!(fs::read_to_string(&path).unwrap(), "mine");
    }

    #[test]
    fn the_stamp_of_a_save_allows_the_next_one_and_matches_a_fresh_open() {
        let (_dir, path) = file(b"one");
        let opened = open(&path).unwrap();
        let first = save(&path, "two", opened.disk.format, Some(&opened.disk.stamp)).unwrap().unwrap();
        assert_eq!(first.stamp, open(&path).unwrap().disk.stamp);
        assert!(save(&path, "three", first.format, Some(&first.stamp)).unwrap().is_some());
    }

    #[test]
    fn a_deleted_file_is_created_again() {
        let (_dir, path) = file(b"one");
        let opened = open(&path).unwrap();
        fs::remove_file(&path).unwrap();
        assert!(save(&path, "two", opened.disk.format, Some(&opened.disk.stamp)).unwrap().is_some());
        assert_eq!(fs::read_to_string(&path).unwrap(), "two");
    }

    #[test]
    fn bytes_that_are_not_utf8_are_reported_as_lossy() {
        let (_dir, path) = file(b"{\"a\":\"\xF1\"}");
        assert!(open(&path).unwrap().disk.lossy);
        let (_dir, path) = file("{\"a\":\"ñ\"}".as_bytes());
        assert!(!open(&path).unwrap().disk.lossy);
    }

    #[test]
    fn the_frontend_sees_a_flat_disk_object() {
        let disk = Disk {
            stamp: "3-1".into(),
            format: TextFormat { eol: Eol::Crlf, bom: true },
            lossy: false,
        };
        assert_eq!(
            serde_json::to_value(&disk).unwrap(),
            serde_json::json!({ "stamp": "3-1", "eol": "crlf", "bom": true, "lossy": false })
        );
        // And may send the whole object back as the format.
        let format: TextFormat = serde_json::from_value(serde_json::to_value(&disk).unwrap()).unwrap();
        assert_eq!(format, disk.format);
    }
}
