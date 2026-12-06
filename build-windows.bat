@echo off
setlocal enabledelayedexpansion

REM ==============================================================================
REM GameDrop - Windows Local Build Script
REM ==============================================================================

echo === [1/4] Checking Node.js and Rust Toolchains ===
where node >nul 2>&1
if %ERRORLEVEL% NEQ 0 (
    echo Error: Node.js is not found in PATH.
    pause
    exit /b 1
)
where cargo >nul 2>&1
if %ERRORLEVEL% NEQ 0 (
    echo Error: Cargo/Rust is not found in PATH.
    pause
    exit /b 1
)

echo === [2/4] Verifying Windows FFmpeg / FFprobe Sidecars ===
if not exist "src-tauri\binaries" mkdir "src-tauri\binaries"

if not exist "src-tauri\binaries\ffmpeg-x86_64-pc-windows-msvc.exe" (
    echo Downloading Windows FFmpeg sidecar...
    powershell -Command "Invoke-WebRequest -Uri 'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip' -OutFile 'ffmpeg_temp.zip'"
    powershell -Command "Expand-Archive -Path 'ffmpeg_temp.zip' -DestinationPath 'ffmpeg_temp' -Force"
    powershell -Command "Copy-Item 'ffmpeg_temp\*\bin\ffmpeg.exe' 'src-tauri\binaries\ffmpeg-x86_64-pc-windows-msvc.exe'"
    powershell -Command "Copy-Item 'ffmpeg_temp\*\bin\ffprobe.exe' 'src-tauri\binaries\ffprobe-x86_64-pc-windows-msvc.exe'"
    powershell -Command "Remove-Item -Recurse -Force 'ffmpeg_temp', 'ffmpeg_temp.zip'"
)

echo === [3/4] Installing Frontend Dependencies & Building Frontend ===
call npm install
call npm run build
if %ERRORLEVEL% NEQ 0 (
    echo Frontend build failed!
    pause
    exit /b %ERRORLEVEL%
)

echo === [4/4] Building Tauri Windows App (NSIS Installer) ===
call npx tauri build
if %ERRORLEVEL% NEQ 0 (
    echo Tauri build failed!
    pause
    exit /b %ERRORLEVEL%
)

echo ==============================================================================
echo Build finished successfully!
echo Installer located in: src-tauri\target\release\bundle\nsis\
echo ==============================================================================
pause
