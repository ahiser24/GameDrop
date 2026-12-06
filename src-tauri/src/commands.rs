use crate::binaries::new_command;
use crate::discord::{upload_to_discord, verify_webhook, DiscordUploadRequest, UploadResult};
use crate::hardware::{detect_hardware, GpuInfo};
use crate::preview::{probe_video, VideoMetadata};
use crate::transcoder::{request_cancel_transcode, run_transcode, TranscodeRequest, TranscodeResult};
use std::path::{Path, PathBuf};
use tauri::AppHandle;

#[tauri::command]
pub async fn get_video_info(app: AppHandle, path: String) -> Result<VideoMetadata, String> {
    tokio::task::spawn_blocking(move || probe_video(&app, &path))
        .await
        .map_err(|e| format!("Probe task error: {}", e))?
}

#[tauri::command]
pub fn detect_hardware_info() -> GpuInfo {
    detect_hardware()
}

#[tauri::command]
pub async fn transcode_clip(app: AppHandle, req: TranscodeRequest) -> Result<TranscodeResult, String> {
    run_transcode(app, req).await
}

#[tauri::command]
pub fn cancel_transcode() {
    request_cancel_transcode();
}

#[tauri::command]
pub async fn post_to_discord(req: DiscordUploadRequest) -> Result<UploadResult, String> {
    upload_to_discord(req).await
}

#[tauri::command]
pub async fn test_webhook_connection(url: String) -> Result<bool, String> {
    verify_webhook(&url).await
}

#[tauri::command]
pub fn get_default_clips_dir() -> String {
    let home = std::env::var("HOME")
        .or_else(|_| std::env::var("USERPROFILE"))
        .unwrap_or_else(|_| ".".to_string());

    let videos_dir = PathBuf::from(&home).join("Videos").join("GameDrop");
    if !videos_dir.exists() {
        let _ = std::fs::create_dir_all(&videos_dir);
    }
    videos_dir.to_string_lossy().to_string()
}

pub fn normalize_dir_path(dir_str: &str) -> PathBuf {
    let clean = dir_str.trim();
    if clean.is_empty() {
        return PathBuf::from(get_default_clips_dir());
    }
    if clean.starts_with("file://") {
        if let Ok(url) = url::Url::parse(clean) {
            if let Ok(p) = url.to_file_path() {
                return p;
            }
        }
    }
    let stripped = clean.strip_prefix("file://localhost").unwrap_or(clean);
    let stripped = stripped.strip_prefix("file://").unwrap_or(stripped);
    let decoded = percent_encoding::percent_decode_str(stripped)
        .decode_utf8_lossy()
        .to_string();

    let decoded_trimmed = if cfg!(windows) && decoded.len() >= 3 {
        let bytes = decoded.as_bytes();
        if (bytes[0] == b'/' || bytes[0] == b'\\') && bytes[1].is_ascii_alphabetic() && bytes[2] == b':' {
            &decoded[1..]
        } else {
            &decoded
        }
    } else {
        &decoded
    };

    Path::new(decoded_trimmed).components().collect()
}

#[tauri::command]
pub fn resolve_unique_output_path(dir: String, base_name: String, extension: String) -> String {
    let clean_ext = extension.trim().trim_start_matches('.');
    let ext = if clean_ext.is_empty() { "mp4" } else { clean_ext };
    
    // Sanitize illegal filesystem characters across Windows/Linux/macOS while preserving spaces
    let sanitized = base_name
        .trim()
        .replace(['/', '\\', ':', '*', '?', '"', '<', '>', '|'], "_");
    let safe_base = if sanitized.is_empty() { "clip".to_string() } else { sanitized };

    let dir_path = normalize_dir_path(&dir);
    if !dir_path.exists() {
        let _ = std::fs::create_dir_all(&dir_path);
    }
    let mut candidate = dir_path.join(format!("{}.{}", safe_base, ext));
    
    let mut counter = 1;
    while candidate.exists() {
        candidate = dir_path.join(format!("{} ({}).{}", safe_base, counter, ext));
        counter += 1;
    }

    candidate.to_string_lossy().to_string()
}

