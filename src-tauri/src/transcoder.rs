use crate::binaries::{new_async_command, resolve_binary};
use crate::bitrate::{build_encoder_args, calculate_bitrate_profile, CropMode};
use crate::hardware::detect_hardware;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::OnceLock;
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::sync::Notify;

static CANCEL_REQUESTED: AtomicBool = AtomicBool::new(false);
static CANCEL_NOTIFY: OnceLock<Notify> = OnceLock::new();

fn cancel_notifier() -> &'static Notify {
    CANCEL_NOTIFY.get_or_init(Notify::new)
}

pub fn request_cancel_transcode() {
    CANCEL_REQUESTED.store(true, Ordering::SeqCst);
    cancel_notifier().notify_waiters();
}

pub fn is_cancel_requested() -> bool {
    CANCEL_REQUESTED.load(Ordering::SeqCst)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TranscodeRequest {
    pub input_path: String,
    pub start_time: f64,
    pub end_time: f64,
    pub target_mb: f64,
    pub output_path: String,
    pub codec_choice: String,
    pub crop_mode: CropMode,
    pub source_width: u32,
    pub source_height: u32,
    pub source_fps: f64,
    #[serde(default)]
    pub extra_quality: bool,
    #[serde(default)]
    pub is_lossless: bool,
    #[serde(default)]
    pub mute_audio: bool,
    #[serde(default)]
    pub selected_audio_track_indices: Vec<usize>,
    #[serde(default)]
    pub source_bitrate_kbps: Option<u32>,
    #[serde(default)]
    pub source_duration_seconds: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TranscodeProgress {
    pub percent: f64,
    pub status: String,
    pub current_pass: u32,
    pub total_passes: u32,
    #[serde(default)]
    pub eta_seconds: Option<f64>,
    #[serde(default)]
    pub speed: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TranscodeResult {
    pub output_path: String,
    pub final_size_bytes: u64,
    pub used_fallback: bool,
    pub duration_seconds: f64,
}

pub async fn run_transcode(app: AppHandle, req: TranscodeRequest) -> Result<TranscodeResult, String> {
    CANCEL_REQUESTED.store(false, Ordering::SeqCst);

    let duration = (req.end_time - req.start_time).max(0.5);
    let ffmpeg_bin = resolve_binary(&app, "ffmpeg")?;

    // Determine actual codec
    let hw_info = detect_hardware();
    let selected_codec = if req.codec_choice == "auto" {
        hw_info.recommended_encoder.clone()
    } else {
        req.codec_choice.clone()
    };

    let is_vaapi = selected_codec == "h264_vaapi";

    // Normalize path components so Windows doesn't get mixed '/' and '\' separators
    let output_path: PathBuf = Path::new(&req.output_path).components().collect();
    let normalized_output_str = output_path.to_string_lossy().to_string();
    if let Some(parent) = output_path.parent() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|e| format!("Could not create output directory: {}", e))?;
    }

    // Fast-path: Lossless stream copy without re-encoding
    if req.is_lossless {
        let _ = app.emit("encode-progress", TranscodeProgress {
            percent: 15.0,
            status: "Lossless Cut: stream-copying video & audio...".to_string(),
            current_pass: 1,
            total_passes: 1,
            eta_seconds: Some(0.5),
            speed: None,
        });

        let mut cmd = new_async_command(&ffmpeg_bin);
        cmd.arg("-y")
            .arg("-ss").arg(format!("{:.3}", req.start_time))
            .arg("-i").arg(&req.input_path)
            .arg("-t").arg(format!("{:.3}", duration));

        if req.mute_audio {
            cmd.arg("-map").arg("0:v:0")
                .arg("-c:v").arg("copy")
                .arg("-an");
        } else if req.selected_audio_track_indices.len() == 1 {
            cmd.arg("-map").arg("0:v:0")
                .arg("-map").arg(format!("0:a:{}", req.selected_audio_track_indices[0]))
                .arg("-c").arg("copy");
        } else {
            cmd.arg("-c").arg("copy");
        }

        cmd.arg("-avoid_negative_ts").arg("make_zero")
            .arg("-movflags").arg("+faststart")
            .arg(&normalized_output_str)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());

        let output = cmd.output().await.map_err(|e| format!("Failed to run lossless cut: {}", e))?;
        if !output.status.success() {
            // Fallback: if audio codec is incompatible with MP4 container (e.g. PCM/Opus/Vorbis from MKV/AVI/MOV),
            // copy video stream losslessly and transcode audio to AAC
            if !req.mute_audio && !is_cancel_requested() {
                let mut retry_cmd = new_async_command(&ffmpeg_bin);
                retry_cmd.arg("-y")
                    .arg("-ss").arg(format!("{:.3}", req.start_time))
                    .arg("-i").arg(&req.input_path)
                    .arg("-t").arg(format!("{:.3}", duration));
                if req.selected_audio_track_indices.len() == 1 {
                    retry_cmd.arg("-map").arg("0:v:0")
                        .arg("-map").arg(format!("0:a:{}", req.selected_audio_track_indices[0]));
                }
                retry_cmd.arg("-c:v").arg("copy")
                    .arg("-c:a").arg("aac")
                    .arg("-b:a").arg("192k")
                    .arg("-avoid_negative_ts").arg("make_zero")
                    .arg("-movflags").arg("+faststart")
                    .arg(&normalized_output_str)
                    .stdout(Stdio::piped())
                    .stderr(Stdio::piped());
                let retry_out = retry_cmd.output().await.map_err(|e| format!("Failed to run lossless cut fallback: {}", e))?;
                if !retry_out.status.success() {
                    let err_text = String::from_utf8_lossy(&retry_out.stderr);
                    return Err(format!("Lossless cut failed: {}", err_text));
                }
            } else {
                let err_text = String::from_utf8_lossy(&output.stderr);
                return Err(format!("Lossless cut failed: {}", err_text));
            }
        }

        let final_size = std::fs::metadata(&output_path)
            .map(|m| m.len())
            .unwrap_or(0);

        let _ = app.emit("encode-progress", TranscodeProgress {
            percent: 100.0,
            status: "Lossless cut completed!".to_string(),
            current_pass: 1,
            total_passes: 1,
            eta_seconds: Some(0.0),
            speed: None,
        });

        return Ok(TranscodeResult {
            output_path: normalized_output_str,
            final_size_bytes: final_size,
            used_fallback: false,
            duration_seconds: duration,
        });
    }

    // Determine source file size and duration constraints to prevent file bloat
    let source_file_size_bytes = std::fs::metadata(&req.input_path)
        .map(|m| m.len())
        .unwrap_or(0);
    let total_source_dur = req.source_duration_seconds.unwrap_or(duration);

    // Calculate the proportional source size of this clip
    let source_clip_ratio = if total_source_dur > 0.0 {
        (duration / total_source_dur).min(1.0)
    } else {
        1.0
    };
    let source_clip_bytes = if source_file_size_bytes > 0 {
        (source_file_size_bytes as f64 * source_clip_ratio) as u64
    } else {
        0
    };
    let source_clip_mb = source_clip_bytes as f64 / (1024.0 * 1024.0);

    // Source bitrate fallback if not explicitly provided
    let fallback_source_bitrate = if total_source_dur > 0.0 && source_file_size_bytes > 0 {
        Some(((source_file_size_bytes as f64 * 8.0) / (total_source_dur * 1000.0)).round() as u32)
    } else {
        None
    };
    let source_video_bitrate_kbps = req.source_bitrate_kbps.or(fallback_source_bitrate);

    // Clamp effective target MB so the output never exceeds the source clip's size
    let effective_target_mb = if source_clip_mb > 0.0 {
        req.target_mb.min(source_clip_mb)
    } else {
        req.target_mb
    };

    let target_ceiling_bytes = (effective_target_mb * 1024.0 * 1024.0) as u64;

    // If extra_quality is requested, jump directly to precision 2-pass libx264 with high-efficiency preset
    if req.extra_quality {
        let _ = app.emit("encode-progress", TranscodeProgress {
            percent: 0.0,
            status: "Extra Quality mode: running precision 2-pass libx264 (pass 1/2)...".to_string(),
            current_pass: 1,
            total_passes: 2,
            eta_seconds: None,
            speed: None,
        });

        let fallback_profile = calculate_bitrate_profile(
            duration,
            effective_target_mb * 0.95,
            req.source_width,
            req.source_height,
            req.source_fps,
            &req.crop_mode,
            source_video_bitrate_kbps,
        );

        let null_device = if cfg!(windows) { "NUL" } else { "/dev/null" };
        let passlog_prefix = std::env::temp_dir().join(format!("gamedrop_pass_{}", std::process::id()));

        // Pass 1
        let mut pass1_args: Vec<String> = vec![
            "-y".to_string(),
            "-ss".to_string(),
            format!("{:.3}", req.start_time),
            "-to".to_string(),
            format!("{:.3}", req.end_time),
            "-i".to_string(),
            req.input_path.clone(),
        ];
        if let Some(vf) = &fallback_profile.vf_filter {
            pass1_args.push("-vf".to_string());
            pass1_args.push(vf.clone());
        }
        pass1_args.extend([
            "-c:v".to_string(), "libx264".to_string(),
            "-preset".to_string(), "medium".to_string(),
            "-b:v".to_string(), format!("{}k", fallback_profile.target_video_bitrate_kbps),
            "-pass".to_string(), "1".to_string(),
            "-passlogfile".to_string(), passlog_prefix.to_string_lossy().to_string(),
            "-an".to_string(),
            "-f".to_string(), "null".to_string(),
            "-progress".to_string(), "pipe:1".to_string(),
            null_device.to_string(),
        ]);

        if let Err(e) = execute_ffmpeg_with_progress(&app, &ffmpeg_bin, &pass1_args, duration, 1, 2).await {
            clean_passlogs(&passlog_prefix);
            let _ = std::fs::remove_file(&output_path);
            return Err(e);
        }

        // Pass 2
        let mut pass2_args: Vec<String> = vec![
            "-y".to_string(),
            "-ss".to_string(),
            format!("{:.3}", req.start_time),
            "-to".to_string(),
            format!("{:.3}", req.end_time),
            "-i".to_string(),
            req.input_path.clone(),
        ];
        if let Some(vf) = &fallback_profile.vf_filter {
            pass2_args.push("-vf".to_string());
            pass2_args.push(vf.clone());
        }
        if req.mute_audio {
            pass2_args.extend([
                "-map".to_string(), "0:v:0".to_string(),
                "-c:v".to_string(), "libx264".to_string(),
                "-preset".to_string(), "medium".to_string(),
                "-b:v".to_string(), format!("{}k", fallback_profile.target_video_bitrate_kbps),
                "-pass".to_string(), "2".to_string(),
                "-passlogfile".to_string(), passlog_prefix.to_string_lossy().to_string(),
                "-an".to_string(),
                "-movflags".to_string(), "+faststart".to_string(),
                "-progress".to_string(), "pipe:1".to_string(),
                output_path.to_string_lossy().to_string(),
            ]);
        } else {
            if req.selected_audio_track_indices.len() == 1 {
                pass2_args.extend([
                    "-map".to_string(), "0:v:0".to_string(),
                    "-map".to_string(), format!("0:a:{}", req.selected_audio_track_indices[0]),
                ]);
            }
            pass2_args.extend([
                "-c:v".to_string(), "libx264".to_string(),
                "-preset".to_string(), "medium".to_string(),
                "-b:v".to_string(), format!("{}k", fallback_profile.target_video_bitrate_kbps),
                "-pass".to_string(), "2".to_string(),
                "-passlogfile".to_string(), passlog_prefix.to_string_lossy().to_string(),
                "-c:a".to_string(), "aac".to_string(),
                "-b:a".to_string(), format!("{}k", fallback_profile.audio_bitrate_kbps),
                "-movflags".to_string(), "+faststart".to_string(),
                "-progress".to_string(), "pipe:1".to_string(),
                output_path.to_string_lossy().to_string(),
            ]);
        }

        let pass2_res = execute_ffmpeg_with_progress(&app, &ffmpeg_bin, &pass2_args, duration, 2, 2).await;
        clean_passlogs(&passlog_prefix);
        if let Err(e) = pass2_res {
            let _ = std::fs::remove_file(&output_path);
            return Err(e);
        }

        let final_size = std::fs::metadata(&output_path).map(|m| m.len()).unwrap_or(0);

        let _ = app.emit("encode-progress", TranscodeProgress {
            percent: 100.0,
            status: "Extra Quality encode complete!".to_string(),
            current_pass: 2,
            total_passes: 2,
            eta_seconds: Some(0.0),
            speed: None,
        });

        return Ok(TranscodeResult {
            output_path: output_path.to_string_lossy().to_string(),
            final_size_bytes: final_size,
            used_fallback: false,
            duration_seconds: duration,
        });
    }

    // 1. Calculate optimal bitrate profile
    let profile = calculate_bitrate_profile(
        duration,
        effective_target_mb,
        req.source_width,
        req.source_height,
        req.source_fps,
        &req.crop_mode,
        source_video_bitrate_kbps,
    );

    let mut args: Vec<String> = vec!["-y".to_string()];

    if is_vaapi {
        args.push("-init_hw_device".to_string());
        args.push("vaapi=va:/dev/dri/renderD128".to_string());
        args.push("-filter_hw_device".to_string());
        args.push("va".to_string());
    }

    args.extend([
        "-ss".to_string(),
        format!("{:.3}", req.start_time),
        "-to".to_string(),
        format!("{:.3}", req.end_time),
        "-i".to_string(),
        req.input_path.clone(),
    ]);

    if req.mute_audio {
        args.extend([
            "-map".to_string(), "0:v:0".to_string(),
        ]);
    } else if req.selected_audio_track_indices.len() == 1 {
        args.extend([
            "-map".to_string(), "0:v:0".to_string(),
            "-map".to_string(), format!("0:a:{}", req.selected_audio_track_indices[0]),
        ]);
    }

    let encoder_args = build_encoder_args(
        &selected_codec,
        profile.target_video_bitrate_kbps,
        profile.audio_bitrate_kbps,
        profile.vf_filter.as_deref(),
        is_vaapi,
        req.mute_audio,
    );
    args.extend(encoder_args);

    args.push("-progress".to_string());
    args.push("pipe:1".to_string());
    args.push(output_path.to_string_lossy().to_string());

    // Emit initial progress
    let _ = app.emit("encode-progress", TranscodeProgress {
        percent: 0.0,
        status: format!("Encoding with {}...", selected_codec),
        current_pass: 1,
        total_passes: 1,
        eta_seconds: None,
        speed: None,
    });

    // Run primary encode pass
    let run_res = execute_ffmpeg_with_progress(&app, &ffmpeg_bin, &args, duration, 1, 1).await;

    if is_cancel_requested() || matches!(run_res, Err(ref e) if e.contains("cancelled")) {
        let _ = std::fs::remove_file(&output_path);
        return Err("Encode cancelled by user".to_string());
    }
    
    // Check if primary pass succeeded or failed (e.g. unsupported hardware encoder)
    let primary_success = run_res.is_ok() && output_path.exists();

    let primary_size = if primary_success {
        std::fs::metadata(&output_path).map(|m| m.len()).unwrap_or(0)
    } else {
        0
    };

    // If primary pass succeeded AND file fits within limit
    if primary_success && primary_size > 0 && primary_size <= target_ceiling_bytes {
        let _ = app.emit("encode-progress", TranscodeProgress {
            percent: 100.0,
            status: "Encoding complete!".to_string(),
            current_pass: 1,
            total_passes: 1,
            eta_seconds: Some(0.0),
            speed: None,
        });

        return Ok(TranscodeResult {
            output_path: output_path.to_string_lossy().to_string(),
            final_size_bytes: primary_size,
            used_fallback: false,
            duration_seconds: duration,
        });
    }

    // 2. Fail-Safe 2-Pass Software Fallback (libx264)
    // Runs if hardware encoder failed OR if hardware encoder exceeded the target file size!
    let fallback_reason = if let Err(ref err) = run_res {
        format!("Hardware encoder '{}' failed: {}", selected_codec, err)
    } else {
        format!(
            "Target size exceeded ({:.2}MB > {:.2}MB limit)",
            primary_size as f64 / (1024.0 * 1024.0),
            effective_target_mb
        )
    };

    let _ = app.emit("encode-progress", TranscodeProgress {
        percent: 0.0,
        status: format!("{}. Executing precision 2-pass libx264...", fallback_reason),
        current_pass: 1,
        total_passes: 2,
        eta_seconds: None,
        speed: None,
    });

    let fallback_profile = calculate_bitrate_profile(
        duration,
        effective_target_mb * 0.92, // tighter safety margin to guarantee <= target
        req.source_width,
        req.source_height,
        req.source_fps,
        &req.crop_mode,
        source_video_bitrate_kbps,
    );

    let null_device = if cfg!(windows) { "NUL" } else { "/dev/null" };
    let passlog_prefix = std::env::temp_dir().join(format!("gamedrop_pass_{}", std::process::id()));

    // Pass 1
    let mut pass1_args: Vec<String> = vec![
        "-y".to_string(),
        "-ss".to_string(),
        format!("{:.3}", req.start_time),
        "-to".to_string(),
        format!("{:.3}", req.end_time),
        "-i".to_string(),
        req.input_path.clone(),
    ];
    if let Some(vf) = &fallback_profile.vf_filter {
        pass1_args.push("-vf".to_string());
        pass1_args.push(vf.clone());
    }
    pass1_args.extend([
        "-c:v".to_string(), "libx264".to_string(),
        "-b:v".to_string(), format!("{}k", fallback_profile.target_video_bitrate_kbps),
        "-pass".to_string(), "1".to_string(),
        "-passlogfile".to_string(), passlog_prefix.to_string_lossy().to_string(),
        "-an".to_string(),
        "-f".to_string(), "null".to_string(),
        "-progress".to_string(), "pipe:1".to_string(),
        null_device.to_string(),
    ]);

    if let Err(e) = execute_ffmpeg_with_progress(&app, &ffmpeg_bin, &pass1_args, duration, 1, 2).await {
        clean_passlogs(&passlog_prefix);
        let _ = std::fs::remove_file(&output_path);
        return Err(e);
    }

    // Pass 2
    let mut pass2_args: Vec<String> = vec![
        "-y".to_string(),
        "-ss".to_string(),
        format!("{:.3}", req.start_time),
        "-to".to_string(),
        format!("{:.3}", req.end_time),
        "-i".to_string(),
        req.input_path.clone(),
    ];
    if let Some(vf) = &fallback_profile.vf_filter {
        pass2_args.push("-vf".to_string());
        pass2_args.push(vf.clone());
    }
    if req.mute_audio {
        pass2_args.extend([
            "-map".to_string(), "0:v:0".to_string(),
            "-c:v".to_string(), "libx264".to_string(),
            "-b:v".to_string(), format!("{}k", fallback_profile.target_video_bitrate_kbps),
            "-pass".to_string(), "2".to_string(),
            "-passlogfile".to_string(), passlog_prefix.to_string_lossy().to_string(),
            "-an".to_string(),
            "-movflags".to_string(), "+faststart".to_string(),
            "-progress".to_string(), "pipe:1".to_string(),
            output_path.to_string_lossy().to_string(),
        ]);
    } else {
        if req.selected_audio_track_indices.len() == 1 {
            pass2_args.extend([
                "-map".to_string(), "0:v:0".to_string(),
                "-map".to_string(), format!("0:a:{}", req.selected_audio_track_indices[0]),
            ]);
        }
        pass2_args.extend([
            "-c:v".to_string(), "libx264".to_string(),
            "-b:v".to_string(), format!("{}k", fallback_profile.target_video_bitrate_kbps),
            "-pass".to_string(), "2".to_string(),
            "-passlogfile".to_string(), passlog_prefix.to_string_lossy().to_string(),
            "-c:a".to_string(), "aac".to_string(),
            "-b:a".to_string(), format!("{}k", fallback_profile.audio_bitrate_kbps),
            "-movflags".to_string(), "+faststart".to_string(),
            "-progress".to_string(), "pipe:1".to_string(),
            output_path.to_string_lossy().to_string(),
        ]);
    }

    let pass2_res = execute_ffmpeg_with_progress(&app, &ffmpeg_bin, &pass2_args, duration, 2, 2).await;
    clean_passlogs(&passlog_prefix);
    if let Err(e) = pass2_res {
        let _ = std::fs::remove_file(&output_path);
        return Err(e);
    }

    let final_size = std::fs::metadata(&output_path).map(|m| m.len()).unwrap_or(0);

    let _ = app.emit("encode-progress", TranscodeProgress {
        percent: 100.0,
        status: "Precision encode finished!".to_string(),
        current_pass: 2,
        total_passes: 2,
        eta_seconds: Some(0.0),
        speed: None,
    });

    Ok(TranscodeResult {
        output_path: output_path.to_string_lossy().to_string(),
        final_size_bytes: final_size,
        used_fallback: true,
        duration_seconds: duration,
    })
}

