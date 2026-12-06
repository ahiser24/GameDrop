export interface AudioTrackInfo {
  index: number;
  stream_index: number;
  codec_name: string;
  channels: number;
  channel_layout?: string;
  language?: string;
  title?: string;
}

export interface VideoMetadata {
  file_path: string;
  preview_path: string;
  file_name: string;
  file_size_bytes: number;
  duration_seconds: number;
  width: number;
  height: number;
  fps: number;
  video_codec: string;
  audio_codec?: string;
  is_remuxed: boolean;
  bitrate_kbps?: number;
  audio_tracks?: AudioTrackInfo[];
}

export interface GpuInfo {
  gpu_type: string;
  recommended_encoder: string;
  is_steam_deck: boolean;
  vaapi_supported: boolean;
  details: string;
}

export interface TranscodeProgress {
  percent: number;
  status: string;
  current_pass: number;
  total_passes: number;
  eta_seconds?: number;
  speed?: string;
}

export interface TranscodeResult {
  output_path: string;
  final_size_bytes: number;
  used_fallback: boolean;
  duration_seconds: number;
}

export interface WebhookItem {
  id: string;
  name: string;
  url: string;
  bot_name?: string;
  avatar_url?: string;
}

export type CropMode = 'Original' | 'Vertical9x16' | 'Landscape16x9';
export type ExportMode = 'compress' | 'lossless';

export interface QueueItem {
  id: string;
  filePath: string;
  fileName: string;
  meta: VideoMetadata | null;
  startTime: number;
  endTime: number;
  clipName: string;
  targetMb: number;
  cropMode: CropMode;
  exportMode: ExportMode;
  extraQuality: boolean;
  muteAudio: boolean;
  selectedAudioTrackIndex: number | null;
  outputDir?: string;
  status: 'queued' | 'processing' | 'done' | 'error';
  progressPercent?: number;
  outputPath?: string;
  errorMessage?: string;
}

export interface Preset {
  label: string;
  targetMb: number;
  description: string;
}

export const TARGET_PRESETS: Preset[] = [
  { label: '8 MB', targetMb: 8, description: "Discord Free Limit (Legacy)" },
  { label: '10 MB', targetMb: 10, description: "Discord Free Limit" },
  { label: '25 MB', targetMb: 25, description: "Discord Nitro Classic" },
  { label: '50 MB', targetMb: 50, description: "Discord Nitro Standard" },
  { label: '100 MB', targetMb: 100, description: "High Quality" },
];