#[tauri::command]
pub fn reveal_file_in_folder(path: String) -> Result<(), String> {
    let normalized = normalize_dir_path(&path);
    let p = normalized.as_path();
    let target = if p.is_file() {
        p.parent().unwrap_or(p)
    } else {
        p
    };

    if !target.exists() {
        return Err(format!("Directory does not exist: {}", target.display()));
    }

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        let win_path = p.to_string_lossy().replace('/', "\\");
        let win_path = win_path.strip_prefix(r"\\?\").unwrap_or(&win_path);
        if p.is_file() {
            let _ = std::process::Command::new("explorer.exe")
                .raw_arg(format!("/select,\"{}\"", win_path))
                .spawn()
                .map_err(|e| e.to_string())?;
        } else {
            let win_target = target.to_string_lossy().replace('/', "\\");
            let win_target = win_target.strip_prefix(r"\\?\").unwrap_or(&win_target);
            let _ = std::process::Command::new("explorer.exe")
                .arg(win_target)
                .spawn()
                .map_err(|e| e.to_string())?;
        }
        return Ok(());
    }

    #[cfg(target_os = "linux")]
    {
        if p.is_file() {
            // 1. Try freedesktop FileManager1 D-Bus interface (supported by KDE Dolphin on Steam Deck/CachyOS, GNOME Files, Thunar, etc.)
            // This opens the parent folder and highlights the encoded video file.
            if let Ok(file_url) = url::Url::from_file_path(p) {
                let uri_arg = format!("array:string:{}", file_url.as_str());
                let dbus_ok = new_command("dbus-send")
                    .args([
                        "--session",
                        "--print-reply",
                        "--dest=org.freedesktop.FileManager1",
                        "--type=method_call",
                        "/org/freedesktop/FileManager1",
                        "org.freedesktop.FileManager1.ShowItems",
                        &uri_arg,
                        "string:",
                    ])
                    .stdout(std::process::Stdio::null())
                    .stderr(std::process::Stdio::null())
                    .status()
                    .map(|s| s.success())
                    .unwrap_or(false);

                if dbus_ok {
                    return Ok(());
                }
            }

            // 2. Fallback for KDE / Steam Deck if D-Bus service wasn't reachable: dolphin --select
            if which::which("dolphin").is_ok() {
                if new_command("dolphin")
                    .arg("--select")
                    .arg(p)
                    .spawn()
                    .is_ok()
                {
                    return Ok(());
                }
            }
        }

        // 3. Universal Linux fallback: xdg-open on the target directory (with AppImage env vars stripped via new_command)
        let _ = new_command("xdg-open")
            .arg(target)
            .spawn()
            .map_err(|e| e.to_string())?;
        return Ok(());
    }

    #[cfg(target_os = "macos")]
    {
        if p.is_file() {
            let _ = std::process::Command::new("open")
                .arg("-R")
                .arg(p)
                .spawn()
                .map_err(|e| e.to_string())?;
        } else {
            let _ = std::process::Command::new("open")
                .arg(target)
                .spawn()
                .map_err(|e| e.to_string())?;
        }
        return Ok(());
    }

    #[allow(unreachable_code)]
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_resolve_unique_output_path() {
        let temp_dir = std::env::temp_dir();
        let dir_str = temp_dir.to_string_lossy().to_string();
        let base = format!("gamedrop_test_naming_{}", std::process::id());
        
        let path1 = resolve_unique_output_path(dir_str.clone(), base.clone(), "mp4".to_string());
        assert!(path1.ends_with(&format!("{}.mp4", base)));

        // Create the file to trigger collision
        std::fs::write(&path1, b"test").unwrap();

        let path2 = resolve_unique_output_path(dir_str.clone(), base.clone(), "mp4".to_string());
        assert!(path2.ends_with(&format!("{} (1).mp4", base)));

        // Create the collision file to trigger second increment
        std::fs::write(&path2, b"test").unwrap();

        let path3 = resolve_unique_output_path(dir_str.clone(), base.clone(), "mp4".to_string());
        assert!(path3.ends_with(&format!("{} (2).mp4", base)));

        // Clean up
        let _ = std::fs::remove_file(path1);
        let _ = std::fs::remove_file(path2);
    }

    #[test]
    fn test_normalize_dir_path_uri_and_spaces() {
        let p = normalize_dir_path("file:///home/deck/My%20Clips");
        assert!(p.to_string_lossy().ends_with("My Clips"));
    }
}

