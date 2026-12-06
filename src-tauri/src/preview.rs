use crate::binaries::{new_command, resolve_binary};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use tauri::AppHandle;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AudioTrackInfo {
    pub index: usize,
    pub stream_index: usize,
    pub codec_name: String,
    pub channels: u32,
    pub channel_layout: Option<String>,
    pub language: Option<String>,
    pub title: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VideoMetadata {
    pub file_path: String,
    pub preview_path: String,
    pub file_name: String,
    pub file_size_bytes: u64,
    pub duration_seconds: f64,
    pub width: u32,
    pub height: u32,
    pub fps: f64,
    pub video_codec: String,
    pub audio_codec: Option<String>,
    pub is_remuxed: bool,
    #[serde(default)]
    pub bitrate_kbps: Option<u32>,
    #[serde(default)]
    pub audio_tracks: Vec<AudioTrackInfo>,
}

#[derive(Deserialize)]
struct FfprobeOutput {
    streams: Option<Vec<FfprobeStream>>,
    format: Option<FfprobeFormat>,
}

#[derive(Deserialize)]
struct FfprobeStream {
    index: Option<usize>,
    codec_type: Option<String>,
    codec_name: Option<String>,
    channels: Option<u32>,
    channel_layout: Option<String>,
    width: Option<u32>,
    height: Option<u32>,
    r_frame_rate: Option<String>,
    duration: Option<String>,
    bit_rate: Option<String>,
    pix_fmt: Option<String>,
    tags: Option<serde_json::Value>,
}

#[derive(Deserialize)]
struct FfprobeFormat {
    duration: Option<String>,
    bit_rate: Option<String>,
    #[allow(dead_code)]
    size: Option<String>,
}

/// Supported video extensions for direct playback (no remux).
const SUPPORTED_EXTENSIONS: &[&str] = &["mp4", "avi", "mkv", "mov"];

pub fn normalize_video_path(path_str: &str) -> PathBuf {
    let clean = path_str.trim();

    // 1. If it's a file:// URL, parse it using url crate
    if clean.starts_with("file://") {
        if let Ok(url) = url::Url::parse(clean) {
            if let Ok(file_path) = url.to_file_path() {
                if file_path.exists() {
                    return file_path;
                }
            }
        }
    }

    // Strip file:// prefix manually if needed
    let stripped = clean.strip_prefix("file://localhost").unwrap_or(clean);
    let stripped = stripped.strip_prefix("file://").unwrap_or(stripped);

    // 2. Decode percent-encoding (e.g. %20 -> space)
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

    let p = PathBuf::from(&decoded_trimmed);
    if p.exists() {
        return p;
    }

    let raw_stripped = if cfg!(windows) && stripped.len() >= 3 {
        let bytes = stripped.as_bytes();
        if (bytes[0] == b'/' || bytes[0] == b'\\') && bytes[1].is_ascii_alphabetic() && bytes[2] == b':' {
            &stripped[1..]
        } else {
            stripped
        }
    } else {
        stripped
    };

    let raw_p = PathBuf::from(raw_stripped);
    if raw_p.exists() {
        return raw_p;
    }

    // 3. Fallback: bare filename — search common video directories
    let file_name = p
        .file_name()
        .map(|f| f.to_string_lossy().to_string())
        .unwrap_or(decoded);
    let home = std::env::var("HOME")
        .or_else(|_| std::env::var("USERPROFILE"))
        .unwrap_or_default();
    if !home.is_empty() {
        let home_path = Path::new(&home);
        for dir in ["Videos", "Downloads", "Desktop", "Videos/GameDrop"] {
            let candidate = home_path.join(dir).join(&file_name);
            if candidate.exists() {
                return candidate;
            }
        }
    }

    p
}

pub fn probe_video(app: &AppHandle, file_path_str: &str) -> Result<VideoMetadata, String> {
    let input_path = normalize_video_path(file_path_str);
    if !input_path.exists() {
        return Err(format!("File does not exist: {}", file_path_str));
    }

    // Reject unsupported formats early with a clear error
    let ext = input_path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();

    if !SUPPORTED_EXTENSIONS.contains(&ext.as_str()) {
        return Err(format!(
            "Unsupported file type '.{}'. Accepted formats: {}",
            ext,
            SUPPORTED_EXTENSIONS
                .iter()
                .map(|e| e.to_uppercase())
                .collect::<Vec<_>>()
                .join(", ")
        ));
    }

    let canonical_path_str = input_path.to_string_lossy().to_string();
    let ffprobe_bin = resolve_binary(app, "ffprobe")?;
    let file_size_bytes = std::fs::metadata(&input_path)
        .map(|m| m.len())
        .unwrap_or(0);

    let output = new_command(&ffprobe_bin)
        .args([
            "-v",
            "error",
            "-print_format",
            "json",
            "-show_format",
            "-show_streams",
            &canonical_path_str,
        ])
        .output()
        .map_err(|e| format!("Failed to execute ffprobe: {}", e))?;

    if !output.status.success() {
        let err_text = String::from_utf8_lossy(&output.stderr);
        let detail = if err_text.trim().is_empty() {
            "ffprobe failed to analyze video file (unsupported format or corrupted file)"
                .to_string()
        } else {
            format!("ffprobe error: {}", err_text.trim())
        };
        return Err(detail);
    }

    let parsed: FfprobeOutput = serde_json::from_slice(&output.stdout)
        .map_err(|e| format!("Failed to parse ffprobe JSON output: {}", e))?;

    let mut width = 0u32;
    let mut height = 0u32;
    let mut fps = 60.0;
    let mut video_codec = "unknown".to_string();
    let mut audio_codec: Option<String> = None;
    let mut stream_duration: Option<f64> = None;
    let mut video_bitrate_kbps: Option<u32> = None;
    let mut rotation = 0;
    let mut pix_fmt = "yuv420p".to_string();
    let mut audio_tracks = Vec::new();
    let mut audio_stream_counter = 0;

    if let Some(streams) = parsed.streams {
        for s in streams {
            if s.codec_type.as_deref() == Some("video") && width == 0 {
                width = s.width.unwrap_or(1920);
                height = s.height.unwrap_or(1080);
                video_codec = s.codec_name.unwrap_or_else(|| "h264".to_string());

                if let Some(br_str) = &s.bit_rate {
                    if let Ok(br) = br_str.parse::<u64>() {
                        if br > 0 {
                            video_bitrate_kbps = Some((br / 1000) as u32);
                        }
                    }
                }

                if let Some(pf) = s.pix_fmt {
                    pix_fmt = pf;
                }

                if let Some(rate_str) = s.r_frame_rate {
                    if let Some((num, den)) = rate_str.split_once('/') {
                        if let (Ok(n), Ok(d)) = (num.parse::<f64>(), den.parse::<f64>()) {
                            if d > 0.0 {
                                fps = (n / d).round();
                            }
                        }
                    }
                }

                if let Some(d_str) = s.duration {
                    stream_duration = d_str.parse::<f64>().ok();
                }

                if let Some(tags) = s.tags {
                    if let Some(rot) = tags.get("rotate").and_then(|v| v.as_str()) {
                        rotation = rot.parse::<i32>().unwrap_or(0);
                    }
                }
            } else if s.codec_type.as_deref() == Some("audio") {
                if audio_codec.is_none() {
                    audio_codec = s.codec_name.clone();
                }

                let stream_idx = s.index.unwrap_or(audio_stream_counter);
                let title = s.tags.as_ref().and_then(|t| {
                    t.get("title")
                        .or_else(|| t.get("name"))
                        .or_else(|| t.get("handler_name"))
                        .and_then(|v| v.as_str())
                        .map(|st| st.to_string())
                });
                let language = s.tags.as_ref().and_then(|t| {
                    t.get("language")
                        .and_then(|v| v.as_str())
                        .map(|st| st.to_string())
                });

                audio_tracks.push(AudioTrackInfo {
                    index: audio_stream_counter,
                    stream_index: stream_idx,
                    codec_name: s.codec_name.unwrap_or_else(|| "aac".to_string()),
                    channels: s.channels.unwrap_or(2),
                    channel_layout: s.channel_layout,
                    language,
                    title,
                });
                audio_stream_counter += 1;
            }
        }
    }

    // Handle rotation metadata (portrait videos)
    if rotation == 90 || rotation == 270 || rotation == -90 || rotation == -270 {
        std::mem::swap(&mut width, &mut height);
    }

    let duration_seconds = stream_duration.unwrap_or_else(|| {
        parsed
            .format
            .as_ref()
            .and_then(|f| f.duration.as_ref())
            .and_then(|d| d.parse::<f64>().ok())
            .unwrap_or(0.0)
    });

    let total_bitrate_kbps = parsed
        .format
        .as_ref()
        .and_then(|f| f.bit_rate.as_ref())
        .and_then(|br| br.parse::<u64>().ok())
        .map(|br| (br / 1000) as u32)
        .or_else(|| {
            if duration_seconds > 0.0 && file_size_bytes > 0 {
                Some(((file_size_bytes as f64 * 8.0) / (duration_seconds * 1000.0)).round() as u32)
            } else {
                None
            }
        });

    let bitrate_kbps = video_bitrate_kbps.or_else(|| {
        total_bitrate_kbps.map(|tb| tb.saturating_sub(128).max(crate::bitrate::MIN_VIDEO_BITRATE_KBPS))
    });

    let file_name = input_path
        .file_name()
        .map(|f| f.to_string_lossy().to_string())
        .unwrap_or_else(|| "clip.mp4".to_string());

    let mut preview_path_str = canonical_path_str.clone();
    let mut is_remuxed = false;

    // Generate web-safe proxy if the video container or codec is unsupported by WebView/WebKit
    let needs_proxy = ext != "mp4"
        || video_codec != "h264" 
        || pix_fmt != "yuv420p" 
        || width > 1920 
        || height > 1080 
        || fps > 61.0;

    if needs_proxy {
        if let Ok(ffmpeg_bin) = resolve_binary(app, "ffmpeg") {
            use std::hash::{Hash, Hasher};
            let mut hasher = std::collections::hash_map::DefaultHasher::new();
            canonical_path_str.hash(&mut hasher);
            file_size_bytes.hash(&mut hasher);
            let path_hash = hasher.finish();

            let tmp_dir = std::env::temp_dir();
            let safe_name = file_name.replace(|c: char| !c.is_ascii_alphanumeric(), "_");
            let proxy_path = tmp_dir.join(format!("gamedrop_proxy_{}_{:x}.mp4", safe_name, path_hash));
            
            // Check if a valid, complete proxy already exists
            let proxy_valid = if proxy_path.exists() {
                let proxy_size = std::fs::metadata(&proxy_path).map(|m| m.len()).unwrap_or(0);
                let proxy_mtime = std::fs::metadata(&proxy_path).and_then(|m| m.modified()).ok();
                let src_mtime = std::fs::metadata(&input_path).and_then(|m| m.modified()).ok();
                
                proxy_size > 1024 && match (src_mtime, proxy_mtime) {
                    (Some(src_t), Some(proxy_t)) => proxy_t >= src_t,
                    _ => true,
                }
            } else {
                false
            };

            if proxy_valid {
                preview_path_str = proxy_path.to_string_lossy().to_string();
                is_remuxed = true;
            } else {
                let temp_proxy_path = tmp_dir.join(format!(
                    "gamedrop_proxy_{}_{:x}_{}.tmp.mp4",
                    safe_name,
                    path_hash,
                    std::process::id()
                ));
                let status = new_command(&ffmpeg_bin)
                    .stdin(std::process::Stdio::null())
                    .stdout(std::process::Stdio::null())
                    .stderr(std::process::Stdio::null())
                    .args([
                        "-nostdin",
                        "-y",
                        "-i", &canonical_path_str,
                        "-vf", "scale=-2:'min(720,ih)',format=yuv420p",
                        "-color_range", "tv",
                        "-c:v", "libx264",
                        "-preset", "ultrafast",
                        "-tune", "fastdecode",
                        "-crf", "28",
                        "-c:a", "aac",
                        "-b:a", "128k",
                        "-movflags", "+faststart",
                        &temp_proxy_path.to_string_lossy().to_string(),
                    ])
                    .status();

                if let Ok(st) = status {
                    if st.success() {
                        if std::fs::rename(&temp_proxy_path, &proxy_path).is_ok() {
                            preview_path_str = proxy_path.to_string_lossy().to_string();
                            is_remuxed = true;
                        }
                    } else {
                        let _ = std::fs::remove_file(&temp_proxy_path);
                    }
                }
            }
        }
    }

    let port = crate::stream_server::get_server_port();
    let preview_url = if port > 0 {
        let encoded_path = percent_encoding::utf8_percent_encode(
            &preview_path_str,
            percent_encoding::NON_ALPHANUMERIC,
        ).to_string();
        format!("http://127.0.0.1:{}/video?path={}", port, encoded_path)
    } else {
        preview_path_str
    };

    Ok(VideoMetadata {
        file_path: canonical_path_str,
        preview_path: preview_url,
        file_name,
        file_size_bytes,
        duration_seconds,
        width,
        height,
        fps,
        video_codec,
        audio_codec,
        is_remuxed,
        bitrate_kbps,
        audio_tracks,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_normalize_video_path_file_uri() {
        let uri = "file:///home/ahiser/Videos/Hammers%20are%20OP_clip.mp4";
        let normalized = normalize_video_path(uri);
        assert_eq!(
            normalized,
            PathBuf::from("/home/ahiser/Videos/Hammers are OP_clip.mp4")
        );
    }

    #[test]
    fn test_normalize_testvideo() {
        let path = "/home/ahiser/Videos/testvideo.mp4";
        let normalized = normalize_video_path(path);
        assert_eq!(normalized, PathBuf::from(path));
    }

    #[test]
    fn test_supported_extensions() {
        for ext in SUPPORTED_EXTENSIONS {
            assert!(["mp4", "avi", "mkv", "mov"].contains(ext));
        }
    }
}
