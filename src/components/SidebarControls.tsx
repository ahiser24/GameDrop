import React from 'react';
import {
  Sparkles,
  MessageSquare,
  Crop,
  FileVideo,
  HardDrive,
  Smartphone,
  Monitor,
  Upload,
  FileText,
  Zap,
  Loader2,
  Sliders,
  Check,
  FolderOpen,
  Info,
  Volume2,
  VolumeX,
  XCircle,
  RotateCcw,
} from 'lucide-react';
import { CropMode, ExportMode, TARGET_PRESETS, TranscodeProgress, VideoMetadata, WebhookItem } from '../types';

interface SidebarControlsProps {
  clipName: string;
  onClipNameChange: (name: string) => void;
  outputDir: string;
  defaultDir: string;
  onSelectOutputDir: () => void;
  onResetOutputDir: () => void;
  exportMode: ExportMode;
  onExportModeChange: (mode: ExportMode) => void;
  muteAudio: boolean;
  onToggleMuteAudio: (mute: boolean) => void;
  selectedAudioTrackIndex: number | null;
  onSelectAudioTrack: (index: number | null) => void;
  videoMeta: VideoMetadata | null;
  cropMode: CropMode;
  onCropModeChange: (mode: CropMode) => void;
  targetMb: number;
  onTargetMbChange: (mb: number) => void;
  extraQuality: boolean;
  onToggleExtraQuality: (enabled: boolean) => void;
  sendToDiscord: boolean;
  onToggleSendToDiscord: (enabled: boolean) => void;
  webhooks: WebhookItem[];
  selectedWebhookIds: string[];
  onToggleWebhook: (id: string) => void;
  onOpenWebhookModal: () => void;
  durationSeconds: number;
  onLoadVideo: () => void;
  onOpenLogs: () => void;
  onDropIt: () => void;
  onCancelEncode?: () => void;
  isProcessing: boolean;
  canDrop: boolean;
  progressPercent?: number;
  progress?: TranscodeProgress | null;
  queueCount?: number;
  onDropAll?: () => void;
  isBatchProcessing?: boolean;
  batchCurrentIndex?: number;
}

