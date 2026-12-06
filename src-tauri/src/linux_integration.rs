use std::fs;
use std::path::PathBuf;

pub fn setup_desktop_integration() -> std::io::Result<()> {
    let home = std::env::var("HOME").unwrap_or_default();
    if home.is_empty() {
        return Ok(());
    }
    
    let data_home = std::env::var("XDG_DATA_HOME")
        .map(PathBuf::from)
        .unwrap_or_else(|_| PathBuf::from(&home).join(".local/share"));
        
    let apps_dir = data_home.join("applications");
    let icons_dir = data_home.join("icons/hicolor/128x128/apps");

    fs::create_dir_all(&apps_dir)?;
    fs::create_dir_all(&icons_dir)?;

    let icon_path = icons_dir.join("com.gamedrop.app.png");
    let desktop_path = apps_dir.join("com.gamedrop.app.desktop");

    // Always ensure the icon exists
    let icon_data = include_bytes!("../icons/128x128.png");
    if !icon_path.exists() || fs::read(&icon_path).map_or(true, |d| d != icon_data) {
        fs::write(&icon_path, icon_data)?;
    }

    // Determine the path to the executable. 
    // If running as an AppImage, the APPIMAGE env var points to the actual .AppImage file.
    let current_exe = std::env::var("APPIMAGE")
        .map(PathBuf::from)
        .unwrap_or_else(|_| std::env::current_exe().unwrap_or_else(|_| PathBuf::from("gamedrop")));

    let desktop_content = format!(
        r#"[Desktop Entry]
Name=Game Drop
Comment=Fast, lightweight game clip trimmer & Discord uploader
Exec="{}" %U
Icon=com.gamedrop.app
Type=Application
StartupWMClass=com.gamedrop.app
Categories=AudioVideo;Video;Utility;
Terminal=false
"#,
        current_exe.display()
    );

    // Update the desktop file if it doesn't exist or points to an old location
    if !desktop_path.exists() || fs::read_to_string(&desktop_path).map_or(true, |s| s != desktop_content) {
        fs::write(&desktop_path, desktop_content)?;
        
        // Silently update caches if the commands exist
        let _ = crate::binaries::new_command("update-desktop-database")
            .arg(apps_dir.to_string_lossy().as_ref())
            .status();
        let _ = crate::binaries::new_command("gtk-update-icon-cache")
            .arg("-f")
            .arg("-t")
            .arg(data_home.join("icons/hicolor").to_string_lossy().as_ref())
            .status();
    }

    Ok(())
}
