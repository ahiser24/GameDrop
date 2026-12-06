#!/usr/bin/env bash
set -e

# ==============================================================================
# GameDrop - Linux / CachyOS / Steam Deck Build Script
# ==============================================================================
# This script handles installing prerequisites, verifying system or static
# FFmpeg / GStreamer plugins, preparing sidecars, and building the Tauri package.
# ==============================================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

echo "=== [1/5] Detecting System Environment ==="
OS_NAME="unknown"
if [ -f /etc/os-release ]; then
    . /etc/os-release
    OS_NAME=$ID
    echo "Detected OS: $NAME ($ID)"
fi

# Detect Steam Deck / SteamOS
IS_DECK=false
if grep -qi "steamos" /etc/os-release 2>/dev/null || [ -d /home/deck ]; then
    IS_DECK=true
    echo ">> Steam Deck / SteamOS detected!"
fi

# If running on Steam Deck host outside a container, route build through deck-builder-compat
if [ "$IS_DECK" = true ] && [ ! -f "/run/.containerenv" ] && [ ! -f "/.dockerenv" ]; then
    echo ""
    echo ">> SteamOS has an immutable rootfs and older glibc."
    echo ">> Using the 'deck-builder-compat' container to build a portable, fully-compatible AppImage..."
    
    if command -v distrobox &>/dev/null && distrobox list 2>/dev/null | grep -q "deck-builder-compat"; then
        exec distrobox enter deck-builder-compat -- sh -c "cd '$SCRIPT_DIR' && export PATH=\"\$HOME/.local/bin:\$HOME/.cargo/bin:\$PATH\" && ./build-linux.sh"
    else
        echo "Error: 'deck-builder-compat' distrobox container not found."
        echo "Please ensure the container is created via:"
        echo "  distrobox create --name deck-builder-compat --image ubuntu:22.04 -Y"
        exit 1
    fi
fi

echo ""
echo "=== [2/5] Checking Toolchains (Node & Rust) ==="
export PATH="$HOME/.local/bin:$HOME/.cargo/bin:$PATH"
if ! command -v node &> /dev/null; then
    echo "Error: Node.js is not installed. Please install Node.js (v20+ recommended)."
    exit 1
fi
if ! command -v cargo &> /dev/null; then
    echo "Error: Rust/Cargo is not installed. Run: curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh"
    exit 1
fi
echo "Node: $(node -v)"
echo "Cargo: $(cargo -v)"

echo ""
echo "=== [3/5] Verifying Dependencies (WebKit, GStreamer, FFmpeg) ==="

# On Arch/CachyOS:
if [ "$OS_NAME" = "cachyos" ] || [ "$OS_NAME" = "arch" ]; then
    echo "Arch/CachyOS package check:"
    MISSING_PKGS=()
    for pkg in webkit2gtk-4.1 gstreamer gst-plugins-base gst-plugins-good gst-plugins-bad gst-plugins-ugly gst-libav ffmpeg libayatana-appindicator patchelf fuse2; do
        if ! pacman -Qi "$pkg" &>/dev/null; then
            MISSING_PKGS+=("$pkg")
        fi
    done
    if [ ${#MISSING_PKGS[@]} -gt 0 ]; then
        echo "Missing packages detected: ${MISSING_PKGS[*]}"
        echo "Install them using:"
        echo "  sudo pacman -S --needed ${MISSING_PKGS[*]}"
    else
        echo "All Arch/CachyOS multimedia & build dependencies are installed."
    fi
fi

# On Steam Deck / SteamOS:
if [ "$IS_DECK" = true ]; then
    echo "Note for Steam Deck:"
    echo "- Native Arch packages in the rootfs are read-only by default."
    echo "- If building directly on the Deck, unlock pacman with: sudo steamos-readonly disable"
    echo "- Or build an AppImage on Arch/CachyOS and copy the AppImage to the Steam Deck."
fi

# Ensure sidecar directory and binaries exist
TARGET_TRIPLE="x86_64-unknown-linux-gnu"
mkdir -p src-tauri/binaries

FFMPEG_SIDECAR="src-tauri/binaries/ffmpeg-${TARGET_TRIPLE}"
FFPROBE_SIDECAR="src-tauri/binaries/ffprobe-${TARGET_TRIPLE}"

if [ ! -s "$FFMPEG_SIDECAR" ] || [ ! -s "$FFPROBE_SIDECAR" ]; then
    echo ""
    echo "Preparing Linux FFmpeg/FFprobe sidecars..."
    if command -v ffmpeg &>/dev/null && command -v ffprobe &>/dev/null; then
        echo "Using system ffmpeg ($(which ffmpeg)) as sidecars..."
        cp -L "$(which ffmpeg)" "$FFMPEG_SIDECAR"
        cp -L "$(which ffprobe)" "$FFPROBE_SIDECAR"
        chmod +x "$FFMPEG_SIDECAR" "$FFPROBE_SIDECAR"
    else
        echo "Downloading static FFmpeg master build..."
        TEMP_DL_DIR=$(mktemp -d)
        curl -L -o "$TEMP_DL_DIR/ffmpeg.tar.xz" "https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-linux64-gpl.tar.xz"
        tar -xf "$TEMP_DL_DIR/ffmpeg.tar.xz" -C "$TEMP_DL_DIR" --wildcards '*/bin/ffmpeg' '*/bin/ffprobe' --strip-components=2
        mv "$TEMP_DL_DIR/ffmpeg" "$FFMPEG_SIDECAR"
        mv "$TEMP_DL_DIR/ffprobe" "$FFPROBE_SIDECAR"
        chmod +x "$FFMPEG_SIDECAR" "$FFPROBE_SIDECAR"
        rm -rf "$TEMP_DL_DIR"
    fi
fi

echo ""
echo "=== [4/5] Installing Frontend Dependencies & Building Web Assets ==="
npm install
npm run build

echo ""
echo "=== [5/5] Building Tauri App (AppImage) ==="
npx tauri build

echo ""
echo "=============================================================================="
echo "Build complete! Your AppImage is located in:"
echo "  src-tauri/target/release/bundle/appimage/"
echo "=============================================================================="
