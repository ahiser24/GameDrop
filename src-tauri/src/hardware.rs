use crate::binaries::new_command;
use serde::{Deserialize, Serialize};
#[cfg(target_os = "linux")]
use std::path::Path;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GpuInfo {
    pub gpu_type: String,
    pub recommended_encoder: String,
    pub is_steam_deck: bool,
    pub vaapi_supported: bool,
    pub details: String,
}

pub fn detect_hardware() -> GpuInfo {
    #[cfg(target_os = "linux")]
    let steam_deck = is_steam_deck();
    #[cfg(target_os = "linux")]
    let vaapi = has_vaapi_support();

    #[cfg(target_os = "linux")]
    {
        // 1. If Steam Deck, VA-API is the optimal hardware path
        if steam_deck && vaapi {
            return GpuInfo {
                gpu_type: "Steam Deck (AMD APU)".to_string(),
                recommended_encoder: "h264_vaapi".to_string(),
                is_steam_deck: true,
                vaapi_supported: true,
                details: "Steam Deck hardware detected with /dev/dri/renderD128 VA-API acceleration.".to_string(),
            };
        }

        // 2. Check for NVIDIA NVENC
        if has_nvidia_gpu() {
            return GpuInfo {
                gpu_type: "NVIDIA".to_string(),
                recommended_encoder: "h264_nvenc".to_string(),
                is_steam_deck: false,
                vaapi_supported: vaapi,
                details: "NVIDIA GPU detected with NVENC hardware acceleration.".to_string(),
            };
        }

        // 3. Check for generic Linux VA-API (Intel / AMD Radeon)
        if vaapi {
            return GpuInfo {
                gpu_type: "VA-API (AMD/Intel)".to_string(),
                recommended_encoder: "h264_vaapi".to_string(),
                is_steam_deck: false,
                vaapi_supported: true,
                details: "Linux VA-API device /dev/dri/renderD128 available for hardware encoding.".to_string(),
            };
        }

        // 4. Fallback to CPU libx264
        GpuInfo {
            gpu_type: "Software (CPU)".to_string(),
            recommended_encoder: "libx264".to_string(),
            is_steam_deck: false,
            vaapi_supported: false,
            details: "No hardware encoder detected; using multi-threaded CPU libx264.".to_string(),
        }
    }

    #[cfg(target_os = "windows")]
    {
        // Check NVIDIA
        if has_nvidia_gpu() {
            return GpuInfo {
                gpu_type: "NVIDIA".to_string(),
                recommended_encoder: "h264_nvenc".to_string(),
                is_steam_deck: false,
                vaapi_supported: false,
                details: "NVIDIA NVENC hardware acceleration detected.".to_string(),
            };
        }

        // Check AMD AMF
        if has_amd_gpu_windows() {
            return GpuInfo {
                gpu_type: "AMD Radeon".to_string(),
                recommended_encoder: "h264_amf".to_string(),
                is_steam_deck: false,
                vaapi_supported: false,
                details: "AMD AMF hardware acceleration detected.".to_string(),
            };
        }

        // Check Intel QSV
        if has_intel_gpu_windows() {
            return GpuInfo {
                gpu_type: "Intel QuickSync".to_string(),
                recommended_encoder: "h264_qsv".to_string(),
                is_steam_deck: false,
                vaapi_supported: false,
                details: "Intel QuickSync (QSV) hardware acceleration detected.".to_string(),
            };
        }

        // CPU Fallback
        GpuInfo {
            gpu_type: "Software (CPU)".to_string(),
            recommended_encoder: "libx264".to_string(),
            is_steam_deck: false,
            vaapi_supported: false,
            details: "Standard multi-threaded libx264 software encoding.".to_string(),
        }
    }

    #[cfg(target_os = "macos")]
    {
        GpuInfo {
            gpu_type: "Apple Silicon / VideoToolbox".to_string(),
            recommended_encoder: "h264_videotoolbox".to_string(),
            is_steam_deck: false,
            vaapi_supported: false,
            details: "macOS VideoToolbox hardware encoder detected.".to_string(),
        }
    }
}

pub fn is_steam_deck() -> bool {
    #[cfg(target_os = "linux")]
    {
        if let Ok(content) = std::fs::read_to_string("/sys/class/dmi/id/product_name") {
            let lower = content.to_lowercase();
            if lower.contains("jupiter") || lower.contains("galileo") {
                return true;
            }
        }
        if let Ok(content) = std::fs::read_to_string("/etc/os-release") {
            if content.to_lowercase().contains("steamos") {
                return true;
            }
        }
    }
    false
}

pub fn has_vaapi_support() -> bool {
    #[cfg(target_os = "linux")]
    {
        let render_node = Path::new("/dev/dri/renderD128");
        if render_node.exists() {
            // Check if readable
            if let Ok(metadata) = std::fs::metadata(render_node) {
                use std::os::unix::fs::PermissionsExt;
                let mode = metadata.permissions().mode();
                if (mode & 0o666) != 0 {
                    return true;
                }
            }
            return true;
        }
    }
    false
}

pub fn detect_vaapi_driver() -> Option<&'static str> {
    #[cfg(target_os = "linux")]
    {
        for node in ["/sys/class/drm/renderD128/device/vendor", "/sys/class/drm/renderD129/device/vendor"] {
            if let Ok(vendor) = std::fs::read_to_string(node) {
                let v = vendor.trim().to_lowercase();
                if v == "0x1002" {
                    return Some("radeonsi");
                } else if v == "0x8086" {
                    return Some("iHD");
                }
            }
        }
    }
    None
}

fn has_nvidia_gpu() -> bool {
    if which::which("nvidia-smi").is_ok() {
        if let Ok(output) = new_command("nvidia-smi").output() {
            if output.status.success() {
                return true;
            }
        }
    }
    false
}

#[cfg(target_os = "windows")]
fn has_amd_gpu_windows() -> bool {
    if let Ok(output) = new_command("powershell")
        .args(["-NoProfile", "-Command", "Get-CimInstance Win32_VideoController | Select-Object -ExpandProperty Name"])
        .output()
    {
        let names = String::from_utf8_lossy(&output.stdout).to_lowercase();
        return names.contains("amd") || names.contains("radeon");
    }
    false
}

#[cfg(target_os = "windows")]
fn has_intel_gpu_windows() -> bool {
    if let Ok(output) = new_command("powershell")
        .args(["-NoProfile", "-Command", "Get-CimInstance Win32_VideoController | Select-Object -ExpandProperty Name"])
        .output()
    {
        let names = String::from_utf8_lossy(&output.stdout).to_lowercase();
        return names.contains("intel") || names.contains("arc") || names.contains("iris");
    }
    false
}
