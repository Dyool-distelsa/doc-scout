use crate::document;
use serde::Serialize;
use std::fs;
use std::io::Write;
use std::path::Path;

const BOM: char = '\u{FEFF}';

fn strip_bom(text: &str) -> &str {
    text.strip_prefix(BOM).unwrap_or(text)
}

/// Decode bytes as UTF-8, falling back to a lossy conversion (replacing
/// invalid sequences with U+FFFD) instead of failing outright when a
/// file is not valid UTF-8.
fn decode_lossy(bytes: Vec<u8>) -> String {
    match String::from_utf8(bytes) {
        Ok(text) => text,
        Err(err) => String::from_utf8_lossy(&err.into_bytes()).into_owned(),
    }
}

/// Largest file `read_json_file` will pull into memory. The whole file is
/// held as text, shipped over IPC, and re-parsed on every keystroke, so an
/// arbitrarily large `.json` picked from the Explorer context menu would
/// exhaust memory or freeze the UI. 512 MiB covers the large exports people
/// do open (well past 128 MB) while still refusing gigabyte-sized dumps.
const MAX_READ_BYTES: u64 = 512 * 1024 * 1024;

/// Format a byte count as a short human-readable string ("312.4 MB",
/// "64 MB", "900 B"). A trailing ".0" is dropped so whole values read
/// cleanly.
fn format_bytes(bytes: u64) -> String {
    const UNITS: [&str; 4] = ["B", "KB", "MB", "GB"];
    let mut value = bytes as f64;
    let mut unit = 0;
    while value >= 1024.0 && unit < UNITS.len() - 1 {
        value /= 1024.0;
        unit += 1;
    }
    let rendered = format!("{:.1}", value);
    let trimmed = rendered.strip_suffix(".0").unwrap_or(&rendered).to_string();
    format!("{} {}", trimmed, UNITS[unit])
}

/// Extensions (lower case) of the documents the app opens. Keep in step with
/// `src/ui/docKind.js`.
const DOCUMENT_EXTENSIONS: [&str; 8] = [
    ".json", ".md", ".markdown", ".yaml", ".yml", ".env", ".txt", ".log",
];

/// Whether a file name or `/` path is a document the app opens
/// (case-insensitive). `.env.local` and the like count as `.env` files.
pub(crate) fn is_document_name(name: &str) -> bool {
    let lower = name.to_lowercase();
    let file = lower.rsplit(['/', '\\']).next().unwrap_or(&lower);
    file.starts_with(".env.") || DOCUMENT_EXTENSIONS.iter().any(|ext| file.ends_with(ext))
}

#[derive(Debug, Clone, Serialize)]
pub struct JsonFileEntry {
    pub name: String,
    pub size: u64,
    /// Milliseconds since the Unix epoch, when available on this platform.
    pub modified: Option<u64>,
}

/// Read a whole file, refusing one over [`MAX_READ_BYTES`].
pub(crate) fn read_bytes(path: &str) -> Result<Vec<u8>, String> {
    let size = fs::metadata(path)
        .map_err(|e| format!("Failed to read '{}': {}", path, e))?
        .len();
    if size > MAX_READ_BYTES {
        return Err(format!(
            "File is {}, which exceeds the {} limit",
            format_bytes(size),
            format_bytes(MAX_READ_BYTES)
        ));
    }
    fs::read(path).map_err(|e| format!("Failed to read '{}': {}", path, e))
}

/// Read a JSON file's contents as text, stripping a leading BOM if
/// present and tolerating non-UTF-8 bytes via lossy decoding.
#[tauri::command(async)]
pub fn read_json_file(path: String) -> Result<String, String> {
    let text = decode_lossy(read_bytes(&path)?);
    Ok(strip_bom(&text).to_string())
}

/// Atomic write of `contents` to `target` (temp file in the same directory,
/// fsync, rename). Shared with the vault workspace store and the drafts. If a
/// step fails the temp file is removed and the target is left untouched.
pub(crate) fn write_file_atomic(target: &Path, contents: &str) -> std::io::Result<()> {
    write_bytes_atomic(target, contents.as_bytes()).map(|_| ())
}

