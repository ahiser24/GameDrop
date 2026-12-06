pub mod binaries;
pub mod bitrate;
pub mod commands;
pub mod discord;
pub mod hardware;
pub mod preview;
pub mod stream_server;
pub mod transcoder;
pub mod linux_integration;

use commands::*;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|_app| {
            // On Linux (including Steam Deck / SteamOS), explicitly set the window
            // icon. The enableGTKAppId config handles .desktop file association for
            // Wayland/KDE, while this handles the X11 _NET_WM_ICON property.
            #[cfg(target_os = "linux")]
            {
                if let Err(e) = linux_integration::setup_desktop_integration() {
                    eprintln!("[LinuxIntegration] Failed to setup desktop integration: {}", e);
                }

                use tauri::Manager;
                if let Some(window) = _app.get_webview_window("main") {
                    match tauri::image::Image::from_bytes(include_bytes!("../icons/128x128.png")) {
                        Ok(icon) => {
                            if let Err(e) = window.set_icon(icon) {
                                eprintln!("[Icon] Failed to set window icon: {e}");
                            }
                        }
                        Err(e) => eprintln!("[Icon] Failed to load window icon: {e}"),
                    }
                }
            }

            tauri::async_runtime::spawn(async {
                if let Err(e) = stream_server::start_stream_server().await {
                    eprintln!("[StreamServer] Failed to start local stream server: {}", e);
                }
            });
            Ok(())
        })
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_notification::init())
        .invoke_handler(tauri::generate_handler![
            get_video_info,
            detect_hardware_info,
            transcode_clip,
            cancel_transcode,
            post_to_discord,
            test_webhook_connection,
            get_default_clips_dir,
            resolve_unique_output_path,
            reveal_file_in_folder
        ])
        .run(tauri::generate_context!())
        .expect("error while running Game Drop application");
}
