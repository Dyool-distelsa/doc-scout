# Doc Scout

A lightweight cross-platform (Windows and Linux) desktop editor for the files you use every day: JSON, Markdown, YAML, `.env` and plain text. Its JSON tools replace "paste your JSON into a website" with a fast native app. On Windows it also integrates with the Explorer right-click menu.

Doc Scout was called JSON Scout up to v0.2.11. It keeps using the same settings, drafts and app-data folder (`com.dyool.json-scout`), but installs as a separate program: push any Vault edits, **uninstall JSON Scout first** (leave "Delete the application data" unticked, or your drafts and settings go with it), then install Doc Scout.

## Release status

See the [Releases page](https://github.com/Dyool-distelsa/doc-scout/releases) for published versions and available Windows/Linux installers. The [v1.1.0 notes](docs/releases/v1.1.0.md) describe the latest changes and the [v1.0.0 notes](docs/releases/v1.0.0.md) the rename and the tools for each kind of file, including validation limitations. macOS remains a separate experimental target; the [macOS v0.2.4 notes](docs/releases/macos-v0.2.4.md) are historical preparation evidence, not a current download promise.

## Quick install

Use the [canonical installation and Azure Key Vault runbook](docs/installation.md) for exact release approval, architecture checks, hashes, install/update/uninstall steps, and agent stop conditions. Download only an asset visibly present in the approved [Releases page](https://github.com/Dyool-distelsa/doc-scout/releases); the prepared `v0.2.4` notes are not a download link.

| Platform | Runtime artifacts | Status |
| --- | --- | --- |
| Windows | NSIS `.exe` (per-user) or MSI | Stable; unsigned installers may trigger SmartScreen or Smart App Control. |
| Linux | `.deb`, `.rpm`, or AppImage | Stable; choose the format matching the installed distribution. |
| macOS | Intel or Apple Silicon DMG, only if an experimental draft contains it | Experimental, ad-hoc signed, not notarized; no universal macOS support claim. |

Check the machine's actual architecture, copy the exact approved filename, and record its source URL and SHA-256 provenance before installing. The [macOS v0.2.4 notes](docs/releases/macos-v0.2.4.md) describe preparation status only.

**Runtime versus source build:** a runtime install needs neither Node.js nor Rust. Source development/builds need Node.js/npm, stable Rust, and the [Tauri platform prerequisites](https://v2.tauri.app/start/prerequisites/). The optional Azure Key Vault plugin additionally needs the user's separately installed [Azure CLI](https://learn.microsoft.com/cli/azure/install-azure-cli), not a Node/Rust fallback.

## Features

- **Opens** JSON, Markdown, YAML, `.env` (and `.env.*`), `.txt` and `.log` files. The kind follows the file name, or the contents when the name does not settle it, and can be changed in the tools bar
- **English and Spanish**: follows the language of the system, or the one picked in **Settings → Language / Idioma** (the app offers to restart). The texts live in `src/i18n.es.js`
- **Tools bar**: under the header, only the tools of the open document's type, each explained when the pointer rests on it. The **?** at its end (also in **Help → Tools**, and in every side panel) lists what each tool does for each type of document
- **YAML tools**: Tree, Query and YAML → JSON work on YAML too (anchors, `<<` merges and several documents included), and **Format** evens out indentation while keeping comments and every value as written
- **`.env` tools**: **Diff** compares two files by variable (missing, extra and different ones, whatever their order), **Hide Values** covers the values while you share the screen, **Sort Variables** orders each group and keeps its comments, and **Convert** goes from `.env` to JSON and back (nested names are joined with `__`)
- **Markdown tools**: **Table of Contents** inserts or updates a table of contents, **Align Tables** lines up columns, pasting cells copied from a spreadsheet makes a table, pasting an address over selected text links it, and tasks can be ticked in the preview
- **Text and logs**: the **Filter** panel lists the lines that match a text or `/regex/` (or, with `!` first, the ones that do not) and goes to the one you click; the bar sorts lines, removes duplicates and blank lines, and trims trailing spaces, in the selected lines or all of them
- **Log levels in colour**: errors and warnings stand out in text and log files, including `[error]`, `level=warn` and the numeric levels of JSON logs
- **YAML and `.env` checks**: syntax errors, repeated variables and unclosed quotes are marked in the editor, and the Outline lists the keys or variables
- **Format** JSON with configurable indent (2 spaces, 4 spaces, or tab)
- **Minify**
- **Validate** with precise line/column error reporting, shown in the editor's lint gutter
- **Repair** common mistakes (trailing commas, single quotes, unquoted keys, missing brackets, comments, newline-delimited JSON) via `jsonrepair`
- **Diff / Compare** two JSON documents structurally (not a naive text diff), via `jsondiffpatch`; in every kind of document the lines that differ also show in colour in both editors, with the part that changed marked
- **Tree view** of the parsed structure, click a node to copy its path
- **Query** with JSONPath (`jsonpath-plus`)
- **Convert**: JSON ↔ YAML, JSON ↔ `.env`, JSON → CSV, with the result ready to copy or open in a new tab (CSV: nested objects flattened with dot notation, arrays of objects become rows)
- **Sort keys** recursively, alphabetically
- **Escape / Unescape** JSON string content
- **Stats**: byte size, line count, max depth, total keys, array count, type histogram
- **File menu** grouping Open, Open Folder, Save and Save As (keyboard accessible: arrow keys, Escape, outside click); native dialogs via `tauri-plugin-dialog`, and Save writes atomically back to the opened file
- **Open Folder** shows every file the app opens under the chosen folder as a collapsible tree in the Files panel (subfolders without any, hidden folders and `node_modules`/`target`/`dist`/`build` are left out); right-click a file there to **Open** it or **Compare with active tab** in Diff mode
- **Changes** panel under the Files tree lists the opened folder's files that git reports as modified, added, deleted, renamed, untracked or in conflict (shown only when the folder is inside a git repository); it refreshes on save and when the window regains focus. Click an entry (or right-click → **Show Changes**) to see what changed since the last commit, key by key like the Vault push review but with the values shown
- **Recent files**: with no folder open, the Files panel lists the last files opened or saved (pulled Vault secrets are left out); only their paths are kept, on this computer
- **Drafts named by their text**: a document never saved takes its first line as its name, or its first keys or variables (never their values) when it holds data
- **Tab menu**: right-click a tab header to **Close**, **Close All**, **Close to the Right** or **Close to the Left** (each tab with unsaved work still asks first)
- **Movable tabs and split editor**: drag a tab to reorder it (or Alt+Shift+Left/Right with a tab focused). Use **Split editor** to open a second panel with its own tabs and drag tabs between the two panels to read two documents side by side; toolbar actions apply to the focused panel
- **Auto-clean on paste**: pasting into an empty editor, or over a selection that covers the whole document, validates, repairs, sorts keys and formats the text using the current indent. Text that cannot be repaired is pasted as-is with a notice; pasting a fragment into existing content stays a plain paste
- **Themes**: Scout, Graphite, Ocean, Forest, Plum and Coffee, each with a day and a night look, in **Settings**. **Create a theme** copies the current one to change its colors, the opacity of menus and dialogs and the round corners; text that would be hard to read is adjusted
- **Scout Attack**, a small arcade game under **Plugins > Extras**: 100 levels of enemies that evolve every ten, bosses, weapons and power-ups. It remembers the ten you reached. Its files load only when you press **Play**, and it stops completely when paused or closed
- **Copy**, at the end of the tab strip, copies the whole document
- Toast notifications (e.g. minify saving), animations (always on, or following the system setting, from Settings), the loading animation while a tool works on a large document, collapsible sidebar and side panel, drag-and-drop, non-blocking error banners
- **Error log**: unexpected errors are written to a file on this computer, without the text of your documents; Help → About → **Show the log** opens its folder
- Debounced re-processing with a lazily rendered tree, so large documents stay responsive

## Windows Explorer integration

Windows only. The main entry points are:

- **Open with Doc Scout** on a `.json` file loads it on startup (CLI argv).
- **Right-click a `.json`, `.md`, `.markdown`, `.yaml`, `.yml`, `.env` or `.txt` file → "Open in Doc Scout"**.
- **Right-click a folder background → "Doc Scout here"** — scans the folder (and its subfolders) for the files the app opens and shows them as a tree in the Files panel.
- **Right-click a folder → "Doc Scout here"**.

All of this is registered under `HKEY_CURRENT_USER` only — installing it never requires administrator rights. You can toggle it from the in-app **Settings** tab (backed by Rust `winreg` commands: `install_context_menu` / `uninstall_context_menu` / `is_context_menu_installed`), or run the standalone scripts directly:

```powershell
# Install (defaults to the release build output; pass -ExePath for a different location)
./scripts/install-context-menu.ps1 -ExePath "C:\Program Files\Doc Scout\doc-scout.exe"

# Remove
./scripts/uninstall-context-menu.ps1
```

Once installed, the entries follow the installed app: on startup it adds the ones an earlier version lacked and repoints any that launch another copy. Development builds leave them alone.

A second click of any "Open in Doc Scout" / "Doc Scout here" entry reuses the already-running window instead of spawning a new process (via `tauri-plugin-single-instance`).

## Azure Key Vault plugin (optional)

The plugin is off by default. It uses the user's existing Azure CLI (`az`) session, never stores tokens, and requires the desktop app. Turn it on from the toolbar **Plugins** menu only after the account, permissions, network, and explicit read/write approval are ready. See the [Azure Key Vault guide](docs/azure-key-vault.md) and the [canonical runbook](docs/installation.md).

## Source-build prerequisites

- [Node.js](https://nodejs.org/) 18+ and npm
- [Rust](https://www.rust-lang.org/tools/install) (stable toolchain)
- **Windows source builds:** Tauri's [MSVC prerequisites](https://v2.tauri.app/start/prerequisites/); the WebView2 Runtime is a separate Windows runtime prerequisite for running the desktop app.
- **Linux:** Tauri's [system prerequisites](https://v2.tauri.app/start/prerequisites/); follow that page for distro-specific packages.

## Development

```bash
npm install
npm run tauri dev
```

## Testing

The JS tools layer (`src/tools/`) has full Vitest coverage, written test-first:

```bash
npm test
```

Rust modules have their own `#[cfg(test)]` unit tests (filesystem ops via `tempfile`, registry key-path construction as pure string building — no real registry access in tests):

```bash
cd src-tauri
cargo test
```

## Building

```bash
npm run build        # frontend only (Vite production build -> dist/)
npm run tauri build  # full desktop app with the installers for the current OS
```

Installer formats per OS: NSIS and MSI on Windows; deb, rpm and AppImage on Linux. They land in `src-tauri/target/release/bundle/<format>/` (`nsis/`, `msi/`, `deb/`, `rpm/`, `appimage/`).

## Releasing

CI (`.github/workflows/ci.yml`) runs the JS and Rust tests on Ubuntu and Windows for every push to `main` and every pull request. Releases are built by `.github/workflows/release.yml`:

1. Bump the version in `package.json`, `src-tauri/Cargo.toml` and `src-tauri/tauri.conf.json`, and commit.
2. Tag and push: `git tag vX.Y.Z` then `git push origin vX.Y.Z`. The tag must match the version.
3. The workflow builds Windows and Linux installers and attaches them to a **draft** release.
4. Review the draft on GitHub, then publish it.

The workflow can also be run manually from the Actions tab (`workflow_dispatch`, with a `tag` and `prerelease` inputs) as a dry run, passing a throwaway `tag` (for example `v0.0.0-test`): it only creates a draft release, which you can delete afterwards. A tag that already has a published release is refused, so published assets are never overwritten.

The experimental macOS workflow (`.github/workflows/macos-experimental.yml`) is separate from the Windows/Linux release workflow. It checks the selected commit against the application version and defaults to `macos-v0.2.4`; it does not publish a draft, change stable releases, or imply that macOS is supported. Native Intel and Apple Silicon builds passed; desktop smoke testing remains pending. The experimental draft has no downloadable DMGs until the failed asset-upload step is corrected.

## Project layout

```
src/                    Vanilla JS + Vite frontend
  tools/                Pure, TDD'd JSON functions (format, minify, validate, repair,
                         diff, tree, query, convert, sortKeys, escape, stats, pastePipeline)
  ui/                    DOM glue: editor (CodeMirror 6), toolbar, sidebar, right panel,
                         status bar, theme, toasts, debounce, runtime detection,
                         drag-and-drop, settings, file menu, clipboard, paste rules
  styles/main.css        Dark/light theme via CSS custom properties
  main.js                Entry point, wiring, keyboard shortcuts

src-tauri/              Rust backend (Tauri v2)
  src/main.rs            Entry point
  src/lib.rs              Tauri builder, command registration, single-instance + startup payload
  src/fs_ops.rs           folder scan, create, rename, duplicate, bulk format
  src/document.rs         open_document / save_document (line endings, BOM, change detection)
  src/shell_integration.rs  HKCU context-menu registry commands
  src/cli.rs              argv -> startup payload ({ kind: "file"|"dir"|"none", path })
  icons/                  App icon set (generated via `npx tauri icon`)
  capabilities/           Tauri v2 permission capabilities

.github/workflows/      ci.yml (tests on Linux + Windows), release.yml (draft releases on tags)

odd/tasks/              Per-feature task documents (scope, tasks, verification evidence)

scripts/                 Standalone PowerShell fallback for the context-menu install

docs/                    User guides (docs/installation.md, docs/azure-key-vault.md)
```

## Known limitations

- Format, minify, sort keys and paste keep every number exactly as written. The Tree, Query, Diff and Convert panels still read numbers as JavaScript does, so very large integers (beyond `Number.MAX_SAFE_INTEGER`) are rounded there.
- The Windows binaries and installers are unsigned. Smart App Control or an enterprise policy may block them ("An Application Control policy has blocked this file"). Stop and obtain an administrator-approved per-app policy path if your organization permits it; do not turn off Smart App Control globally or use an arbitrary bypass. SmartScreen may warn; use **Run anyway** only for the explicitly approved asset.
- The Explorer context-menu integration is Windows-only. Linux relies on the desktop entry installed by the deb/rpm/AppImage packages.
- Browsers without Tauri get a degraded fallback (file input / download) instead of native dialogs; the desktop app is the supported target.

## License

MIT, see [LICENSE](LICENSE).
