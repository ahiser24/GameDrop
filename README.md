<p align="center">
  <img src="src/assets/logo.png" height="88" alt="Game Drop Logo">
</p>

<h1 align="center">🎮 Game Drop</h1>

<p align="center">
  <strong>Stop Waiting. Stop Paying. Start Sharing.</strong><br>
  Lightning-fast gameplay clip trimmer, compressor, and direct Discord dropper.<br>
  Rebuilt from the ground up with <strong>Tauri v2</strong>, <strong>Rust</strong>, <strong>React 19</strong>, and <strong>FFmpeg</strong> for <strong>Windows</strong>, <strong>Linux</strong>, and <strong>Steam Deck</strong>.
</p>

<p align="center">
  <img alt="Version" src="https://img.shields.io/badge/version-v2.0.18-8b5cf6?style=flat-square">
  <img alt="Platforms" src="https://img.shields.io/badge/platforms-Windows%20%7C%20Linux%20%7C%20Steam%20Deck-3b82f6?style=flat-square">
  <img alt="License" src="https://img.shields.io/badge/license-MIT-blue?style=flat-square">
  <a href="https://www.buymeacoffee.com/andrewhiser">
    <img src="https://www.buymeacoffee.com/assets/img/custom_images/orange_img.png" alt="Buy Me A Coffee" height="20">
  </a>
</p>

---

**Game Drop** is a free, open-source desktop studio built to solve the #1 frustration for PC and Steam Deck gamers: **The Discord File Limit.**

Instead of uploading gigabytes of private ShadowPlay, OBS Studio, AMD ReLive, or Steam Deck recordings to slow web tools that put you in a queue, cap your framerate at 30 FPS, and charge for "priority access," Game Drop processes **100% locally on your GPU**. It calculates bitrates with mathematical precision so your clip **never exceeds Discord's file size limits** (`8 MB`, `10 MB`, `25 MB`, `50 MB`, or `100 MB`), and drops it straight into your chosen Discord channels in one click.

<p align="center">
  <img src="src/assets/gamedrop_screenshot.png" alt="Game Drop Studio Interface" width="100%">
</p>

---

## ⚡ Local GPU vs. The Web

Tested on a mid-range gaming rig (**RTX 3080 Ti / Ryzen 7 7800X3D**) using a 51-second, 1440p60 gameplay highlight (~27 Mbps, 179.9 MB):

| Metric | **Leading Web Tools** (Cloud) | **Game Drop** (Local) | The Advantage |
| :--- | :--- | :--- | :--- |
| **Wait Time (Queue)** | ~2m 19s | **0s (Instant)** | No waiting for servers |
| **Transcode Time** | ~1m 03s | **0m 29s** | **2.1× faster encoding** |
| **Total Time** | **~3m 22s** | **0m 29s** | **~7× faster overall** |
| **Output FPS** | 30 FPS (Choppy) | **60 FPS (Smooth)** | Better viewing experience |
| **Workflow** | Manual Upload → Download → Upload | **1-Click Auto-Drop** | Zero friction |
| **Cost** | $$$ for "Priority" | **Free & Open Source** | Use the hardware you own |

---

## 🚀 What's New in v2

Game Drop v2 is a complete architectural rewrite—trading heavy wrappers for a **native Rust + Tauri v2 core** and a **React 19 studio interface**:

| Area | Game Drop v1 | Game Drop v2 |
| :--- | :--- | :--- |
| **Core Engine** | Legacy desktop wrapper | **Native Rust (Tokio) + Tauri v2 + React 19** |
| **Video Scrubbing** | Direct file playback (stuttered on 4K/MKV) | **Embedded HTTP `206` Range Stream Server + Preview Proxy** |
| **Batch Workflow** | Single clip at a time | **Batch Queue Drawer** with per-clip trims & settings |
| **Trimming** | Re-encode only | **Compress Mode + 1-Second Lossless Cut Mode** |
| **Audio Handling** | Single mixed audio stream | **Multi-Track OBS Audio Selector + Mute Toggle** |
| **Size Guarantee** | Single-pass hardware encode | **Strict Bit Budget + Fail-Safe 2-Pass `libx264` Fallback** |
| **Discord Sharing** | OAuth2 + Webhooks | **Streamlined Multi-Channel Webhooks** (test ping + live progress) |
| **Steam Deck** | General Linux build | **Dedicated `Jupiter`/`Galileo` APU Detection (`h264_vaapi`)** |

---

## ✨ Key Features

