use serde::{Deserialize, Serialize};

pub const DEFAULT_AUDIO_BITRATE_KBPS: u32 = 96;
pub const MIN_VIDEO_BITRATE_KBPS: u32 = 250;
pub const SAFETY_FACTOR: f64 = 0.95;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BitrateProfile {
    pub target_video_bitrate_kbps: u32,
    pub audio_bitrate_kbps: u32,
    pub target_fps: Option<u32>,
    pub scale_width: Option<u32>,
    pub scale_height: Option<u32>,
    pub vf_filter: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum CropMode {
    Original,
    Vertical9x16,
    Landscape16x9,
}

impl Default for CropMode {
    fn default() -> Self {
        CropMode::Original
    }
}

pub fn calculate_bitrate_profile(
    duration_seconds: f64,
    target_mb: f64,
    _source_width: u32,
    source_height: u32,
    source_fps: f64,
    crop_mode: &CropMode,
    max_video_bitrate_kbps: Option<u32>,
) -> BitrateProfile {
    let duration = if duration_seconds <= 0.0 { 1.0 } else { duration_seconds };
    
    // Total bit budget in kilobits (1 MB = 8192 kilobits)
    let total_budget_kbps = (target_mb * 8192.0 * SAFETY_FACTOR) / duration;
    let audio_kbps = if total_budget_kbps < 400.0 { 64 } else { DEFAULT_AUDIO_BITRATE_KBPS };
    
    let raw_video_kbps = (total_budget_kbps - audio_kbps as f64).round() as i32;
    let mut video_bitrate_kbps = raw_video_kbps.max(MIN_VIDEO_BITRATE_KBPS as i32) as u32;

    // Determine downscaling based on target budget constraints (before source capping)
    let mut target_fps: Option<u32> = None;
    let mut scale_height: Option<u32> = None;
    let scale_width: Option<u32> = None;

    if video_bitrate_kbps < 600 {
        scale_height = Some(480);
        if source_fps > 30.0 {
            target_fps = Some(30);
        }
    } else if video_bitrate_kbps < 1000 {
        if source_height > 720 {
            scale_height = Some(720);
        }
        if source_fps > 30.0 {
            target_fps = Some(30);
        }
    } else if video_bitrate_kbps < 1800 {
        if source_height > 720 {
            scale_height = Some(720);
        }
    }

    // Clamp video bitrate to source video bitrate if provided to avoid bit bloat
    if let Some(max_kbps) = max_video_bitrate_kbps {
        if max_kbps >= MIN_VIDEO_BITRATE_KBPS {
            video_bitrate_kbps = video_bitrate_kbps.min(max_kbps);
        }
    }

    // Build video filter (vf) chain
    let mut filters: Vec<String> = Vec::new();

    // 1. Crop filter
    match crop_mode {
        CropMode::Vertical9x16 => {
            filters.push("crop=ih*(9/16):ih".to_string());
        }
        CropMode::Landscape16x9 => {
            filters.push("crop=ih*(16/9):ih".to_string());
        }
        CropMode::Original => {}
    }

    // 2. Scale filter
    if let Some(sh) = scale_height {
        match crop_mode {
            CropMode::Vertical9x16 => {
                // For 9:16, width is constrained: e.g. 720x1280
                filters.push(format!("scale=-2:{}", sh * 16 / 9));
            }
            _ => {
                filters.push(format!("scale=-2:{}", sh));
            }
        }
    }

    // 3. FPS filter
    if let Some(fps) = target_fps {
        filters.push(format!("fps={}", fps));
    }

    let vf_filter = if filters.is_empty() {
        None
    } else {
        Some(filters.join(","))
    };

    BitrateProfile {
        target_video_bitrate_kbps: video_bitrate_kbps,
        audio_bitrate_kbps: audio_kbps,
        target_fps,
        scale_width,
        scale_height,
        vf_filter,
    }
}

/// Generates the FFmpeg command line arguments for the video pass
pub fn build_encoder_args(
    codec: &str,
    bitrate_kbps: u32,
    audio_kbps: u32,
    vf_filter: Option<&str>,
    is_vaapi: bool,
    mute_audio: bool,
) -> Vec<String> {
    let mut args: Vec<String> = Vec::new();

    if is_vaapi {
        let mut vf_chain = vf_filter.unwrap_or("").to_string();
        if !vf_chain.is_empty() {
            vf_chain.push(',');
        }
        vf_chain.push_str("format=nv12,hwupload");

        args.push("-vf".to_string());
        args.push(vf_chain);

        args.push("-c:v".to_string());
        args.push("h264_vaapi".to_string());
    } else {
        if let Some(vf) = vf_filter {
            args.push("-vf".to_string());
            args.push(vf.to_string());
        }

        args.push("-c:v".to_string());
        args.push(codec.to_string());

        if codec == "h264_nvenc" || codec == "h264_amf" {
            args.push("-rc".to_string());
            args.push("cbr".to_string());
        } else if codec == "libx264" {
            args.push("-preset".to_string());
            args.push("fast".to_string());
        }
    }

    // Bitrate & VBV ceiling controls
    args.push("-b:v".to_string());
    args.push(format!("{}k", bitrate_kbps));

    args.push("-maxrate".to_string());
    args.push(format!("{}k", bitrate_kbps));

    args.push("-bufsize".to_string());
    args.push(format!("{}k", bitrate_kbps * 2));

    // Audio encoding or mute
    if mute_audio {
        args.push("-an".to_string());
    } else {
        args.push("-c:a".to_string());
        args.push("aac".to_string());
        args.push("-b:a".to_string());
        args.push(format!("{}k", audio_kbps));
    }

    // Streaming faststart for web/Discord playback
    args.push("-movflags".to_string());
    args.push("+faststart".to_string());

    args
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_bitrate_calculation_under_target() {
        // 60-second clip targeting 10 MB
        let profile = calculate_bitrate_profile(60.0, 10.0, 1920, 1080, 60.0, &CropMode::Original, None);
        // Total budget = 10 * 8192 * 0.95 = 77824 kb / 60s = 1297 kbps total
        // Audio = 96 kbps -> Video should be ~1201 kbps
        assert!(profile.target_video_bitrate_kbps <= 1250);
        assert!(profile.target_video_bitrate_kbps >= 1150);
        // Under 1800 kbps, should downscale to 720p
        assert_eq!(profile.scale_height, Some(720));
    }

    #[test]
    fn test_short_clip_high_quality() {
        // 5-second clip targeting 10 MB
        let profile = calculate_bitrate_profile(5.0, 10.0, 1920, 1080, 60.0, &CropMode::Original, None);
        // Huge bitrate allowance, should not downscale
        assert!(profile.target_video_bitrate_kbps > 5000);
        assert_eq!(profile.scale_height, None);
    }

    #[test]
    fn test_crop_modes() {
        let v_profile = calculate_bitrate_profile(10.0, 10.0, 1920, 1080, 60.0, &CropMode::Vertical9x16, None);
        assert!(v_profile.vf_filter.unwrap().contains("crop=ih*(9/16):ih"));

        let uw_profile = calculate_bitrate_profile(10.0, 10.0, 2560, 1080, 60.0, &CropMode::Landscape16x9, None);
        assert!(uw_profile.vf_filter.unwrap().contains("crop=ih*(16/9):ih"));
    }

    #[test]
    fn test_bitrate_clamping_to_source() {
        // High target budget (100 MB for 10s clip -> raw budget ~77,824 kbps)
        // Source bitrate is 4000 kbps
        let profile = calculate_bitrate_profile(10.0, 100.0, 1920, 1080, 60.0, &CropMode::Original, Some(4000));
        assert_eq!(profile.target_video_bitrate_kbps, 4000);
        // Because target budget was high, resolution should not have downscaled
        assert_eq!(profile.scale_height, None);
    }
}