/// [`write_file_atomic`] for bytes, returning the metadata of what was
/// written (read before the rename, so never that of a later write).
pub(crate) fn write_bytes_atomic(target: &Path, contents: &[u8]) -> std::io::Result<fs::Metadata> {
    let parent = target.parent().filter(|p| !p.as_os_str().is_empty()).unwrap_or_else(|| Path::new("."));
    let file_name = target
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| "tmp".to_string());
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let tmp_path = parent.join(format!("{}.{}.{}.tmp", file_name, std::process::id(), nanos));

    let result = (|| -> std::io::Result<fs::Metadata> {
        let mut file = fs::File::create(&tmp_path)?;
        file.write_all(contents)?;
        file.flush()?;
        file.sync_all()?;
        drop(file);
        let metadata = fs::metadata(&tmp_path)?;
        fs::rename(&tmp_path, target)?;
        Ok(metadata)
    })();

    if result.is_err() {
        let _ = fs::remove_file(&tmp_path);
    }

    result
}

/// Non-recursively scan a directory for `*.json` files (case-insensitive
/// extension match), returning name/size/modified for each.
#[tauri::command]
pub fn scan_dir_for_json(path: String) -> Result<Vec<JsonFileEntry>, String> {
    let dir = Path::new(&path);
    let entries =
        fs::read_dir(dir).map_err(|e| format!("Failed to read directory '{}': {}", path, e))?;

    let mut results = Vec::new();
    for entry in entries {
        let entry = entry.map_err(|e| e.to_string())?;
        let file_type = entry.file_type().map_err(|e| e.to_string())?;
        if !file_type.is_file() {
            continue;
        }

        let name = entry.file_name().to_string_lossy().to_string();
        if !name.to_lowercase().ends_with(".json") {
            continue;
        }

        let metadata = entry.metadata().map_err(|e| e.to_string())?;
        let modified = metadata
            .modified()
            .ok()
            .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|duration| duration.as_millis() as u64);

        results.push(JsonFileEntry {
            name,
            size: metadata.len(),
            modified,
        });
    }

    results.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    Ok(results)
}

/// Folders `scan_dir_tree` never descends into: hidden ones (`.git`, ...)
/// and the usual dependency/build dumps, which hold thousands of JSON files
/// nobody opens by hand.
const SKIPPED_DIRS: [&str; 4] = ["node_modules", "target", "dist", "build"];

/// How deep `scan_dir_tree` descends below the opened folder.
const MAX_TREE_DEPTH: usize = 12;

/// Most entries (folders and files) `scan_dir_tree` visits before it stops
/// and reports the tree as truncated, so opening a huge folder stays quick.
const MAX_TREE_ENTRIES: usize = 20_000;

#[derive(Debug, Clone, Serialize)]
pub struct TreeFile {
    pub name: String,
    pub path: String,
    pub size: u64,
    pub modified: Option<u64>,
}

#[derive(Debug, Clone, Serialize)]
pub struct TreeDir {
    pub name: String,
    pub path: String,
    pub dirs: Vec<TreeDir>,
    pub files: Vec<TreeFile>,
}

#[derive(Debug, Clone, Serialize)]
pub struct DirTree {
    pub root: TreeDir,
    /// True when a depth or entry limit cut the scan short.
    pub truncated: bool,
}

fn is_skipped_dir(name: &str) -> bool {
    name.starts_with('.') || SKIPPED_DIRS.iter().any(|skip| name.eq_ignore_ascii_case(skip))
}

fn modified_millis(metadata: &fs::Metadata) -> Option<u64> {
    metadata
        .modified()
        .ok()
        .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|duration| duration.as_millis() as u64)
}

/// Scan `dir` into a `TreeDir`. Subfolders without any document below
/// them are left out. Unreadable subfolders are skipped rather than failing
/// the whole scan.
fn scan_tree_level(dir: &Path, depth: usize, budget: &mut usize, truncated: &mut bool) -> std::io::Result<TreeDir> {
    let mut node = TreeDir {
        name: dir.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| dir.to_string_lossy().into_owned()),
        path: dir.to_string_lossy().into_owned(),
        dirs: Vec::new(),
        files: Vec::new(),
    };
    for entry in fs::read_dir(dir)? {
        if *budget == 0 {
            *truncated = true;
            break;
        }
        *budget -= 1;
        let Ok(entry) = entry else { continue };
        let Ok(file_type) = entry.file_type() else { continue };
        let name = entry.file_name().to_string_lossy().into_owned();
        if file_type.is_dir() {
            if is_skipped_dir(&name) {
                continue;
            }
            if depth >= MAX_TREE_DEPTH {
                *truncated = true;
                continue;
            }
            if let Ok(child) = scan_tree_level(&entry.path(), depth + 1, budget, truncated) {
                if !child.dirs.is_empty() || !child.files.is_empty() {
                    node.dirs.push(child);
                }
            }
        } else if file_type.is_file() && is_document_name(&name) {
            let Ok(metadata) = entry.metadata() else { continue };
            node.files.push(TreeFile {
                path: entry.path().to_string_lossy().into_owned(),
                size: metadata.len(),
                modified: modified_millis(&metadata),
                name,
            });
        }
    }
    node.dirs.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    node.files.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    Ok(node)
}

