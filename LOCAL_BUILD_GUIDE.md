# GameDrop Local Build & Platform Guide (Windows, CachyOS, Steam Deck)

This guide documents how to build **GameDrop** locally on **Windows**, **CachyOS (Arch Linux)**, and **Steam Deck (SteamOS)**, as well as the special library and driver details needed for Linux / Steam Deck video playback and encoding.

---

## 1. What was special about the Linux / Steam Deck library setup?

When running Tauri apps that play HTML5 video (`<video>` tags) on Linux:
1. **WebKitGTK HTML5 Video Decoding**:
   - WebKitGTK uses **GStreamer** for HTML5 video playback.
   - On Linux systems (especially minimal installs or isolated containers), missing GStreamer plugins prevent the video preview element from decoding `.mp4` / `.mkv` files.
   - Specifically required packages:
     - `gstreamer`
     - `gst-plugins-base`
     - `gst-plugins-good`
     - `gst-plugins-bad`
     - `gst-libav` (vital for H.264/AAC decoding)
2. **AppImage `bundleMediaFramework: true`**:
   - In [`src-tauri/tauri.conf.json`](file:///c:/Users/andre/OneDrive/Documents/Github/GD2/src-tauri/tauri.conf.json), `"bundleMediaFramework": true` tells Tauri's AppImage packager to bundle GStreamer libraries directly into the AppImage.
   - *Why GitHub Actions broke this*: GitHub Actions builds on an older Ubuntu 22.04 LTS image. Packaging Ubuntu 22.04's GStreamer and glibc/libva libraries into an AppImage and running it on rolling Arch/CachyOS/SteamOS caused ABI mismatch crashes (e.g. `__vaDriverInit_1_24` mismatch with AMD Mesa GPU drivers). Building directly on your Arch/CachyOS system bundles matching, modern libraries that run cleanly!
3. **SteamOS / AMD GPU Driver Workarounds** (already in [`src-tauri/src/main.rs`](file:///c:/Users/andre/OneDrive/Documents/Github/GD2/src-tauri/src/main.rs)):
   - `WEBKIT_DISABLE_DMABUF_RENDERER=1` and `WEBKIT_DISABLE_COMPOSITING_MODE=1` prevent WebKit2GTK double-linked list crashes in Wayland / Gamescope.
   - `GST_VAAPI_ALL_DRIVERS=0` and `LIBVA_DRIVER_NAME=null` prevent WebKit's internal GStreamer pipeline from aborting when probing AMD GPU drivers, while allowing GameDrop's background FFmpeg engine to utilize `/dev/dri/renderD128` hardware acceleration (`h264_vaapi`).

---

## 2. Building on Windows

### Prerequisites
- Node.js (v20+ recommended)
- Rust toolchain (`rustup`)
- Visual Studio C++ Build Tools (MSVC)

### Build Steps
You can run the included automated script:
```powershell
.\build-windows.bat
```
Or manually:
```powershell
# 1. Install dependencies
npm install

# 2. Build frontend
npm run build

# 3. Build Tauri NSIS installer & exe
npm run tauri:build
```
The installer will be generated at:
`src-tauri\target\release\bundle\nsis\GameDrop_<version>_x64-setup.exe`

---

## 3. Building on CachyOS / Arch Linux

CachyOS is the ideal build environment because it provides the latest packages compatible with SteamOS 3.x.

### Prerequisites (Install via Pacman)
```bash
sudo pacman -S --needed \
  base-devel curl wget git \
  webkit2gtk-4.1 \
  gstreamer gst-plugins-base gst-plugins-good gst-plugins-bad gst-libav \
  ffmpeg nodejs npm rust
```

### Build Steps
Run the included build script:
```bash
chmod +x build-linux.sh
./build-linux.sh
```
Or manually:
```bash
npm install
npm run build
npx tauri build
```
The resulting package will be in:
`src-tauri/target/release/bundle/appimage/GameDrop_<version>_amd64.AppImage`

---

## 4. Deploying & Testing on Steam Deck (SteamOS 3.x)

You can either:
- **Option A (Recommended)**: Build the AppImage on CachyOS, then copy `GameDrop_<version>_amd64.AppImage` over to your Steam Deck via SSH, Warpinator, KDE Connect, or a USB flash drive.
- **Option B**: Build directly on the Steam Deck in Desktop Mode.
  *(Note: SteamOS has a read-only rootfs by default. If building directly on Deck, you can disable read-only via `sudo steamos-readonly disable` to install dev packages, or build inside a Distrobox / Arch container).*

### Running on Steam Deck:
1. Place `GameDrop.AppImage` in `/home/deck/Applications/` (or any folder).
2. Right-click the `.AppImage` -> **Properties** -> **Permissions** -> check **Is executable** (or `chmod +x GameDrop.AppImage`).
3. Double click to run in Desktop Mode.
4. **Add to Steam Gaming Mode**:
   - Open Steam in Desktop Mode.
   - Click **Games** -> **Add a Non-Steam Game to My Library...**
   - Browse and select `GameDrop.AppImage`.
   - Switch back to Gaming Mode — GameDrop will launch full screen with controller/touch support!