- **Zero-Lag 4K/60fps Studio**: Embedded HTTP Range streaming (`206 Partial Content`) with precision dual-handle In/Out trimming, microsecond scrubbing, and instant replay.
- **Compress or Lossless Cut**:
  - **Compress Mode**: Hit exact `8M`, `10M`, `25M`, `50M`, or `100M` Discord targets with automatic bitrate budgeting and smart downscaling.
  - **Lossless Mode**: Stream-copy trim gameplay in under 1 second with zero re-encoding and zero quality loss.
- **Fail-Safe 2-Pass Fallback & Extra Quality**: Fast GPU hardware encoding on Pass 1; if high-motion scenes overshoot the target size, Game Drop automatically re-encodes with 2-pass `libx264`. Toggle **Extra Quality** to run 2-pass CPU compression directly.
- **Aspect Ratio Cropping**: Keep `Original` (`16:9`, `21:9`, `4:3`), center-crop ultra-wide footage to `16:9 Landscape`, or 1-click crop to `9:16 Vertical` for TikTok, Reels, and YouTube Shorts.
- **Multi-Track OBS Audio**: Probe and isolate individual audio tracks (e.g., keep Game Audio, drop Mic/Discord chatter) or mute audio (`-an`) to give 100% of the bit budget to video sharpness.
- **Batch Queue Drawer**: Drop multiple clips at once, customize trims and settings per clip, and click **Process All** for sequential transcoding.
- **Multi-Channel Discord Webhooks**: Save multiple channels with custom labels/avatars, test connections, and post sequentially with `-movflags +faststart` for instant in-chat Discord playback—no account login or telemetry.

---

## 📥 Download & Quick Start