/// Recursively scan a folder for JSON and Markdown files (case-insensitive), keeping
/// only the subfolders that lead to one. Hidden and dependency/build
/// folders are skipped, and depth/entry limits keep huge trees bounded.
#[tauri::command(async)]
pub fn scan_dir_tree(path: String) -> Result<DirTree, String> {
    let mut budget = MAX_TREE_ENTRIES;
    let mut truncated = false;
    let root = scan_tree_level(Path::new(&path), 0, &mut budget, &mut truncated)
        .map_err(|e| format!("Failed to read directory '{}': {}", path, e))?;
    Ok(DirTree { root, truncated })
}

/// Create a new file with `contents`, refusing to replace one that exists.
/// Backs "New JSON file" and "Duplicate" in the Files panel.
#[tauri::command(async)]
pub fn create_json_file(path: String, contents: String) -> Result<(), String> {
    let mut file = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&path)
        .map_err(|e| format!("Failed to create '{}': {}", path, e))?;
    file.write_all(contents.as_bytes())
        .map_err(|e| format!("Failed to write '{}': {}", path, e))
}

/// Copy a file byte for byte, refusing to replace one that exists.
#[tauri::command(async)]
pub fn duplicate_file(from: String, to: String) -> Result<(), String> {
    let failed = |e: std::io::Error| format!("Failed to copy '{}': {}", from, e);
    let mut source = fs::File::open(&from).map_err(failed)?;
    let mut target = fs::OpenOptions::new().write(true).create_new(true).open(&to).map_err(failed)?;
    let copied = std::io::copy(&mut source, &mut target);
    drop(target);
    copied.map(|_| ()).map_err(|e| {
        // The incomplete copy is ours: it did not exist before this call.
        let _ = fs::remove_file(&to);
        failed(e)
    })
}

/// Rename (move) a file or folder, refusing to replace an existing entry.
/// A change of letter case only (`a.json` -> `A.json`) is allowed, since on
/// a case-insensitive file system the "existing" target is the source itself.
#[tauri::command(async)]
pub fn rename_path(from: String, to: String) -> Result<(), String> {
    let same_entry = from.to_lowercase() == to.to_lowercase();
    if !same_entry && Path::new(&to).exists() {
        return Err(format!("'{}' already exists", to));
    }
    fs::rename(&from, &to).map_err(|e| format!("Failed to rename '{}': {}", from, e))
}

#[derive(Debug, Clone, Serialize)]
pub struct TransformFailure {
    pub path: String,
    pub error: String,
}

#[derive(Debug, Clone, Default, Serialize)]
pub struct TransformReport {
    pub changed: usize,
    pub unchanged: usize,
    pub failed: Vec<TransformFailure>,
}

fn transform_text(op: &str, text: &str) -> Result<String, String> {
    use crate::vault::json_text;
    let result = match op {
        "format" => json_text::pretty(text),
        "minify" => json_text::minify(text),
        "sort" => json_text::sorted_minify(text).and_then(|sorted| json_text::pretty(&sorted)),
        other => return Err(format!("Unknown operation '{}'", other)),
    };
    result.map_err(|e| e.to_string())
}