async fn execute_ffmpeg_with_progress(
    app: &AppHandle,
    ffmpeg_bin: &Path,
    args: &[String],
    total_duration: f64,
    current_pass: u32,
    total_passes: u32,
) -> Result<(), String> {
    if is_cancel_requested() {
        return Err("Encode cancelled by user".to_string());
    }

    let mut cmd = new_async_command(ffmpeg_bin);
    cmd.args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .env("LIBVA_MESSAGING_LEVEL", "2")
        .env("LIBVA_DRIVERS_PATH", "/usr/lib/dri");

    if let Some(driver) = crate::hardware::detect_vaapi_driver() {
        cmd.env("LIBVA_DRIVER_NAME", driver);
    }

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Failed to spawn ffmpeg: {}", e))?;

    let stdout = child.stdout.take().ok_or("Failed to open ffmpeg stdout")?;
    let stderr = child.stderr.take().ok_or("Failed to open ffmpeg stderr")?;

    let stderr_task = tokio::spawn(async move {
        let mut err_reader = BufReader::new(stderr).lines();
        let mut lines: Vec<String> = Vec::new();
        while let Ok(Some(line)) = err_reader.next_line().await {
            let trimmed = line.trim();
            // Ignore repetitive FFmpeg version and compiler configuration banner lines
            if trimmed.starts_with("ffmpeg version")
                || trimmed.starts_with("built with")
                || trimmed.starts_with("configuration:")
                || trimmed.starts_with("libav")
                || trimmed.starts_with("libsw")
            {
                continue;
            }
            if !trimmed.is_empty() {
                lines.push(trimmed.to_string());
                if lines.len() > 25 {
                    lines.remove(0);
                }
            }
        }
        lines.join(" | ")
    });

    let start_instant = std::time::Instant::now();
    let mut reader = BufReader::new(stdout).lines();
    let mut current_speed: Option<String> = None;

    loop {
        tokio::select! {
            _ = cancel_notifier().notified() => {
                let _ = child.kill().await;
                let _ = child.wait().await;
                return Err("Encode cancelled by user".to_string());
            }
            line_res = reader.next_line() => {
                if is_cancel_requested() {
                    let _ = child.kill().await;
                    let _ = child.wait().await;
                    return Err("Encode cancelled by user".to_string());
                }
                let line = match line_res {
                    Ok(Some(l)) => l,
                    _ => break,
                };

                if let Some(speed_str) = line.strip_prefix("speed=") {
                    let speed = speed_str.trim();
                    if speed != "N/A" && !speed.is_empty() {
                        current_speed = Some(speed.to_string());
                    }
                } else if let Some(time_str) = line.strip_prefix("out_time_us=") {
                    if let Ok(us) = time_str.trim().parse::<f64>() {
                        let current_sec = us / 1_000_000.0;
                        let pass_percent = ((current_sec / total_duration) * 100.0).clamp(0.0, 99.5);
                        let elapsed_secs = start_instant.elapsed().as_secs_f64();

                        let (eta_secs, eta_formatted) = if pass_percent > 3.0 && elapsed_secs > 0.4 {
                            let pass_est = elapsed_secs / (pass_percent / 100.0);
                            let pass_rem = (pass_est - elapsed_secs).max(0.0);
                            let rem = if total_passes == 2 && current_pass == 1 {
                                pass_rem + (pass_est * 1.2)
                            } else {
                                pass_rem
                            };

                            let formatted = if rem >= 60.0 {
                                format!("{}m {:02}s left", rem as u64 / 60, (rem as u64) % 60)
                            } else {
                                format!("{:.0}s left", rem.ceil())
                            };
                            (Some(rem), Some(formatted))
                        } else {
                            (None, None)
                        };

                        let display_percent = if total_passes == 2 {
                            if current_pass == 1 {
                                pass_percent * 0.45
                            } else {
                                45.0 + (pass_percent * 0.55)
                            }
                        } else {
                            pass_percent
                        };

                        let mut status_parts = Vec::new();
                        if total_passes > 1 {
                            status_parts.push(format!("Pass {}/{}", current_pass, total_passes));
                        }
                        status_parts.push(format!("{:.0}%", display_percent));
                        if let Some(eta_str) = &eta_formatted {
                            status_parts.push(eta_str.clone());
                        }
                        if let Some(spd) = &current_speed {
                            status_parts.push(format!("({})", spd));
                        }

                        let _ = app.emit("encode-progress", TranscodeProgress {
                            percent: display_percent,
                            status: format!("Processing {}", status_parts.join(" • ")),
                            current_pass,
                            total_passes,
                            eta_seconds: eta_secs,
                            speed: current_speed.clone(),
                        });
                    }
                } else if line.starts_with("progress=end") {
                    let _ = app.emit("encode-progress", TranscodeProgress {
                        percent: if current_pass == total_passes { 100.0 } else { 45.0 },
                        status: if current_pass == total_passes {
                            "Encode finished!".to_string()
                        } else {
                            format!("Pass {}/{} finished, starting next pass...", current_pass, total_passes)
                        },
                        current_pass,
                        total_passes,
                        eta_seconds: if current_pass == total_passes { Some(0.0) } else { None },
                        speed: current_speed.clone(),
                    });
                }
            }
        }
    }

    if is_cancel_requested() {
        let _ = child.kill().await;
        let _ = child.wait().await;
        return Err("Encode cancelled by user".to_string());
    }

    let status = child.wait().await.map_err(|e| e.to_string())?;
    let stderr_output = stderr_task.await.unwrap_or_default();

    if !status.success() {
        let msg = if !stderr_output.is_empty() {
            format!("(code {:?}): {}", status.code(), stderr_output)
        } else {
            format!("exited with code {:?}", status.code())
        };
        return Err(msg);
    }

    Ok(())
}

fn clean_passlogs(prefix: &Path) {
    let prefix_str = prefix.to_string_lossy().to_string();
    let parent = prefix.parent().unwrap_or(prefix);
    if let Ok(entries) = std::fs::read_dir(parent) {
        for entry in entries.flatten() {
            let path_str = entry.path().to_string_lossy().to_string();
            if path_str.starts_with(&prefix_str) {
                let _ = std::fs::remove_file(entry.path());
            }
        }
    }
}
