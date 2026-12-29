fn main() {
    // The exe embeds icon.ico; without this a new icon needs a clean build.
    println!("cargo:rerun-if-changed=icons");
    tauri_build::build()
}
