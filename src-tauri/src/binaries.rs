use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

#[cfg(target_os = "windows")]
pub const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[cfg(target_os = "linux")]
const APPIMAGE_POLLUTED_ENV_VARS: &[&str] = &[
    "LD_LIBRARY_PATH",
    "LD_PRELOAD",
    "GIO_MODULE_DIR",
    "GIO_EXTRA_MODULES",
    "GSETTINGS_SCHEMA_DIR",
    "GTK_PATH",
    "GTK_EXE_PREFIX",
    "GTK_DATA_PREFIX",
    "GTK_IM_MODULE_FILE",
    "GDK_PIXBUF_MODULE_FILE",
    "GDK_PIXBUF_MODULEDIR",
    "QT_PLUGIN_PATH",
    "QML2_IMPORT_PATH",
    "PYTHONHOME",
    "PYTHONPATH",
    "PERLLIB",
    "GCONV_PATH",
    "LIBVA_DRIVER_NAME",
    "GST_PLUGIN_PATH",
    "GST_PLUGIN_SYSTEM_PATH",
    "GST_PLUGIN_SYSTEM_PATH_1_0",
    "GST_PLUGIN_SCANNER",
];

/// Extension trait to configure process spawning to suppress console/cmd popups on Windows
/// and strip AppImage library/environment overrides on Linux so host binaries (xdg-open,
/// Dolphin, nvidia-smi) and VA-API drivers load cleanly against host system libraries.
pub trait CommandExtNoWindow {
    fn no_window(&mut self) -> &mut Self;
}

impl CommandExtNoWindow for std::process::Command {
    #[inline]
    fn no_window(&mut self) -> &mut Self {
        #[cfg(target_os = "windows")]
        {
            use std::os::windows::process::CommandExt;
            self.creation_flags(CREATE_NO_WINDOW);
        }
        #[cfg(target_os = "linux")]
        {
            for var in APPIMAGE_POLLUTED_ENV_VARS {
                self.env_remove(var);
            }
        }
        self
    }
}

impl CommandExtNoWindow for tokio::process::Command {
    #[inline]
    fn no_window(&mut self) -> &mut Self {
        #[cfg(target_os = "windows")]
        {
            self.creation_flags(CREATE_NO_WINDOW);
        }
        #[cfg(target_os = "linux")]
        {
            for var in APPIMAGE_POLLUTED_ENV_VARS {
                self.env_remove(var);
            }
        }
        self
    }
}

/// Creates a standard `std::process::Command` configured to suppress console/CMD popups on Windows.
pub fn new_command<S: AsRef<std::ffi::OsStr>>(program: S) -> std::process::Command {
    let mut cmd = std::process::Command::new(program);
    cmd.no_window();
    cmd
}

/// Creates an asynchronous `tokio::process::Command` configured to suppress console/CMD popups on Windows.
pub fn new_async_command<S: AsRef<std::ffi::OsStr>>(program: S) -> tokio::process::Command {
    let mut cmd = tokio::process::Command::new(program);
    cmd.no_window();
    cmd
}

/// Helper to ensure a candidate binary exists and is not an empty 0-byte placeholder.
fn is_valid_binary(p: &Path) -> bool {
    p.is_file() && std::fs::metadata(p).map(|m| m.len() > 1024).unwrap_or(false)
}

