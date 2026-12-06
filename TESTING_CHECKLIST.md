# 🎮 Game Drop: Master Cross-Platform Verification Checklist

> **Target Platforms**: Windows 10/11, Linux (Wayland / X11), Steam Deck (SteamOS 3.x)  
> **Application Version**: v2.0.15  
> **Engine**: Tauri v2, React 19, Rust Tokio Core, FFmpeg / FFprobe  

This document serves as your check-off guide to verify every feature of **Game Drop** across Windows, Linux, and the Steam Deck.

---

## 📑 Quick Navigation
1. [Core Features Verification Checklist](#1-core-features-verification-checklist)
2. [Platform-Specific Deep Dives](#2-platform-specific-deep-dives)
   - [Windows 10/11](#windows-1011-checklist)
   - [Linux Desktop (Wayland & X11)](#linux-desktop-wayland--x11-checklist)
   - [Steam Deck (Desktop & Gaming Mode)](#steam-deck-steamos-3x-checklist)
3. [Testing Notes & Bug Report Template](#3-testing-notes--bug-report-template)

---

## 1. Core Features Verification Checklist

### Feature 1: Video File Ingestion & Drag-and-Drop
| ID | Test Case | Steps & Expected Result | Windows | Linux | Steam Deck |
| :--- | :--- | :--- | :---: | :---: | :---: |
| **1.1** | **Single Video Drop** | Drag an `.mp4` or `.mkv` from file manager into drop zone. UI transitions cleanly to Video Studio showing accurate filename and preview. | [ ] | [ ] | [ ] |
| **1.2** | **Multi-Video Batch Drop** | Drag 3+ video files simultaneously. Queue Drawer expands at the bottom, populating all clips with metadata ready for configuration. | [ ] | [ ] | [ ] |
| **1.3** | **Manual File Selection** | Click **"Select File"** or **"Load Video"**. Native file dialog opens filtered to `.mp4`, `.mkv`, `.mov`, `.avi`. Selecting a video loads it into player. | [ ] | [ ] | [ ] |
| **1.4** | **Complex File Names** | Drop a video containing spaces and symbols (e.g., `Clip #1 [Epic 1080p] 60% win.mp4`). Path resolves without percent-encoding or `%20` corruption. | [ ] | [ ] | [ ] |
| **1.5** | **Unsupported Format Rejection** | Drop an invalid file (e.g. `.txt`, `.png`, `.wav`). UI prevents loading and presents a clear error message indicating supported formats. | [ ] | [ ] | [ ] |

---

### Feature 2: Media Probing & HTTP Range Preview Streaming
| ID | Test Case | Steps & Expected Result | Windows | Linux | Steam Deck |
| :--- | :--- | :--- | :---: | :---: | :---: |
| **2.1** | **Instant Scrubbing** | Scrub across video timeline. Video seeks immediately without stalling or black frames (backed by Rust 206 Partial Content server). | [ ] | [ ] | [ ] |
| **2.2** | **Heavy File Playback** | Load a large recording (>5 GB, 4K or high-bitrate MKV). Video plays back smoothly without high memory bloat or UI lag. | [ ] | [ ] | [ ] |
| **2.3** | **Playback Controls** | Click Play/Pause button or press <kbd>Spacebar</kbd>. Mute icon toggles audio. Fullscreen expands and exits cleanly. | [ ] | [ ] | [ ] |
| **2.4** | **Timecode Precision** | Time display `[Current / Total]` updates dynamically to the tenth of a second in sync with video frames. | [ ] | [ ] | [ ] |

---

### Feature 3: Range Slider & Timeline Trimming
| ID | Test Case | Steps & Expected Result | Windows | Linux | Steam Deck |
| :--- | :--- | :--- | :---: | :---: | :---: |
| **3.1** | **In-Point Trimming** | Drag the left trimmer handle. Start time updates and video preview snaps to the exact in-point frame. | [ ] | [ ] | [ ] |
| **3.2** | **Out-Point Trimming** | Drag the right trimmer handle. End time updates and video preview snaps to the exact out-point frame. | [ ] | [ ] | [ ] |
| **3.3** | **Minimum Duration Clamping** | Attempt to bring handles closer than 0.5s. Slider prevents overlap to ensure valid encoding duration. | [ ] | [ ] | [ ] |
| **3.4** | **Replay from In-Point** | Click the **Replay** button. Playhead jumps straight to the in-point and plays through to the out-point. | [ ] | [ ] | [ ] |

---

### Feature 4: Aspect Ratio Crop Modes (Original, 16:9, 9:16)
| ID | Test Case | Steps & Expected Result | Windows | Linux | Steam Deck |
| :--- | :--- | :--- | :---: | :---: | :---: |
| **4.1** | **Original Aspect Ratio** | Select `Original`. Encoded video preserves source aspect ratio and geometry without unwanted pillarboxing. | [ ] | [ ] | [ ] |
| **4.2** | **Landscape (16:9) Center Crop** | On an Ultrawide (21:9 or 32:9) clip, select `16:9`. Video crops excess sides, centering the action in standard 16:9 format. | [ ] | [ ] | [ ] |
| **4.3** | **Vertical (9:16) Mobile Crop** | Select `9:16`. Output clip renders in vertical format (`1080x1920` / `720x1280`), centered on crosshairs for TikTok, Shorts, and mobile Discord. | [ ] | [ ] | [ ] |

---

### Feature 5: Bitrate Budgeting & Target File Sizes
| ID | Test Case | Steps & Expected Result | Windows | Linux | Steam Deck |
| :--- | :--- | :--- | :---: | :---: | :---: |
| **5.1** | **8 MB Limit (Legacy Discord)** | Trim a 30s clip targeting `8 MB`. Output file on disk is strictly **$\le$ 8.00 MB** (typically 7.4 MB – 7.8 MB). | [ ] | [ ] | [ ] |
| **5.2** | **10 MB Limit (Discord Free)** | Trim a 45s clip targeting `10 MB`. Output file on disk is strictly **$\le$ 10.00 MB**. | [ ] | [ ] | [ ] |
| **5.3** | **25 MB Limit (Nitro Classic)** | Trim a 60s clip targeting `25 MB`. Output file on disk is strictly **$\le$ 25.00 MB**. | [ ] | [ ] | [ ] |
| **5.4** | **50 MB / 100 MB Presets** | Trim longer gameplay clips. Higher bitrate budget preserves resolution (1080p/1440p 60fps) without exceeding target cap. | [ ] | [ ] | [ ] |
| **5.5** | **Automatic Downscaling** | Target 8 MB on a long 2+ minute clip. Bitrate calculator downscales resolution (720p/480p @ 30fps) to eliminate macroblocking artifacts. | [ ] | [ ] | [ ] |

---

### Feature 6: Hardware-Accelerated Transcoding
| ID | Test Case | Steps & Expected Result | Windows | Linux | Steam Deck |
| :--- | :--- | :--- | :---: | :---: | :---: |
| **6.1** | **GPU Detection Header Badge** | Check top-left badge on launch: Shows correct GPU (NVIDIA NVENC, AMD Radeon AMF/VA-API, Intel QuickSync, or Steam Deck APU). | [ ] | [ ] | [ ] |
| **6.2** | **NVIDIA GPU Encoding** | On NVIDIA systems, transcode uses `h264_nvenc` with fast encode rates ($>5\times$) and minimal CPU usage. | [ ] | [ ] | N/A |
| **6.3** | **AMD GPU Encoding (Windows)** | On Windows AMD machines, transcode uses `h264_amf` with `-rc cbr`. | [ ] | N/A | N/A |
| **6.4** | **AMD GPU Encoding (Linux & Deck)** | On Linux/Steam Deck AMD machines, transcode uses `h264_vaapi` via `/dev/dri/renderD128`. | N/A | [ ] | [ ] |
| **6.5** | **Intel QuickSync / Arc** | On Intel systems, transcode uses `h264_qsv` (Windows) or `h264_vaapi` (Linux). | [ ] | [ ] | N/A |
| **6.6** | **Live Transcode Progress** | Progress bar advances smoothly with live percentage, pass count (1/1 or 1/2), speed multiplier, and ETA. | [ ] | [ ] | [ ] |

---

### Feature 7: Fail-Safe 2-Pass Fallback & Extra Quality Mode
| ID | Test Case | Steps & Expected Result | Windows | Linux | Steam Deck |
| :--- | :--- | :--- | :---: | :---: | :---: |
| **7.1** | **Extra Quality Toggle ON** | Turn on **"Extra Quality"**. App runs a dedicated 2-pass `libx264` encode (Pass 1 analysis, Pass 2 bit allocation). | [ ] | [ ] | [ ] |
| **7.2** | **Hardware Overshoot Fallback** | If a hardware pass exceeds target MB limit, app automatically triggers the 2-pass software fallback. Output clip finishes strictly within size limit. | [ ] | [ ] | [ ] |

---

### Feature 8: Lossless Cut Mode (Direct Stream Copy)
| ID | Test Case | Steps & Expected Result | Windows | Linux | Steam Deck |
| :--- | :--- | :--- | :---: | :---: | :---: |
| **8.1** | **Lossless Export Toggle** | Select `Lossless Cut` under Export Mode. Click **Drop It**. | [ ] | [ ] | [ ] |
| **8.2** | **Sub-Second Execution** | Clip processes almost instantaneously ($<1\text{s}$) using `-c copy`. Original video and audio bitrates remain 100% untranscoded. | [ ] | [ ] | [ ] |

---

### Feature 9: Multi-Track Audio Selection & Muting
| ID | Test Case | Steps & Expected Result | Windows | Linux | Steam Deck |
| :--- | :--- | :--- | :---: | :---: | :---: |
| **9.1** | **Track Listing Detection** | Load an OBS/shadowplay clip with multiple audio tracks (e.g. Game, Mic). Audio track selector displays detected tracks. | [ ] | [ ] | [ ] |
| **9.2** | **Single Track Isolation** | Select Track 1 (Game Audio). Output video contains only game audio, eliminating mic audio or background Discord chatter. | [ ] | [ ] | [ ] |
| **9.3** | **Mute Audio Toggle** | Enable **"Mute Audio"** toggle. Output file contains no audio stream (`-an`), reallocating bitrate to video clarity. | [ ] | [ ] | [ ] |

---

### Feature 10: Discord Webhooks & Multi-Channel Upload
| ID | Test Case | Steps & Expected Result | Windows | Linux | Steam Deck |
| :--- | :--- | :--- | :---: | :---: | :---: |
| **10.1** | **Add Webhook** | Open Webhook modal. Paste webhook URL and provide a label. Webhook saves into local store. | [ ] | [ ] | [ ] |
| **10.2** | **Test Connection Ping** | Click **"Test Connection"**. Verification message posts to Discord and success indicator shows in UI. | [ ] | [ ] | [ ] |
| **10.3** | **Single Channel Post** | Transcode clip with Discord toggle ON. Clip uploads to Discord with playable embedded player. | [ ] | [ ] | [ ] |
| **10.4** | **Multi-Channel Sequence** | Select 2+ channels. App streams video sequentially to each channel (`Posting 1/2...`, `Posting 2/2...`). | [ ] | [ ] | [ ] |
| **10.5** | **Instant In-Discord Playback** | Completed Discord post starts streaming immediately without buffering entire file (`-movflags +faststart`). | [ ] | [ ] | [ ] |

---

### Feature 11: Batch Queue Drawer Operations
| ID | Test Case | Steps & Expected Result | Windows | Linux | Steam Deck |
| :--- | :--- | :--- | :---: | :---: | :---: |
| **11.1** | **Drawer Expand / Collapse** | Click chevron to toggle drawer. Drawer expands and collapses smoothly without blocking the viewport. | [ ] | [ ] | [ ] |
| **11.2** | **Item Switching & Custom Trim** | Click Clip #2 in the drawer. Viewport updates to Clip #2. Set unique start/end times and target MB. Switch back to Clip #1; settings are retained. | [ ] | [ ] | [ ] |
| **11.3** | **Remove & Clear Completed** | Remove an item using trash icon. Click **"Clear Completed"** after batch finishes. | [ ] | [ ] | [ ] |
| **11.4** | **Sequential Batch Run** | Click **"Process All"**. App processes all queued items one after another with live progress updates on each row. | [ ] | [ ] | [ ] |

---

### Feature 12: Output Directory & File System Actions
| ID | Test Case | Steps & Expected Result | Windows | Linux | Steam Deck |
| :--- | :--- | :--- | :---: | :---: | :---: |
| **12.1** | **Default Directory Auto-Creation** | App automatically ensures `~/Videos/GameDrop/` (Linux) or `Videos\GameDrop\` (Windows) exists on launch. | [ ] | [ ] | [ ] |
| **12.2** | **Custom Output Folder** | Pick a custom folder via settings. Transcoded clips are saved to the custom folder. | [ ] | [ ] | [ ] |
| **12.3** | **Reveal in Folder** | Click **"Open Folder"** on a completed clip. Native file explorer launches with the generated file selected. | [ ] | [ ] | [ ] |

---

### Feature 13: System Notifications & Real-Time Logs
| ID | Test Case | Steps & Expected Result | Windows | Linux | Steam Deck |
| :--- | :--- | :--- | :---: | :---: | :---: |
| **13.1** | **Completion Toast** | Minimize window while encoding. Native OS notification appears when finished: `Clip ready! (X MB)`. | [ ] | [ ] | [ ] |
| **13.2** | **Real-Time Log Viewer** | Open **"View Logs"**. Modal shows timestamped FFmpeg commands, pass progress, and Discord responses. | [ ] | [ ] | [ ] |
| **13.3** | **Copy Logs to Clipboard** | Click **"Copy All"** in the log viewer. Formatted text copies to OS clipboard cleanly. | [ ] | [ ] | [ ] |

---

## 2. Platform-Specific Deep Dives

### Windows 10/11 Checklist
- [ ] **WebView2 Runtime**: App launches without missing WebView2 prompt.
- [ ] **File Path Handling**: Native paths with drive letters and backslashes (`C:\Users\...\Videos`) process properly.
- [ ] **Explorer Integration**: `reveal_file_in_folder` executes `explorer.exe /select,"<PATH>"` and highlights the clip.
- [ ] **Hardware Acceleration**: Verify Task Manager $\rightarrow$ Performance $\rightarrow$ GPU shows `Video Encode` activity during export.
- [ ] **Action Center**: Notifications trigger Windows Action Center toasts.

### Linux Desktop (Wayland & X11) Checklist
- [ ] **Drag & Drop Compatibility**: Video files dropped from KDE Dolphin and GNOME Nautilus resolve correctly.
- [ ] **VA-API Device Access**: `/dev/dri/renderD128` is accessible (user in `video`/`render` group).
- [ ] **Desktop Integration**: App entry created at `~/.local/share/applications/com.gamedrop.app.desktop` and appears in system application launcher.
- [ ] **Icon Installation**: App icon is installed at `~/.local/share/icons/hicolor/128x128/apps/com.gamedrop.app.png`.
- [ ] **xdg-open Directory Reveal**: Clicking "Open Folder" successfully opens system file manager.

### Steam Deck (SteamOS 3.x) Checklist
- [ ] **DMI Hardware Detection**: Top-left header displays `Steam Deck (AMD APU) • h264_vaapi`.
- [ ] **Van Gogh APU Hardware Encode**: Encoding uses VA-API with fast render times and low power consumption.
- [ ] **1280x800 Display Scaling**: Layout fits the Deck's 16:10 native screen without unwanted horizontal scrollbars.
- [ ] **Touchscreen Trimming**: Handles and timeline controls respond accurately to direct touch input on the screen.
- [ ] **Gaming Mode Non-Steam Game**: App can be added as a Non-Steam Game and launched full-screen in Steam Gaming Mode.
- [ ] **Steam Game Recording Folder**: Easily accesses and loads clips from `~/.local/share/Steam/userdata/<ID>/...`.

---

## 3. Testing Notes & Bug Report Template

If any step fails during testing, record the details using this template:

```markdown
### ⚠️ Issue Report
- **Platform**: [Windows 11 / Ubuntu 24.04 Wayland / Steam Deck OLED]
- **Hardware**: [e.g., RTX 4070 / Radeon 780M / Steam Deck Galileo]
- **Test ID**: [e.g., Feature 5.1 - 8 MB limit exceeded]
- **Source Video**: [Codec: H.264 / HEVC, Resolution: 1080p60, Container: MP4/MKV]
- **Observed Behavior**: [What actually happened]
- **Expected Behavior**: [What should have happened]
- **Logs**: [Paste from "View Logs" modal]
```
