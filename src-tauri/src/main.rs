// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    #[cfg(target_os = "linux")]
    {
        // Disable WebKit bubblewrap sandbox so WebKitWebProcess can access
        // user-level GStreamer plugins in ~/.local/share/gstreamer-1.0/plugins/
        // WEBKIT_FORCE_SANDBOX was deprecated; the current env var is:
        std::env::set_var("WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS", "1");
        
        // Workarounds for WebKit2GTK "corrupted double-linked list" crashes
        std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
        std::env::set_var("WEBKIT_DISABLE_COMPOSITING_MODE", "1");

        // Prevent GStreamer VA-API hardware driver aborts on SteamOS / AMD GPU drivers
        std::env::set_var("GST_VAAPI_ALL_DRIVERS", "0");
        std::env::set_var("LIBVA_DRIVER_NAME", "null");

        // Propagate user GStreamer plugin path so WebKitWebProcess can find them
        if let Ok(home) = std::env::var("HOME") {
            let user_plugin_dir = format!("{}/.local/share/gstreamer-1.0/plugins", home);
            let current = std::env::var("GST_PLUGIN_PATH").unwrap_or_default();
            if current.is_empty() {
                std::env::set_var("GST_PLUGIN_PATH", &user_plugin_dir);
            } else if !current.contains(&user_plugin_dir) {
                std::env::set_var("GST_PLUGIN_PATH", format!("{}:{}", user_plugin_dir, current));
            }
        }
    }

    gamedrop_lib::run()
}