### 1. Download
- **Windows 10 / 11**: Download the latest installer from [**GitHub Releases**](https://github.com/ahiser24/GameDrop/releases/latest) and run it.
- **Linux & Steam Deck**: Download the `.AppImage` from [**GitHub Releases**](https://github.com/ahiser24/GameDrop/releases/latest), mark it executable (`chmod +x GameDrop*.AppImage`), and launch—or add it as a **Non-Steam Game** to use in SteamOS Gaming Mode.

### 2. Clip & Drop
1. **Load**: Drag and drop `.mp4`, `.mkv`, or `.mov` files into the player (drop multiple to open the **Queue Drawer**).
2. **Trim**: Drag the dual handles to set your **In** and **Out** points, and press <kbd>R</kbd> to replay the selection.
3. **Configure**: Pick **Compress** or **Lossless**, choose your target size (`8M`–`100M`), aspect ratio, audio track, and Discord channels.
4. **Drop It**: Click **Drop It** (or **Process All**) to save locally and post directly to Discord.

<details>
<summary><strong>How to set up a Discord Webhook</strong></summary>

1. In Discord, go to **Server Settings → Integrations → Webhooks**.
2. Click **New Webhook**, select your channel, and click **Copy Webhook URL**.
3. In Game Drop, open **Webhooks**, paste the URL with a label, and click **Test Connection**.

</details>

### ⌨️ Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| <kbd>Space</kbd> | Play / Pause |
| <kbd>M</kbd> | Mute / Unmute audio |
| <kbd>F</kbd> | Toggle fullscreen preview |
| <kbd>R</kbd> | Replay clip from In-Point |
| <kbd>Esc</kbd> | Close modals (Webhooks / Logs) |

---

## ⚡ Hardware Acceleration & Formats

Game Drop auto-detects your GPU and drivers at launch:

| Platform | Hardware / Driver | Encoder | Native Integration |
| :--- | :--- | :--- | :--- |
| **Steam Deck** | AMD Van Gogh APU (`Jupiter` / `Galileo`) | `h264_vaapi` (`/dev/dri/renderD128`) | Gaming Mode & touch/trackpad ready |
| **Windows 10 / 11** | NVIDIA / AMD / Intel | `h264_nvenc` / `h264_amf` / `h264_qsv` | Native notifications, Explorer reveal, `Videos\GameDrop` |
| **Linux (Wayland/X11)** | Mesa VA-API / NVIDIA | `h264_vaapi` / `h264_nvenc` | Auto `.desktop` launcher, `file://` DnD, `xdg-open` reveal |

- **Input Containers**: `.mp4`, `.mkv`, `.mov`, `.avi`, `.webm`, `.flv`
- **Input Codecs**: H.264, H.265 (HEVC), AV1, VP9, VP8, ProRes (Audio: AAC, Opus, MP3, AC3, PCM, Vorbis, FLAC)
- **Output**: `.mp4` (`H.264` + `faststart` atom for universal Discord desktop/mobile/web playback)

---

## 🔬 Under the Hood: Architecture & Bitrate Math

```
┌────────────────────────────────────────────────────────────────────────┐
│                   React 19 + TypeScript User Interface                 │
│      (Video Viewport, Range Slider, Studio Controls, Queue Drawer)     │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ Tauri v2 IPC & Events
┌───────────────────────────────────▼────────────────────────────────────┐
│                         Native Rust Tokio Core                         │
│  ├─ Hardware Detector (NVIDIA, AMD AMF/VA-API, Intel QSV, Steam Deck)  │
│  ├─ Preview Prober & Local Stream Server (HTTP 206 Byte Ranges)        │
│  ├─ Mathematical Bitrate Budgeter & Downscale Engine                   │
│  ├─ Dual-Pass Transcoder (Hardware Pipe + libx264 Fallback)           │
│  └─ Discord Multipart Streaming Client (reqwest + tokio)               │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │
                  ┌─────────────────┴─────────────────┐
                  ▼                                   ▼
          FFmpeg / FFprobe                     Discord Webhooks
```

To guarantee outputs never exceed the selected limit, Game Drop computes a strict bit budget with a 5% container overhead safety margin (`0.95`):

$$\text{Bit Budget (kbps)} = \frac{\text{Target MB} \times 8192 \times 0.95}{\text{Duration (seconds)}}$$

$$\text{Video Bitrate} = \max(\text{Bit Budget} - \text{Audio Bitrate}, 250\text{ kbps})$$

- **Smart Downscaling**: Automatically scales long clips when bitrate budgets drop (`< 600 kbps` → `480p30`, `< 1000 kbps` → `720p30`, `< 1800 kbps` → `720p`), while preserving full `1080p`/`1440p`/`4K` at `60 FPS` on higher budgets.

---

## 💻 System Requirements

- **OS**: Windows 10/11 or Modern Linux (Ubuntu, Arch, Fedora, SteamOS)
- **CPU**: 64-bit Multi-core Processor
- **RAM**: 4 GB minimum
- **GPU**: NVIDIA NVENC, AMD AMF/VA-API, or Intel QSV/VA-API recommended *(CPU-only `libx264` fallback is supported)*
- **Storage**: 500 MB available space

---

## 🛠 Building from Source & Testing

### Prerequisites
- [Node.js](https://nodejs.org/) v20+ & [Rust](https://www.rust-lang.org/tools/install) (stable `cargo` / `rustc`)
- [FFmpeg & FFprobe](https://ffmpeg.org/) (on system `PATH` or in `src-tauri/binaries/`)
- **Linux / Steam Deck deps**: `libwebkit2gtk-4.1-dev`, `build-essential`, `curl`, `libssl-dev`, `libayatana-appindicator3-dev`, `librsvg2-dev`
- **Windows deps**: Microsoft C++ Build Tools & WebView2

```bash
git clone https://github.com/ahiser24/GameDrop.git
cd GameDrop
npm install
npm run tauri dev     # Development mode
npm run tauri build   # Production bundle (.exe/.msi or .AppImage/.deb)
```

For platform-specific build scripts (`build-linux.sh`, `build-windows.bat`), see [`LOCAL_BUILD_GUIDE.md`](LOCAL_BUILD_GUIDE.md).

```bash
# Run Rust unit tests & frontend build check
cd src-tauri && cargo test
npm run build
```

For cross-platform QA, see [`TESTING_CHECKLIST.md`](TESTING_CHECKLIST.md).

---

## ❓ FAQ

<details>
<summary><strong>Why does Game Drop require FFmpeg?</strong></summary>
FFmpeg powers low-level GPU hardware encoding (NVENC, AMF, QSV, VA-API) and lossless stream copying. Packaged releases bundle static FFmpeg/FFprobe sidecars automatically.
</details>

<details>
<summary><strong>Why did my clip encode with libx264 even though I have a GPU?</strong></summary>
If your GPU encoder overshoots the target size on chaotic high-motion scenes, Game Drop's fail-safe engine automatically re-encodes with 2-pass <code>libx264</code> so your clip strictly fits within the Discord limit.
</details>

<details>
<summary><strong>Where are clips saved on my computer?</strong></summary>
By default: <code>C:\Users\&lt;You&gt;\Videos\GameDrop\</code> on Windows and <code>~/Videos/GameDrop/</code> on Linux / Steam Deck (configurable in the settings bar).
</details>

---

## 📄 License & Disclaimers

- Licensed under the **MIT License**.
- Benchmarks reflect comparisons with popular web-based services as of early 2026.
- **Discord** is a trademark of Discord Inc. Game Drop is not affiliated with, endorsed by, or sponsored by Discord Inc.