/// Format, minify or sort the keys of each file in `paths`, in place.
/// Scalars are kept exactly as written (no number rounding), and so are the
/// file's line endings and BOM. A file that is
/// not valid JSON is left untouched and reported; the others still run.
#[tauri::command(async)]
pub fn transform_json_files(paths: Vec<String>, op: String) -> Result<TransformReport, String> {
    let mut report = TransformReport::default();
    for path in paths {
        let outcome = document::open(&path).and_then(|opened| {
            if opened.disk.lossy {
                return Err("The file is not UTF-8 text".to_string());
            }
            // Compared as stored: line endings alone are not a change.
            let next = transform_text(&op, &opened.text)?;
            if next == opened.text.replace("\r\n", "\n") {
                return Ok(false);
            }
            document::save(&path, &next, opened.disk.format, Some(&opened.disk.stamp))?
                .map(|_| true)
                .ok_or_else(|| "The file changed while it was being updated".to_string())
        });
        match outcome {
            Ok(true) => report.changed += 1,
            Ok(false) => report.unchanged += 1,
            Err(error) => report.failed.push(TransformFailure { path, error }),
        }
    }
    Ok(report)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn read_json_file_strips_a_leading_bom() {
        let dir = tempdir().unwrap();
        let file_path = dir.path().join("with_bom.json");
        let mut file = fs::File::create(&file_path).unwrap();
        file.write_all("\u{FEFF}{\"a\":1}".as_bytes()).unwrap();

        let content = read_json_file(file_path.to_string_lossy().to_string()).unwrap();
        assert_eq!(content, "{\"a\":1}");
    }

    #[test]
    fn read_json_file_reads_plain_utf8_without_a_bom() {
        let dir = tempdir().unwrap();
        let file_path = dir.path().join("plain.json");
        fs::write(&file_path, "{\"a\":1}").unwrap();

        let content = read_json_file(file_path.to_string_lossy().to_string()).unwrap();
        assert_eq!(content, "{\"a\":1}");
    }

    #[test]
    fn read_json_file_lossily_decodes_non_utf8_bytes_instead_of_failing() {
        let dir = tempdir().unwrap();
        let file_path = dir.path().join("invalid.json");
        // 0xFF is not valid UTF-8 on its own.
        fs::write(&file_path, [b'{', 0xFF, b'}']).unwrap();

        let content = read_json_file(file_path.to_string_lossy().to_string());
        assert!(content.is_ok());
        assert!(content.unwrap().contains('{'));
    }

    #[test]
    fn read_json_file_reports_an_error_for_a_missing_file() {
        let dir = tempdir().unwrap();
        let missing = dir.path().join("nope.json");
        let result = read_json_file(missing.to_string_lossy().to_string());
        assert!(result.is_err());
    }

    #[test]
    fn write_file_atomic_writes_the_given_contents() {
        let dir = tempdir().unwrap();
        let file_path = dir.path().join("out.json");

        write_file_atomic(&file_path, "{\"a\":1}").unwrap();

        let content = fs::read_to_string(&file_path).unwrap();
        assert_eq!(content, "{\"a\":1}");
    }

    #[test]
    fn write_file_atomic_overwrites_an_existing_file() {
        let dir = tempdir().unwrap();
        let file_path = dir.path().join("out.json");
        fs::write(&file_path, "old").unwrap();

        write_file_atomic(&file_path, "new").unwrap();

        assert_eq!(fs::read_to_string(&file_path).unwrap(), "new");
    }

    #[test]
    fn write_file_atomic_leaves_no_tmp_files_behind_after_success() {
        let dir = tempdir().unwrap();
        let file_path = dir.path().join("out.json");

        write_file_atomic(&file_path, "{\"a\":1}").unwrap();

        let tmp_files: Vec<_> = fs::read_dir(dir.path())
            .unwrap()
            .filter_map(|e| e.ok())
            .filter(|e| e.file_name().to_string_lossy().ends_with(".tmp"))
            .collect();
        assert!(tmp_files.is_empty());
    }

    #[test]
    fn scan_dir_for_json_lists_only_json_files_case_insensitively_and_non_recursively() {
        let dir = tempdir().unwrap();
        fs::write(dir.path().join("a.json"), "{}").unwrap();
        fs::write(dir.path().join("b.JSON"), "{}").unwrap();
        fs::write(dir.path().join("c.txt"), "hello").unwrap();
        let sub = dir.path().join("subdir");
        fs::create_dir(&sub).unwrap();
        fs::write(sub.join("nested.json"), "{}").unwrap();

        let results = scan_dir_for_json(dir.path().to_string_lossy().to_string()).unwrap();
        let names: Vec<String> = results.iter().map(|e| e.name.clone()).collect();

        assert_eq!(names, vec!["a.json".to_string(), "b.JSON".to_string()]);
    }

    #[test]
    fn scan_dir_for_json_reports_sizes() {
        let dir = tempdir().unwrap();
        fs::write(dir.path().join("a.json"), "{\"a\":1}").unwrap();

        let results = scan_dir_for_json(dir.path().to_string_lossy().to_string()).unwrap();
        assert_eq!(results.len(), 1);
        assert_eq!(results[0].size, 7);
    }

    #[test]
    fn scan_dir_for_json_reports_an_error_for_a_missing_directory() {
        let dir = tempdir().unwrap();
        let missing = dir.path().join("nope");
        let result = scan_dir_for_json(missing.to_string_lossy().to_string());
        assert!(result.is_err());
    }

    #[test]
    fn scan_dir_for_json_returns_an_empty_list_for_a_directory_with_no_json_files() {
        let dir = tempdir().unwrap();
        fs::write(dir.path().join("c.txt"), "hello").unwrap();

        let results = scan_dir_for_json(dir.path().to_string_lossy().to_string()).unwrap();
        assert!(results.is_empty());
    }

    #[test]
    fn scan_dir_tree_recurses_and_prunes_folders_without_json() {
        let dir = tempdir().unwrap();
        fs::write(dir.path().join("b.json"), "{}").unwrap();
        fs::write(dir.path().join("A.JSON"), "{}").unwrap();
        fs::write(dir.path().join("photo.png"), "x").unwrap();
        fs::write(dir.path().join(".env.local"), "A=1").unwrap();
        fs::write(dir.path().join("README.md"), "# x").unwrap();
        let nested = dir.path().join("config").join("env");
        fs::create_dir_all(&nested).unwrap();
        fs::write(nested.join("dev.json"), "{\"a\":1}").unwrap();
        fs::create_dir(dir.path().join("empty")).unwrap();
        fs::create_dir(dir.path().join("node_modules")).unwrap();
        fs::write(dir.path().join("node_modules").join("pkg.json"), "{}").unwrap();
        fs::create_dir(dir.path().join(".git")).unwrap();
        fs::write(dir.path().join(".git").join("x.json"), "{}").unwrap();

        let tree = scan_dir_tree(dir.path().to_string_lossy().to_string()).unwrap();
        assert!(!tree.truncated);
        let files: Vec<&str> = tree.root.files.iter().map(|f| f.name.as_str()).collect();
        assert_eq!(files, vec![".env.local", "A.JSON", "b.json", "README.md"]);
        assert_eq!(tree.root.dirs.len(), 1);
        let config = &tree.root.dirs[0];
        assert_eq!(config.name, "config");
        assert!(config.files.is_empty());
        let env = &config.dirs[0];
        assert_eq!(env.files[0].name, "dev.json");
        assert_eq!(env.files[0].size, 7);
        assert_eq!(Path::new(&env.files[0].path), nested.join("dev.json"));
    }

    #[test]
    fn documents_are_told_by_their_name() {
        for name in ["a.JSON", "b.md", "c.yml", ".env", "sub/.env.production", "prod.env", "x.log"] {
            assert!(is_document_name(name), "{name}");
        }
        for name in ["a.png", "env", ".environment", ".env.d/run.sh"] {
            assert!(!is_document_name(name), "{name}");
        }
    }

    #[test]
    fn scan_dir_tree_reports_an_error_for_a_missing_directory() {
        let dir = tempdir().unwrap();
        let missing = dir.path().join("nope");
        assert!(scan_dir_tree(missing.to_string_lossy().to_string()).is_err());
    }

    #[test]
    fn max_read_bytes_is_512_mib() {
        assert_eq!(MAX_READ_BYTES, 536_870_912);
    }

    #[test]
    fn format_bytes_renders_representative_sizes() {
        assert_eq!(format_bytes(900), "900 B");
        assert_eq!(format_bytes(1024), "1 KB");
        assert_eq!(format_bytes(1536), "1.5 KB");
        assert_eq!(format_bytes(MAX_READ_BYTES), "512 MB");
        assert_eq!(format_bytes(327_664_435), "312.5 MB");
        assert_eq!(format_bytes(2 * 1024 * 1024 * 1024), "2 GB");
    }

    #[test]
    fn format_bytes_drops_a_trailing_zero_decimal() {
        assert!(!format_bytes(5 * 1024 * 1024).contains('.'));
    }

    #[test]
    fn read_json_file_reads_a_file_comfortably_under_the_limit() {
        let dir = tempfile::tempdir().expect("tempdir");
        let path = dir.path().join("small.json");
        fs::write(&path, "{\"ok\":1}").expect("write");
        let text = read_json_file(path.to_string_lossy().into_owned()).expect("read");
        assert_eq!(text, "{\"ok\":1}");
    }

    #[test]
    fn read_json_file_reports_the_size_and_limit_when_too_large() {
        // Exercises the message shape without materializing a 512 MiB file.
        let msg = format!(
            "File is {}, which exceeds the {} limit",
            format_bytes(1_181_116_006),
            format_bytes(MAX_READ_BYTES)
        );
        assert_eq!(msg, "File is 1.1 GB, which exceeds the 512 MB limit");
    }

    #[test]
    fn create_json_file_refuses_to_replace_an_existing_file() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("new.json").to_string_lossy().to_string();
        create_json_file(path.clone(), "{}".into()).unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), "{}");
        assert!(create_json_file(path.clone(), "[]".into()).is_err());
        assert_eq!(fs::read_to_string(&path).unwrap(), "{}");
    }

    #[test]
    fn rename_path_moves_files_and_folders_but_never_over_an_existing_entry() {
        let dir = tempdir().unwrap();
        let a = dir.path().join("a.json");
        let b = dir.path().join("b.json");
        fs::write(&a, "1").unwrap();
        fs::write(&b, "2").unwrap();
        let s = |p: &Path| p.to_string_lossy().to_string();
        assert!(rename_path(s(&a), s(&b)).is_err());
        assert_eq!(fs::read_to_string(&b).unwrap(), "2");

        let c = dir.path().join("c.json");
        rename_path(s(&a), s(&c)).unwrap();
        assert!(!a.exists() && c.exists());

        let sub = dir.path().join("sub");
        fs::create_dir(&sub).unwrap();
        let moved = dir.path().join("renamed");
        rename_path(s(&sub), s(&moved)).unwrap();
        assert!(moved.is_dir());
    }

    #[test]
    fn transform_json_files_keeps_line_endings_and_bom_and_skips_non_utf8() {
        let dir = tempdir().unwrap();
        let crlf = dir.path().join("crlf.json");
        let formatted = dir.path().join("formatted.json");
        let latin = dir.path().join("latin.json");
        fs::write(&crlf, "\u{FEFF}{\"a\":1,\r\n\"b\":2}\r\n").unwrap();
        fs::write(&formatted, "{\r\n  \"a\": 1\r\n}\r\n").unwrap();
        fs::write(&latin, b"{\"a\":\"\xF1\"}").unwrap();
        let paths = [&crlf, &formatted, &latin].iter().map(|p| p.to_string_lossy().into_owned()).collect();

        let report = transform_json_files(paths, "format".to_string()).unwrap();

        assert_eq!((report.changed, report.unchanged, report.failed.len()), (1, 1, 1));
        assert_eq!(
            fs::read_to_string(&crlf).unwrap(),
            "\u{FEFF}{\r\n  \"a\": 1,\r\n  \"b\": 2\r\n}\r\n"
        );
        assert_eq!(fs::read(&latin).unwrap(), b"{\"a\":\"\xF1\"}");
    }

    #[test]
    fn duplicate_file_copies_the_exact_bytes_and_never_replaces() {
        let dir = tempdir().unwrap();
        let from = dir.path().join("a.json").to_string_lossy().into_owned();
        let to = dir.path().join("b.json").to_string_lossy().into_owned();
        fs::write(&from, b"\xEF\xBB\xBF{\r\n\xF1}").unwrap();
        duplicate_file(from.clone(), to.clone()).unwrap();
        assert_eq!(fs::read(&to).unwrap(), fs::read(&from).unwrap());
        assert!(duplicate_file(from, to).is_err());
    }

    #[test]
    fn transform_json_files_rewrites_valid_files_and_reports_the_rest() {
        let dir = tempdir().unwrap();
        let ok = dir.path().join("ok.json");
        let same = dir.path().join("same.json");
        let bad = dir.path().join("bad.json");
        fs::write(&ok, "{\"b\": 1, \"a\": 12345678901234567890}").unwrap();
        fs::write(&same, "[1]").unwrap();
        fs::write(&bad, "{nope").unwrap();
        let paths = [&ok, &same, &bad].iter().map(|p| p.to_string_lossy().to_string()).collect();

        let report = transform_json_files(paths, "minify".into()).unwrap();
        assert_eq!((report.changed, report.unchanged, report.failed.len()), (1, 1, 1));
        assert_eq!(fs::read_to_string(&ok).unwrap(), "{\"b\":1,\"a\":12345678901234567890}");
        assert_eq!(fs::read_to_string(&bad).unwrap(), "{nope");

        transform_json_files(vec![ok.to_string_lossy().to_string()], "sort".into()).unwrap();
        assert_eq!(
            fs::read_to_string(&ok).unwrap(),
            "{
  \"a\": 12345678901234567890,
  \"b\": 1
}
"
        );
    }
}
