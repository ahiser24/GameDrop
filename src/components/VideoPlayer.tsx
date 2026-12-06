import { useRef, useEffect, useState, useImperativeHandle, forwardRef } from 'react';
import { convertFileSrc } from '@tauri-apps/api/core';
import { Play, Pause, RotateCcw, Film, UploadCloud, Volume2, VolumeX, Maximize2, Minimize2, Crop } from 'lucide-react';
import { CropMode, ExportMode, VideoMetadata } from '../types';

export interface VideoPlayerHandle {
  togglePlay: () => void;
  pause: () => void;
  seekTo: (time: number) => void;
  seekRelative: (delta: number) => void;
  getCurrentTime: () => number;
}

interface VideoPlayerProps {
  metadata: VideoMetadata | null;
  startTime: number;
  endTime: number;
  cropMode?: CropMode;
  exportMode?: ExportMode;
  disabled?: boolean;
  onTimeUpdate: (time: number) => void;
  onSetStartTime?: (time: number) => void;
  onSetEndTime?: (time: number) => void;
  onLoadClick: () => void;
}

export const VideoPlayer = forwardRef<VideoPlayerHandle, VideoPlayerProps>(
  (
    {
      metadata,
      startTime,
      endTime,
      cropMode = 'Original',
      exportMode = 'compress',
      disabled = false,
      onTimeUpdate,
      onSetStartTime,
      onSetEndTime,
      onLoadClick,
    },
    ref
  ) => {
    const videoRef = useRef<HTMLVideoElement>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const timeTextRef = useRef<HTMLSpanElement>(null);
    const startTimeRef = useRef(startTime);
    const endTimeRef = useRef(endTime);
    const isPlayingRef = useRef(false);

    const [isPlaying, setIsPlaying] = useState(false);
    const [isMuted, setIsMuted] = useState(false);
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [videoError, setVideoError] = useState<string | null>(null);

    startTimeRef.current = startTime;
    endTimeRef.current = endTime;
    isPlayingRef.current = isPlaying;

    const videoSrc = metadata
      ? metadata.preview_path.startsWith('http')
        ? metadata.preview_path
        : convertFileSrc(metadata.preview_path)
      : undefined;

    const formatTime = (seconds: number) => {
      if (isNaN(seconds) || seconds < 0) return '00:00.0';
      const m = Math.floor(seconds / 60);
      const s = (seconds % 60).toFixed(1);
      return `${m.toString().padStart(2, '0')}:${parseFloat(s) < 10 ? '0' : ''}${s}`;
    };

    const updateTimeDisplay = (t: number) => {
      if (timeTextRef.current) {
        timeTextRef.current.textContent = formatTime(t);
      }
      onTimeUpdate(t);
    };

    useEffect(() => {
      setVideoError(null);
      setIsPlaying(false);
      updateTimeDisplay(0);
    }, [videoSrc]);

    useEffect(() => {
      const handleFullscreenChange = () => {
        setIsFullscreen(Boolean(document.fullscreenElement));
      };
      document.addEventListener('fullscreenchange', handleFullscreenChange);
      return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
    }, []);

    const pause = () => {
      if (videoRef.current && !videoRef.current.paused) {
        videoRef.current.pause();
      }
      setIsPlaying(false);
    };

    useEffect(() => {
      if (disabled) {
        pause();
      }
    }, [disabled]);

    const togglePlay = () => {
      if (!videoRef.current || disabled) return;
      if (videoRef.current.paused) {
        if (
          videoRef.current.currentTime >= endTimeRef.current ||
          videoRef.current.currentTime < startTimeRef.current
        ) {
          videoRef.current.currentTime = startTimeRef.current;
          updateTimeDisplay(startTimeRef.current);
        }
        videoRef.current.play().catch((err) => {
          console.warn('Playback interrupted or blocked:', err);
          setIsPlaying(false);
        });
      } else {
        videoRef.current.pause();
      }
    };

    const seekTo = (time: number) => {
      if (!videoRef.current || !metadata || disabled) return;
      const clamped = Math.max(0, Math.min(metadata.duration_seconds, time));
      videoRef.current.currentTime = clamped;
      updateTimeDisplay(clamped);
    };

    const seekRelative = (delta: number) => {
      if (!videoRef.current || !metadata || disabled) return;
      const next = Math.max(
        startTimeRef.current,
        Math.min(endTimeRef.current, videoRef.current.currentTime + delta)
      );
      videoRef.current.currentTime = next;
      updateTimeDisplay(next);
    };

    useImperativeHandle(ref, () => ({
      togglePlay,
      pause,
      seekTo,
      seekRelative,
      getCurrentTime: () => videoRef.current?.currentTime ?? 0,
    }));

    const handleVideoTimeUpdate = () => {
      if (!videoRef.current) return;
      const time = videoRef.current.currentTime;

      // Loop within trimmed boundaries
      if (time >= endTimeRef.current) {
        videoRef.current.currentTime = startTimeRef.current;
        updateTimeDisplay(startTimeRef.current);
        if (!isPlayingRef.current) {
          videoRef.current.pause();
        }
        return;
      }

      updateTimeDisplay(time);
    };

    const handleRestart = () => {
      if (!videoRef.current || disabled) return;
      videoRef.current.currentTime = startTime;
      updateTimeDisplay(startTime);
      videoRef.current.play().catch(() => { });
      setIsPlaying(true);
    };

    const toggleMute = () => {
      if (!videoRef.current) return;
      videoRef.current.muted = !videoRef.current.muted;
      setIsMuted(videoRef.current.muted);
    };

    const toggleFullscreen = () => {
      if (!containerRef.current) return;
      if (!document.fullscreenElement) {
        containerRef.current.requestFullscreen().catch(() => { });
      } else {
        document.exitFullscreen().catch(() => { });
      }
    };

    const getResolutionBadge = () => {
      if (!metadata) return '1080P60';
      const h = metadata.height;
      const fps = Math.round(metadata.fps);
      if (h >= 2160) return `4K ${fps}FPS`;
      if (h >= 1440) return `1440P ${fps}FPS`;
      if (h >= 1080) return `1080P ${fps}FPS`;
      if (h >= 720) return `720P ${fps}FPS`;
      return `${metadata.width}x${h} ${fps}FPS`;
    };

    // Compute active crop guide aspect ratio if applicable
    const showCropGuide = Boolean(
      metadata &&
      exportMode === 'compress' &&
      cropMode !== 'Original' &&
      metadata.width > 0 &&
      metadata.height > 0
    );

    const getCropWidthPercent = () => {
      if (!metadata || metadata.width <= 0 || metadata.height <= 0) return 100;
      const sourceAspect = metadata.width / metadata.height;
      const targetAspect = cropMode === 'Vertical9x16' ? 9 / 16 : 16 / 9;
      if (targetAspect >= sourceAspect) return 100;
      return Math.min(100, Math.max(10, (targetAspect / sourceAspect) * 100));
    };

    const cropWidthPercent = showCropGuide ? getCropWidthPercent() : 100;

    return (
      <div
        ref={containerRef}
        className={`flex-1 min-h-[280px] w-full bg-black overflow-hidden flex flex-col relative group select-none ${isFullscreen
          ? 'rounded-none border-0'
          : 'rounded-2xl neon-border-gradient shadow-xl'
          }`}
      >
        {/* Video Viewport Area */}
        <div className="flex-1 w-full min-h-0 relative flex items-center justify-center bg-black overflow-hidden">
          {metadata && videoSrc ? (
            <>
              <video
                ref={videoRef}
                src={videoSrc}
                preload="auto"
                playsInline
                style={{ willChange: 'transform', transform: 'translateZ(0)' }}
                className="w-full h-full object-contain cursor-pointer"
                onClick={togglePlay}
                onDoubleClick={toggleFullscreen}
                onTimeUpdate={handleVideoTimeUpdate}
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
                onError={(e) => {
                  const mediaErr = videoRef.current?.error;
                  let message = 'Failed to decode or play video.';
                  if (mediaErr) {
                    switch (mediaErr.code) {
                      case 1:
                        message = 'Video playback aborted.';
                        break;
                      case 2:
                        message = 'Network error while loading video stream.';
                        break;
                      case 3:
                        message = 'Video decoding failed. Missing compatible media codec.';
                        break;
                      case 4:
                        message = 'Video format or codec not supported by webview.';
                        break;
                      default:
                        message = mediaErr.message || 'Unknown video playback error.';
                    }
                  }
                  console.error('[VideoPlayer] Media error:', e);
                  setVideoError(message);
                  setIsPlaying(false);
                }}
              />

              {/* Visual Crop Framing Guide (GPU-friendly solid masks, zero backdrop-blur) */}
              {showCropGuide && cropWidthPercent < 99.5 && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <div
                    className="relative w-full h-full max-w-full max-h-full flex items-center justify-center"
                    style={{ aspectRatio: `${metadata.width} / ${metadata.height}` }}
                  >
                    {/* Left Mask */}
                    <div
                      className="h-full bg-black/65"
                      style={{ width: `${(100 - cropWidthPercent) / 2}%` }}
                    />
                    {/* Active Crop Window */}
                    <div
                      className="h-full border-x-2 border-primary/80 relative flex items-end justify-center pb-2"
                      style={{ width: `${cropWidthPercent}%` }}
                    >
                      <span className="text-[9px] font-mono font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-black/85 text-primary border border-primary/40 flex items-center gap-1">
                        <Crop className="w-2.5 h-2.5" />
                        {cropMode === 'Vertical9x16' ? '9:16 Vertical Crop' : '16:9 Wide Crop'}
                      </span>
                    </div>
                    {/* Right Mask */}
                    <div
                      className="h-full bg-black/65"
                      style={{ width: `${(100 - cropWidthPercent) / 2}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Error Overlay */}
              {videoError && (
                <div className="absolute inset-0 bg-black/90 flex flex-col items-center justify-center p-6 text-center z-20">
                  <div className="w-12 h-12 mb-3 rounded-full bg-red-500/10 border border-red-500/30 flex items-center justify-center text-red-400">
                    <Film className="w-6 h-6" />
                  </div>
                  <h4 className="text-sm font-semibold text-red-400 mb-1">Playback Error</h4>
                  <p className="text-xs text-gray-300 max-w-sm mb-4">{videoError}</p>
                  <button
                    type="button"
                    onClick={onLoadClick}
                    className="px-4 py-1.5 bg-white/10 hover:bg-white/20 border border-white/20 rounded-lg text-xs font-medium text-white transition cursor-pointer"
                  >
                    Choose Different Clip
                  </button>
                </div>
              )}

              {/* Centered Large Play Button (Shows when paused — no backdrop-blur) */}
              {!isPlaying && !videoError && !disabled && (
                <button
                  type="button"
                  onClick={togglePlay}
                  className="absolute inset-0 flex items-center justify-center group/btn cursor-pointer bg-black/25"
                >
                  <div className="w-15 h-15 rounded-full bg-primary border border-black/20 flex items-center justify-center transition-transform duration-150 group-hover/btn:scale-105 shadow-lg">
                    <Play className="w-6 h-6 text-slate-950 fill-slate-950 ml-0.5" />
                  </div>
                </button>
              )}

              {/* Top Bar Floating Badges (Solid dark background instead of backdrop-blur to preserve hardware overlay scanout) */}
              <div className="absolute top-3 left-3 right-3 flex items-center justify-between pointer-events-none opacity-85 group-hover:opacity-100 transition-opacity">
                <span className="text-[11px] font-medium font-mono px-2.5 py-0.5 rounded-md bg-[#0b0e14]/90 border border-white/10 text-slate-200 truncate max-w-xs">
                  {metadata.file_name}
                </span>
                <span className="text-[10px] font-bold font-mono px-2 py-0.5 rounded-md bg-[#0b0e14]/90 border border-white/10 text-primary tracking-wider">
                  {getResolutionBadge()}
                </span>
              </div>
            </>
          ) : (
            /* Empty State: Expansive Drop Zone */
            <div
              onClick={onLoadClick}
              className="relative flex flex-col items-center justify-center p-8 text-center cursor-pointer hover:bg-white/[0.02] transition w-full h-full select-none"
            >
              {/* Cyber Corner Brackets */}
              <div className="absolute top-4 left-4 w-4 h-4 border-t-2 border-l-2 border-primary/70 pointer-events-none" />
              <div className="absolute top-4 right-4 w-4 h-4 border-t-2 border-r-2 border-primary/70 pointer-events-none" />
              <div className="absolute bottom-4 left-4 w-4 h-4 border-b-2 border-l-2 border-primary/70 pointer-events-none" />
              <div className="absolute bottom-4 right-4 w-4 h-4 border-b-2 border-r-2 border-primary/70 pointer-events-none" />

              <div className="w-20 h-20 mb-4 rounded-2xl bg-primary/10 border border-primary/40 flex items-center justify-center text-primary group-hover:scale-105 group-hover:border-primary transition-transform duration-200 shadow-lg">
                <UploadCloud className="w-10 h-10" />
              </div>
              <h3 className="text-base font-bold text-slate-200 mb-1">
                Drop Gameplay Video Here
              </h3>
              <p className="text-xs text-slate-400 max-w-sm mb-4 leading-relaxed">
                Drag and drop an <span className="text-primary font-semibold">MP4</span>, <span className="text-primary font-semibold">AVI</span>, <span className="text-primary font-semibold">MKV</span>, or <span className="text-primary font-semibold">MOV</span> file to start.
              </p>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onLoadClick();
                }}
                className="px-5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 hover:border-white/20 text-xs font-semibold text-slate-200 transition shadow-sm cursor-pointer"
              >
                Browse Files
              </button>

              {/* Bottom info text */}
              <div className="absolute bottom-4 left-10 text-[10px] font-mono text-slate-500 flex items-center gap-2 pointer-events-none uppercase tracking-wider">
                <span className="w-1.5 h-1.5 rounded-full bg-slate-600"></span>
                <span>Source: No Media Loaded</span>
                <span className="opacity-40">•</span>
                <span>Ratio: 16:9 Native</span>
              </div>
            </div>
          )}
        </div>

        {/* Integrated Playback Toolbar */}
        {metadata && (
          <div className="flex-none px-4 py-2 bg-[#0e1219] border-t border-white/10 flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={togglePlay}
                disabled={disabled}
                className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-white transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
              >
                {isPlaying ? <Pause className="w-4 h-4 fill-white" /> : <Play className="w-4 h-4 fill-white ml-0.5" />}
              </button>
              <button
                type="button"
                onClick={handleRestart}
                disabled={disabled}
                className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                title="Restart from In-Point"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={toggleMute}
                disabled={disabled}
                className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                title={isMuted ? 'UnmutePreview' : 'Mute Preview'}
              >
                {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              </button>

              {/* Timecode Readout (updated directly via ref to prevent React re-renders on every frame) */}
              <div className="flex items-center gap-1.5 ml-2 font-mono text-xs">
                <span ref={timeTextRef} className="text-white font-semibold">
                  00:00.0
                </span>
                <span className="text-slate-500">/</span>
                <span className="text-slate-400">{formatTime(metadata.duration_seconds)}</span>
                <span className="text-[10px] text-primary bg-primary/10 px-1.5 py-0.5 rounded border border-primary/30 ml-1 font-mono font-bold tracking-tight">
                  {(endTime - startTime).toFixed(1)}s clip
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {onSetStartTime && onSetEndTime && (
                <div className="hidden sm:flex items-center gap-1 mr-1">
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      if (disabled) return;
                      const t = videoRef.current?.currentTime ?? 0;
                      if (t < endTime - 0.5) onSetStartTime(t);
                    }}
                    className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-mono text-slate-300 hover:text-primary transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    title="Set Start Trim at Playhead (Shortcut: I)"
                  >
                    [I] Start
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      if (disabled) return;
                      const t = videoRef.current?.currentTime ?? 0;
                      if (t > startTime + 0.5) onSetEndTime(t);
                    }}
                    className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-mono text-slate-300 hover:text-primary transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    title="Set End Trim at Playhead (Shortcut: O)"
                  >
                    [O] End
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={toggleFullscreen}
                className="p-1.5 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white transition cursor-pointer"
                title={isFullscreen ? 'Exit Fullscreen (F / Esc)' : 'Toggle Fullscreen (F / Double-Click)'}
              >
                {isFullscreen ? <Minimize2 className="w-3.5 h-3.5 text-primary" /> : <Maximize2 className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }
);