export const SidebarControls: React.FC<SidebarControlsProps> = React.memo(({
  clipName,
  onClipNameChange,
  outputDir,
  defaultDir,
  onSelectOutputDir,
  onResetOutputDir,
  exportMode,
  onExportModeChange,
  muteAudio,
  onToggleMuteAudio,
  selectedAudioTrackIndex,
  onSelectAudioTrack,
  videoMeta,
  cropMode,
  onCropModeChange,
  targetMb,
  onTargetMbChange,
  extraQuality,
  onToggleExtraQuality,
  sendToDiscord,
  onToggleSendToDiscord,
  webhooks,
  selectedWebhookIds,
  onToggleWebhook,
  onOpenWebhookModal,
  durationSeconds,
  onLoadVideo,
  onOpenLogs,
  onDropIt,
  onCancelEncode,
  isProcessing,
  canDrop,
  progressPercent,
  progress,
  queueCount = 0,
  onDropAll,
  isBatchProcessing = false,
  batchCurrentIndex = 1,
}) => {
  const duration = Math.max(1, Math.round(durationSeconds));
  const rawEstimatedBitrate = Math.round((targetMb * 8192 * 0.95) / duration);
  const isCapped = Boolean(videoMeta?.bitrate_kbps && rawEstimatedBitrate > videoMeta.bitrate_kbps);
  const estimatedBitrateKbps = isCapped && videoMeta?.bitrate_kbps
    ? videoMeta.bitrate_kbps
    : rawEstimatedBitrate;
  const activeWebhookCount = selectedWebhookIds.length;
  const isCustomOutputDir = Boolean(outputDir && defaultDir && outputDir !== defaultDir);
  const isPreset = TARGET_PRESETS.some((p) => p.targetMb === targetMb);
  const [isCustomMb, setIsCustomMb] = React.useState(!isPreset);
  const [customMbInput, setCustomMbInput] = React.useState(String(targetMb));

  // Sync custom input when targetMb changes from outside, but don't close custom mode if user has chosen Custom
  React.useEffect(() => {
    setCustomMbInput(String(targetMb));
  }, [targetMb]);

  const commitCustomMb = (rawVal?: string) => {
    const text = rawVal !== undefined ? rawVal : customMbInput;
    const parsed = parseInt(text, 10);
    if (!isNaN(parsed) && parsed > 0) {
      const clamped = Math.max(1, Math.min(4000, parsed));
      setCustomMbInput(String(clamped));
      if (clamped !== targetMb) {
        onTargetMbChange(clamped);
      }
    } else {
      setCustomMbInput(String(targetMb));
    }
  };

  const sourceTotalDur = videoMeta?.duration_seconds || durationSeconds;
  const estimatedLosslessMb = videoMeta?.file_size_bytes
    ? (videoMeta.file_size_bytes / (1024 * 1024)) * (durationSeconds / Math.max(0.5, sourceTotalDur))
    : (estimatedBitrateKbps * durationSeconds) / 8192;
  const isLosslessExceedingDiscord = exportMode === 'lossless' && estimatedLosslessMb > 10;

  const activeDirPath = outputDir || defaultDir || '~/Videos/GameDrop';
  const shortDirLabel = activeDirPath.split(/[/\\]/).filter(Boolean).slice(-2).join('/') || activeDirPath;

  const formatEta = (seconds?: number) => {
    if (seconds === undefined || seconds === null || seconds <= 0) return null;
    if (seconds >= 60) {
      const mins = Math.floor(seconds / 60);
      const secs = Math.floor(seconds % 60);
      return `${mins}m ${secs.toString().padStart(2, '0')}s left`;
    }
    return `${Math.ceil(seconds)}s left`;
  };

  return (
    <div className="flex flex-col h-full select-none">
      {/* Compact Sidebar Header + Inline Workflow Switcher */}
      <div className="px-3.5 py-2.5 border-b border-white/10 bg-[#151a24] flex items-center justify-between gap-2 flex-none">
        <div className="flex items-center gap-1.5">
          <Sliders className="w-3.5 h-3.5 text-primary" />
          <h2 className="text-[11px] font-bold tracking-wider uppercase text-white">
            Settings
          </h2>
        </div>

        {/* Inline Mode Switcher */}
        <div
          className={`grid grid-cols-2 gap-1 p-0.5 bg-black/40 border border-white/10 rounded-lg ${isProcessing ? 'opacity-50 pointer-events-none' : ''
            }`}
        >
          <button
            type="button"
            disabled={isProcessing}
            onClick={() => !isProcessing && onExportModeChange('compress')}
            className={`flex items-center justify-center gap-1 py-1 px-2.5 rounded-md text-[11px] font-semibold transition cursor-pointer disabled:cursor-not-allowed ${exportMode === 'compress'
              ? 'bg-primary text-slate-950 font-bold shadow-sm'
              : 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
              }`}
          >
            <HardDrive className="w-3 h-3" />
            <span>Compress</span>
          </button>
          <button
            type="button"
            disabled={isProcessing}
            onClick={() => !isProcessing && onExportModeChange('lossless')}
            className={`flex items-center justify-center gap-1 py-1 px-2.5 rounded-md text-[11px] font-semibold transition cursor-pointer disabled:cursor-not-allowed ${exportMode === 'lossless'
              ? 'bg-primary text-slate-950 font-bold shadow-sm'
              : 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
              }`}
            title="Stream copy without re-encoding (instant export, zero quality loss)"
          >
            <Zap className="w-3 h-3" />
            <span>Lossless</span>
          </button>
        </div>
      </div>

      {/* Compact Single-View Settings Body (Designed for zero-scroll fit) */}
      <div
        inert={isProcessing || undefined}
        className={`flex-1 overflow-y-auto px-3.5 py-2.5 space-y-2.5 custom-scrollbar transition-opacity ${isProcessing ? 'opacity-50 pointer-events-none select-none' : ''
          }`}
      >
        {/* 1. Clip Name & Save Folder Combined */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[10px]">
            <label className="font-semibold text-slate-300 uppercase tracking-wider">
              Clip Name &amp; Folder
            </label>
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className="font-mono text-slate-400 truncate max-w-[165px]"
                title={`Save location: ${activeDirPath}`}
              >
                {shortDirLabel}
              </span>
              {isCustomOutputDir && (
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={onResetOutputDir}
                  className="text-primary/80 hover:text-primary flex items-center gap-0.5 cursor-pointer disabled:cursor-not-allowed"
                  title="Reset to default GameDrop folder"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <input
              type="text"
              disabled={isProcessing}
              placeholder={
                videoMeta
                  ? `${videoMeta.file_name.replace(/\.[^/.]+$/, '')}_clip`
                  : 'Optional clip name...'
              }
              value={clipName}
              onChange={(e) => onClipNameChange(e.target.value)}
              className="flex-1 min-w-0 bg-white/5 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-primary focus:bg-white/[0.08] transition text-slate-100 placeholder:text-slate-600 disabled:cursor-not-allowed"
            />
            <button
              type="button"
              disabled={isProcessing}
              onClick={onSelectOutputDir}
              className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-primary transition flex items-center gap-1 text-[11px] font-medium flex-none cursor-pointer disabled:cursor-not-allowed"
              title={`Change output folder (${activeDirPath})`}
            >
              <FolderOpen className="w-3.5 h-3.5 text-primary" />
              <span>Output Folder</span>
            </button>
          </div>
        </div>

        {/* 2. Mode-Specific Controls */}
        {exportMode === 'lossless' ? (
          /* Lossless Mode: Single-Line Status Pill (No Output Format or multi-line filler blocks) */
          <div className="space-y-1.5">
            <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-primary/10 border border-primary/25">
              <span className="text-[11px] font-semibold text-slate-200 flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-primary fill-primary flex-none" />
                <span>Instant Stream Copy</span>
              </span>
              <span className="text-[11px] font-mono font-bold text-slate-950 px-2 py-0.5 rounded bg-primary">
                ~{estimatedLosslessMb.toFixed(1)} MB
              </span>
            </div>

            {estimatedLosslessMb > 10 && (
              <div className="text-[10px] text-amber-400/90 bg-amber-400/10 border border-amber-400/20 rounded-lg px-2.5 py-1 flex items-center gap-1.5">
                <Info className="w-3 h-3 flex-none" />
                <span>Exceeds 10MB Discord webhook limit • saves locally</span>
              </div>
            )}

            {/* Audio Mute Row in Lossless Mode */}
            <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-white/[0.03] border border-white/10">
              <span className="text-[11px] font-semibold text-slate-300 flex items-center gap-1.5">
                {muteAudio ? (
                  <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5 text-primary" />
                )}
                <span>Clip Audio</span>
              </span>
              <button
                type="button"
                onClick={() => onToggleMuteAudio(!muteAudio)}
                className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider transition cursor-pointer ${muteAudio
                  ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                  : 'bg-primary/15 text-primary border border-primary/30'
                  }`}
              >
                {muteAudio ? 'Muted' : 'Sound On'}
              </button>
            </div>
          </div>
        ) : (
          /* Compress Mode: Compact Aspect Ratio, Target Filesize, and 2-Col Quality + Audio Toggles */
          <>
            {/* Output Format (Single-line horizontal pills) */}
            <div className="space-y-1">
              <label className="text-[10px] font-semibold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                <Crop className="w-3 h-3 text-primary" />
                <span>Output Format</span>
              </label>
              <div className="grid grid-cols-3 gap-1 p-0.5 bg-white/[0.03] border border-white/10 rounded-lg">
                <button
                  type="button"
                  onClick={() => onCropModeChange('Original')}
                  className={`flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-md text-[11px] font-semibold transition cursor-pointer ${cropMode === 'Original'
                    ? 'bg-primary text-slate-950 font-bold shadow-sm'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
                    }`}
                >
                  <FileVideo className="w-3 h-3 flex-none" />
                  <span>Original</span>
                </button>
                <button
                  type="button"
                  onClick={() => onCropModeChange('Landscape16x9')}
                  className={`flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-md text-[11px] font-semibold transition cursor-pointer ${cropMode === 'Landscape16x9'
                    ? 'bg-primary text-slate-950 font-bold shadow-sm'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
                    }`}
                  title="Crop to 16:9 center widescreen"
                >
                  <Monitor className="w-3 h-3 flex-none" />
                  <span>16:9 Wide</span>
                </button>
                <button
                  type="button"
                  onClick={() => onCropModeChange('Vertical9x16')}
                  className={`flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-md text-[11px] font-semibold transition cursor-pointer ${cropMode === 'Vertical9x16'
                    ? 'bg-primary text-slate-950 font-bold shadow-sm'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
                    }`}
                  title="Crop to 9:16 vertical (Shorts / TikTok)"
                >
                  <Smartphone className="w-3 h-3 flex-none" />
                  <span>9:16 Vert</span>
                </button>
              </div>
            </div>

            {/* Target Filesize */}
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-[10px] font-semibold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                  <HardDrive className="w-3 h-3 text-primary" />
                  <span>Target Size</span>
                </label>
                <span className="text-[10px] text-slate-400 font-mono">
                  ~{estimatedBitrateKbps} kbps{' '}
                  {isCapped && <span className="text-primary text-[9px] font-semibold">(capped)</span>}
                </span>
              </div>

              <div className="grid grid-cols-6 gap-1">
                {TARGET_PRESETS.map((p) => {
                  const isSelected = !isCustomMb && targetMb === p.targetMb;
                  return (
                    <button
                      key={p.targetMb}
                      type="button"
                      onClick={() => {
                        setIsCustomMb(false);
                        onTargetMbChange(p.targetMb);
                      }}
                      className={`py-1 px-0.5 rounded-lg text-[11px] font-semibold transition border text-center cursor-pointer ${isSelected
                        ? 'bg-primary border-primary text-slate-950 font-bold shadow-sm'
                        : 'bg-white/5 border-white/5 hover:bg-white/10 text-slate-300'
                        }`}
                    >
                      {p.label.replace(' MB', 'M')}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    setIsCustomMb(true);
                    commitCustomMb();
                  }}
                  className={`py-1 px-0.5 rounded-lg text-[11px] font-semibold transition border text-center cursor-pointer ${isCustomMb
                    ? 'bg-primary border-primary text-slate-950 font-bold shadow-sm'
                    : 'bg-white/5 border-white/5 hover:bg-white/10 text-slate-300'
                    }`}
                >
                  Custom
                </button>
              </div>

              {isCustomMb && (
                <div className="flex items-center justify-between gap-2 bg-white/5 border border-white/10 rounded-lg px-2.5 py-1 mt-1">
                  <span className="text-[10px] text-slate-300 font-medium">Custom Size:</span>
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      min={1}
                      max={4000}
                      value={customMbInput}
                      onChange={(e) => {
                        setCustomMbInput(e.target.value);
                      }}
                      onBlur={() => {
                        commitCustomMb();
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          commitCustomMb();
                          (e.target as HTMLInputElement).blur();
                        }
                      }}
                      className="w-16 bg-white/10 border border-white/15 rounded px-1.5 py-0.5 text-xs text-white font-mono focus:outline-none focus:border-primary text-center"
                      placeholder="MB"
                    />
                    <span className="text-[10px] font-mono text-slate-400">MB</span>
                  </div>
                </div>
              )}

              {targetMb > 10 && (
                <div className="text-[10px] text-amber-400/90 bg-amber-400/10 border border-amber-400/20 rounded-lg px-2 py-1 flex items-center gap-1.5">
                  <Info className="w-3 h-3 flex-none" />
                  <span>&gt;10MB exceeds Discord limit • saves locally</span>
                </div>
              )}
            </div>

            {/* 2-Column Side-by-Side Toggles: Extra Quality + Audio Mute */}
            <div className="grid grid-cols-2 gap-1.5">
              {/* Extra Quality Toggle */}
              <button
                type="button"
                onClick={() => onToggleExtraQuality(!extraQuality)}
                className={`flex items-center justify-between px-2.5 py-2 rounded-xl border transition cursor-pointer text-left ${extraQuality
                  ? 'bg-primary/10 border-primary/40 text-slate-100'
                  : 'bg-white/[0.03] border-white/10 text-slate-400 hover:text-slate-200 hover:bg-white/[0.06]'
                  }`}
                title="Best for fast movement"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <Sparkles
                    size={13}
                    className={extraQuality ? 'text-primary fill-primary flex-none' : 'text-slate-400 flex-none'}
                  />
                  <div className="min-w-0">
                    <span className="text-[11px] font-semibold block truncate">Extra Quality</span>
                  </div>
                </div>
                <span
                  className={`text-[9px] px-1.5 py-0.5 rounded font-bold uppercase ${extraQuality ? 'bg-primary text-slate-950' : 'bg-white/5 text-slate-500'
                    }`}
                >
                  {extraQuality ? 'ON' : 'OFF'}
                </span>
              </button>

              {/* Audio Toggle */}
              <button
                type="button"
                onClick={() => onToggleMuteAudio(!muteAudio)}
                className={`flex items-center justify-between px-2.5 py-2 rounded-xl border transition cursor-pointer text-left ${muteAudio
                  ? 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                  : 'bg-white/[0.03] border-white/10 text-slate-200 hover:bg-white/[0.06]'
                  }`}
                title={muteAudio ? 'Audio is muted in exported clip' : 'Audio is enabled'}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  {muteAudio ? (
                    <VolumeX size={13} className="text-rose-400 flex-none" />
                  ) : (
                    <Volume2 size={13} className="text-primary flex-none" />
                  )}
                  <span className="text-[11px] font-semibold truncate">
                    {muteAudio ? 'Muted' : 'Audio'}
                  </span>
                </div>
                <span
                  className={`text-[9px] px-1.5 py-0.5 rounded font-bold uppercase ${muteAudio ? 'bg-rose-500/20 text-rose-300' : 'bg-primary/15 text-primary'
                    }`}
                >
                  {muteAudio ? 'OFF' : 'ON'}
                </span>
              </button>
            </div>
          </>
        )}

        {/* Multi-Track Audio Selector (shown when clip has >1 audio streams and is not muted) */}
        {videoMeta?.audio_tracks && videoMeta.audio_tracks.length > 1 && !muteAudio && (
          <div className="px-2.5 py-1.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-1">
            <span className="text-[9px] text-slate-400 font-semibold uppercase tracking-wider block">
              Audio Track ({videoMeta.audio_tracks.length} streams):
            </span>
            <div className="flex flex-wrap gap-1">
              {videoMeta.audio_tracks.map((track) => {
                const isSelected =
                  selectedAudioTrackIndex === track.index ||
                  (selectedAudioTrackIndex === null && track.index === 0);
                return (
                  <button
                    key={track.index}
                    type="button"
                    onClick={() => onSelectAudioTrack(track.index)}
                    className={`px-2 py-1 rounded-md text-[10px] transition cursor-pointer border flex items-center gap-1 ${isSelected
                      ? 'bg-primary/15 border-primary/40 text-primary font-bold'
                      : 'bg-white/5 border-transparent text-slate-400 hover:text-slate-200'
                      }`}
                  >
                    <span className="truncate max-w-[110px]">
                      #{track.index + 1}
                      {track.title ? ` ${track.title}` : ` (${track.codec_name})`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 3. Discord Destinations (Compact Card) */}
        <div className="p-2.5 rounded-xl bg-white/[0.02] border border-white/10 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                if (!sendToDiscord && isLosslessExceedingDiscord) {
                  onExportModeChange('compress');
                  onTargetMbChange(10);
                  onToggleSendToDiscord(true);
                } else {
                  onToggleSendToDiscord(!sendToDiscord);
                }
              }}
              className="flex items-center gap-2 text-left flex-1 min-w-0 cursor-pointer"
            >
              <div
                className={`w-6 h-6 rounded-lg flex items-center justify-center flex-none ${sendToDiscord ? 'bg-primary text-slate-950 font-bold' : 'bg-white/10 text-slate-400'
                  }`}
              >
                <MessageSquare size={12} className={sendToDiscord ? 'fill-current' : ''} />
              </div>
              <div className="min-w-0">
                <span className="text-xs font-semibold text-slate-100 block leading-tight">
                  Send to Discord
                </span>
                <span className="text-[10px] text-slate-400 block truncate">
                  {sendToDiscord
                    ? `${activeWebhookCount} channel${activeWebhookCount === 1 ? '' : 's'} active`
                    : isLosslessExceedingDiscord
                      ? `>10MB (Click to Compress)`
                      : 'Save locally only'}
                </span>
              </div>
            </button>

            <div className="flex items-center gap-1.5 flex-none">
              <button
                type="button"
                onClick={onOpenWebhookModal}
                className="text-[10px] px-2 py-1 rounded-md bg-white/5 hover:bg-white/10 text-primary border border-white/10 font-medium cursor-pointer"
              >
                Manage
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!sendToDiscord && isLosslessExceedingDiscord) {
                    onExportModeChange('compress');
                    onTargetMbChange(10);
                    onToggleSendToDiscord(true);
                  } else {
                    onToggleSendToDiscord(!sendToDiscord);
                  }
                }}
                className={`text-[9px] px-2 py-1 rounded font-bold uppercase tracking-wider cursor-pointer ${sendToDiscord ? 'bg-primary text-slate-950' : 'bg-white/5 text-slate-500'
                  }`}
              >
                {sendToDiscord ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>

          {/* Active Webhook Channels (When ON) */}
          {sendToDiscord && (
            <div className="pt-1 border-t border-white/5">
              {webhooks.length === 0 ? (
                <button
                  type="button"
                  onClick={onOpenWebhookModal}
                  className="w-full py-1.5 px-2.5 rounded-lg border border-dashed border-white/15 text-center text-[11px] text-primary hover:bg-white/5 transition cursor-pointer"
                >
                  + Add Discord Webhook URL
                </button>
              ) : (
                <div className="flex flex-wrap gap-1 max-h-20 overflow-y-auto custom-scrollbar">
                  {webhooks.map((w) => {
                    const isSelected = selectedWebhookIds.includes(w.id);
                    return (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => onToggleWebhook(w.id)}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-medium border transition cursor-pointer flex items-center gap-1 ${isSelected
                          ? 'bg-primary/15 border-primary/40 text-primary'
                          : 'bg-white/[0.03] border-white/10 text-slate-400 hover:text-slate-200'
                          }`}
                      >
                        {isSelected ? <Check size={9} className="text-primary" /> : <span className="opacity-40">+</span>}
                        <span className="truncate max-w-[115px]">{w.name}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Pinned Bottom Action Dock */}
      <div className="p-3 border-t border-white/10 bg-[#151a24] flex-none space-y-2">
        {/* Secondary Action Row: Load Video & View Logs */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onLoadVideo}
            disabled={isProcessing}
            className="flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 hover:border-white/20 text-slate-200 transition text-xs font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Upload className="w-3.5 h-3.5 text-primary" />
            <span>Load Video</span>
          </button>

          <button
            type="button"
            onClick={onOpenLogs}
            className="flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 hover:border-white/20 text-slate-200 transition text-xs font-semibold cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5 text-primary" />
            <span>View Logs</span>
          </button>
        </div>

        {/* Primary Action Button: DROP ALL (if queue > 1) or DROP IT, plus Cancel when processing */}
        {isProcessing ? (
          <div className="flex items-center gap-2">
            <div className="flex-1 py-2.5 px-3 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center gap-2 text-xs font-bold text-slate-200 min-w-0">
              <Loader2 className="w-4 h-4 animate-spin text-primary flex-none" />
              <span className="truncate">
                {isBatchProcessing
                  ? `Clip ${batchCurrentIndex}/${queueCount}${progressPercent ? ` (${Math.round(progressPercent)}%)` : ''
                  }`
                  : exportMode === 'lossless'
                    ? 'Cutting Losslessly...'
                    : progressPercent
                      ? `Encoding ${Math.round(progressPercent)}%${formatEta(progress?.eta_seconds) ? ` • ${formatEta(progress?.eta_seconds)}` : ''
                      }`
                      : 'Encoding...'}
              </span>
            </div>
            {onCancelEncode && (
              <button
                type="button"
                onClick={onCancelEncode}
                className="py-2.5 px-3 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-300 hover:text-white text-xs font-bold uppercase tracking-wider flex items-center gap-1 transition cursor-pointer flex-none"
                title="Cancel current encode"
              >
                <XCircle className="w-4 h-4" />
                <span>Cancel</span>
              </button>
            )}
          </div>
        ) : queueCount > 1 && onDropAll ? (
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={onDropAll}
              className="w-full py-2.5 px-4 rounded-xl flex items-center justify-center gap-2 shadow-lg transition-all font-black text-xs uppercase tracking-widest cursor-pointer bg-primary text-slate-950 shadow-primary/20 hover:brightness-105 active:scale-[0.99]"
            >
              <Zap className="w-4 h-4 fill-slate-950 text-slate-950" />
              <span className="text-slate-950">Drop All In Queue ({queueCount} Clips)</span>
            </button>

            <button
              type="button"
              onClick={onDropIt}
              disabled={!canDrop}
              className="w-full py-1 px-3 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white transition text-[11px] font-mono font-bold tracking-wider text-center cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Drop Active Clip Only
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onDropIt}
            disabled={!canDrop}
            className={`w-full py-2.5 px-4 rounded-xl flex items-center justify-center gap-2 shadow-lg transition-all font-black text-xs uppercase tracking-widest cursor-pointer ${!canDrop
              ? 'bg-gray-800/80 opacity-50 cursor-not-allowed border border-white/5 text-slate-400'
              : 'bg-primary text-slate-950 shadow-primary/20 hover:brightness-105 active:scale-[0.99]'
              }`}
          >
            <Zap className="w-4 h-4 fill-slate-950 text-slate-950" />
            <span className="text-slate-950">
              {exportMode === 'lossless'
                ? sendToDiscord && activeWebhookCount > 0
                  ? `Lossless Cut & Drop (${activeWebhookCount})`
                  : 'Lossless Cut (Instant)'
                : sendToDiscord && activeWebhookCount > 0
                  ? `Drop It (${activeWebhookCount} channel${activeWebhookCount > 1 ? 's' : ''})`
                  : 'Drop It (Save Locally)'}
            </span>
          </button>
        )}
      </div>
    </div>
  );
});
