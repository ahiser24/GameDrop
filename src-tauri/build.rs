use std::env;
use std::fs;
use std::path::PathBuf;

fn main() {
    let target = env::var("TARGET").unwrap_or_default();
    let manifest_dir = env::var("CARGO_MANIFEST_DIR").unwrap_or_else(|_| ".".to_string());
    let binaries_dir = PathBuf::from(&manifest_dir).join("binaries");
    let _ = fs::create_dir_all(&binaries_dir);

    let exe_suffix = if target.contains("windows") { ".exe" } else { "" };

    for bin in ["ffmpeg", "ffprobe"] {
        let sidecar_name = format!("{}-{}{}", bin, target, exe_suffix);
        let sidecar_path = binaries_dir.join(&sidecar_name);

        if !sidecar_path.exists() {
            let host_bin = if target.contains("windows") {
                format!("{}.exe", bin)
            } else {
                bin.to_string()
            };

            // Check if system has it
            if let Ok(system_path) = which::which(&host_bin) {
                #[cfg(unix)]
                {
                    use std::os::unix::fs::symlink;
                    let _ = symlink(&system_path, &sidecar_path);
                }
                #[cfg(not(unix))]
                {
                    let _ = fs::copy(&system_path, &sidecar_path);
                }
            } else {
                // Create a lightweight placeholder file so tauri_build doesn't error during local dev
                let _ = fs::write(&sidecar_path, b"");
                #[cfg(unix)]
                {
                    use std::os::unix::fs::PermissionsExt;
                    let _ = fs::set_permissions(&sidecar_path, fs::Permissions::from_mode(0o755));
                }
            }
        }
    }

    tauri_build::build()
}