/// Resolves the executable path for FFmpeg or FFprobe.
/// Priority:
/// 1. Bundled sidecar in Tauri (app resource/externalBin directory)
/// 2. System PATH (via `which`)
/// 3. Platform common installation directories
pub fn resolve_binary(app: &AppHandle, binary_name: &str) -> Result<PathBuf, String> {
    let target_triple = current_target_triple();
    let exe_suffix = if cfg!(windows) { ".exe" } else { "" };
    let sidecar_filename = format!("{}-{}{}", binary_name, target_triple, exe_suffix);

    // On Linux, prefer the host system's native /usr/bin/ffmpeg & ffprobe first when available.
    // Host FFmpeg is compiled against the exact host libva + Mesa VA-API driver ABI (e.g. __vaDriverInit_1_24
    // on rolling-release Arch/CachyOS/SteamOS), whereas static sidecars built on older distros have an older
    // VA-API minor version compiled in and fail to load newer host radeonsi_drv_video.so drivers.
    #[cfg(target_os = "linux")]
    {
        for candidate in ["/usr/bin", "/usr/local/bin", "/var/run/host/usr/bin"] {
            let p = PathBuf::from(candidate).join(binary_name);
            if is_valid_binary(&p) {
                return Ok(p);
            }
        }
    }

    // 1. Check in resource / sidecar directory
    if let Ok(resource_dir) = app.path().resource_dir() {
        let sidecar_path = resource_dir.join("binaries").join(&sidecar_filename);
        if is_valid_binary(&sidecar_path) {
            return Ok(sidecar_path);
        }

        let plain_sidecar = resource_dir.join("binaries").join(format!("{}{}", binary_name, exe_suffix));
        if is_valid_binary(&plain_sidecar) {
            return Ok(plain_sidecar);
        }
    }

    // Check next to current executable
    if let Ok(app_dir) = std::env::current_exe().map(|p| p.parent().unwrap_or(&p).to_path_buf()) {
        let local_sidecar = app_dir.join("binaries").join(&sidecar_filename);
        if is_valid_binary(&local_sidecar) {
            return Ok(local_sidecar);
        }

        let local_plain = app_dir.join("binaries").join(format!("{}{}", binary_name, exe_suffix));
        if is_valid_binary(&local_plain) {
            return Ok(local_plain);
        }

        let local_dir = app_dir.join(format!("{}{}", binary_name, exe_suffix));
        if is_valid_binary(&local_dir) {
            return Ok(local_dir);
        }
    }

    // Check development path (src-tauri/binaries)
    let dev_sidecar = PathBuf::from("src-tauri").join("binaries").join(&sidecar_filename);
    if is_valid_binary(&dev_sidecar) {
        return Ok(dev_sidecar);
    }
    let dev_plain = PathBuf::from("src-tauri").join("binaries").join(format!("{}{}", binary_name, exe_suffix));
    if is_valid_binary(&dev_plain) {
        return Ok(dev_plain);
    }

    // 2. Check system PATH using `which`
    if let Ok(path) = which::which(binary_name) {
        if is_valid_binary(&path) {
            return Ok(path);
        }
    }

    // 3. Platform-specific standard paths
    #[cfg(unix)]
    {
        for candidate in ["/usr/bin", "/usr/local/bin", "/opt/homebrew/bin", "/var/run/host/usr/bin"] {
            let p = PathBuf::from(candidate).join(binary_name);
            if is_valid_binary(&p) {
                return Ok(p);
            }
        }
    }

    #[cfg(windows)]
    {
        let standard_candidates = [
            r"C:\Program Files\ffmpeg\bin",
            r"C:\ffmpeg\bin",
            r"C:\ProgramData\chocolatey\bin",
        ];
        for candidate in standard_candidates {
            let p = PathBuf::from(candidate).join(format!("{}.exe", binary_name));
            if is_valid_binary(&p) {
                return Ok(p);
            }
        }
    }

    Err(format!(
        "Could not find a valid '{}' binary. Please ensure it is installed on your system or bundled with the app.",
        binary_name
    ))
}

fn current_target_triple() -> &'static str {
    #[cfg(all(target_os = "windows", target_arch = "x86_64"))]
    {
        "x86_64-pc-windows-msvc"
    }
    #[cfg(all(target_os = "linux", target_arch = "x86_64"))]
    {
        "x86_64-unknown-linux-gnu"
    }
    #[cfg(all(target_os = "macos", target_arch = "aarch64"))]
    {
        "aarch64-apple-darwin"
    }
    #[cfg(all(target_os = "macos", target_arch = "x86_64"))]
    {
        "x86_64-apple-darwin"
    }
    #[cfg(not(any(
        all(target_os = "windows", target_arch = "x86_64"),
        all(target_os = "linux", target_arch = "x86_64"),
        all(target_os = "macos", target_arch = "aarch64"),
        all(target_os = "macos", target_arch = "x86_64")
    )))]
    {
        "unknown"
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_new_command_creation() {
        let mut cmd = new_command("echo");
        cmd.arg("hello");
        if let Ok(output) = cmd.output() {
            assert!(output.status.success());
        }
    }

    #[tokio::test]
    async fn test_new_async_command_creation() {
        let mut cmd = new_async_command("echo");
        cmd.arg("hello");
        if let Ok(output) = cmd.output().await {
            assert!(output.status.success());
        }
    }
}
