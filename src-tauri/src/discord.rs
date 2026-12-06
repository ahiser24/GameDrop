use reqwest::multipart::{Form, Part};
use serde::{Deserialize, Serialize};
use std::path::Path;
use tokio::fs::File;
use tokio_util::codec::{BytesCodec, FramedRead};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiscordUploadRequest {
    pub webhook_url: String,
    pub video_path: String,
    pub comment: Option<String>,
    pub username: Option<String>,
    pub avatar_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UploadResult {
    pub success: bool,
    pub message: String,
}

pub fn normalize_discord_webhook_url(raw: &str) -> Result<String, String> {
    let mut trimmed = raw.trim().to_string();
    if trimmed.is_empty() {
        return Err("Webhook URL cannot be empty.".to_string());
    }

    // Auto-prefix https if missing
    if !trimmed.starts_with("http://") && !trimmed.starts_with("https://") {
        trimmed = format!("https://{}", trimmed);
    }

    let parsed = reqwest::Url::parse(&trimmed)
        .map_err(|e| format!("Invalid URL structure: {}", e))?;

    let host = parsed.host_str().unwrap_or("").to_lowercase();
    let is_discord_host = host == "discord.com"
        || host.ends_with(".discord.com")
        || host == "discordapp.com"
        || host.ends_with(".discordapp.com");

    if !is_discord_host || !parsed.path().contains("/api/webhooks/") {
        return Err(format!(
            "Invalid Discord webhook URL format. Must be from discord.com or discordapp.com with '/api/webhooks/'. Received: {}",
            trimmed
        ));
    }

    Ok(trimmed)
}

pub async fn upload_to_discord(req: DiscordUploadRequest) -> Result<UploadResult, String> {
    let clean_url = normalize_discord_webhook_url(&req.webhook_url)?;

    let path = Path::new(&req.video_path);
    if !path.exists() {
        return Err(format!("Output file not found: {}", req.video_path));
    }

    let file_size = std::fs::metadata(path)
        .map(|m| m.len())
        .unwrap_or(0);

    let file = File::open(path)
        .await
        .map_err(|e| format!("Could not read clip file: {}", e))?;

    let file_name = path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "gamedrop_highlight.mp4".to_string());

    let stream = FramedRead::new(file, BytesCodec::new());
    let body = reqwest::Body::wrap_stream(stream);
    let file_part = Part::stream(body)
        .file_name(file_name)
        .mime_str("video/mp4")
        .map_err(|e| e.to_string())?;

    let mut form = Form::new().part("file", file_part);

    if let Some(msg) = req.comment.filter(|s| !s.trim().is_empty()) {
        form = form.text("content", msg);
    }
    if let Some(user) = req.username.filter(|s| !s.trim().is_empty()) {
        form = form.text("username", user);
    }
    if let Some(avatar) = req.avatar_url.filter(|s| !s.trim().is_empty()) {
        form = form.text("avatar_url", avatar);
    }

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(180))
        .build()
        .map_err(|e| e.to_string())?;

    let response = client
        .post(&clean_url)
        .multipart(form)
        .send()
        .await
        .map_err(|e| format!("Network error sending to Discord: {}", e))?;

    let status = response.status();
    if status.is_success() {
        Ok(UploadResult {
            success: true,
            message: format!("Successfully posted {:.2} MB clip to Discord!", file_size as f64 / 1_048_576.0),
        })
    } else {
        let err_body = response.text().await.unwrap_or_default();
        Err(format!("Discord returned status {}: {}", status, err_body))
    }
}

pub async fn verify_webhook(webhook_url: &str) -> Result<bool, String> {
    let clean_url = normalize_discord_webhook_url(webhook_url)?;

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .build()
        .map_err(|e| e.to_string())?;

    let payload = serde_json::json!({
        "content": "🎮 **Game Drop**: Webhook connection successfully verified!",
        "username": "Game Drop"
    });

    let resp = client
        .post(&clean_url)
        .json(&payload)
        .send()
        .await
        .map_err(|e| format!("Failed to reach Discord: {}", e))?;

    let status = resp.status();
    if status.is_success() {
        Ok(true)
    } else {
        let err_body = resp.text().await.unwrap_or_default();
        Err(format!("Discord returned status {}: {}", status, err_body))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_normalize_valid_discord_com_webhook() {
        let url = "https://discord.com/api/webhooks/123456789/abcdefg";
        let res = normalize_discord_webhook_url(url);
        assert_eq!(res.unwrap(), url);
    }

    #[test]
    fn test_normalize_missing_scheme() {
        let raw = "discord.com/api/webhooks/123456789/abcdefg";
        let res = normalize_discord_webhook_url(raw);
        assert_eq!(res.unwrap(), "https://discord.com/api/webhooks/123456789/abcdefg");
    }

    #[test]
    fn test_normalize_discordapp_com() {
        let raw = "https://discordapp.com/api/webhooks/123456789/abcdefg";
        let res = normalize_discord_webhook_url(raw);
        assert_eq!(res.unwrap(), raw);
    }

    #[test]
    fn test_normalize_canary_discord() {
        let raw = "https://canary.discord.com/api/webhooks/123456789/abcdefg";
        let res = normalize_discord_webhook_url(raw);
        assert_eq!(res.unwrap(), raw);
    }

    #[test]
    fn test_normalize_invalid_host() {
        let raw = "https://malicious-site.com/api/webhooks/123456789/abcdefg";
        assert!(normalize_discord_webhook_url(raw).is_err());
    }

    #[test]
    fn test_normalize_empty_url() {
        assert!(normalize_discord_webhook_url("   ").is_err());
    }
}
