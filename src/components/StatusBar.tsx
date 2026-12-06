import React from 'react';
import { FolderOpen } from 'lucide-react';
import { GpuInfo } from '../types';

interface StatusBarProps {
  status: string;
  isError?: boolean;
  gpuInfo: GpuInfo | null;
  autoSaveEnabled?: boolean;
  lastSavedPath?: string | null;
  onRevealFolder?: () => void;
}

export const StatusBar: React.FC<StatusBarProps> = ({
  status,
  isError = false,
  gpuInfo,
  lastSavedPath,
  onRevealFolder,
}) => {
  const getEncoderString = () => {
    if (!gpuInfo) return 'ENC: DETECTING...';
    if (gpuInfo.is_steam_deck) return 'ENC: VA-API (STEAM DECK)';
    if (gpuInfo.recommended_encoder === 'h264_nvenc') return 'ENC: NVENC H.264';
    if (gpuInfo.recommended_encoder === 'h264_amf') return 'ENC: AMF H.264';
    if (gpuInfo.recommended_encoder === 'h264_vaapi') return 'ENC: VA-API H.264';
    if (gpuInfo.recommended_encoder === 'h264_qsv') return 'ENC: QSV H.264';
    return 'ENC: CPU LIBX264';
  };

  return (
    <footer className="px-6 py-3 bg-[#0d1017]/90 border-t border-white/10 flex items-center justify-between select-none flex-none">
      <div className="flex items-center gap-2">
        <span
          className={`w-2 h-2 rounded-full ${isError
            ? 'bg-rose-500'
            : status.toLowerCase().includes('processing') || status.toLowerCase().includes('encoding') || status.toLowerCase().includes('compressing') || status.toLowerCase().includes('uploading')
              ? 'bg-amber-400 animate-pulse'
              : 'bg-primary shadow-[0_0_8px_rgba(204,255,0,0.7)]'
            }`}
        />
        <span className={`text-[11px] font-mono font-medium uppercase tracking-widest ${isError ? 'text-rose-400 opacity-100' : 'text-slate-300'}`}>
          Status: {status}
        </span>

        {lastSavedPath && onRevealFolder && (
          <button
            type="button"
            onClick={onRevealFolder}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-primary/15 hover:bg-primary/25 border border-primary/30 text-primary text-[10px] font-semibold tracking-wider uppercase transition cursor-pointer active:scale-95 ml-2"
            title={`Show ${lastSavedPath} in file manager`}
          >
            <FolderOpen className="w-3 h-3" />
            <span>Show in Folder</span>
          </button>
        )}
      </div>

      <div className="text-[10px] flex gap-4 uppercase font-mono font-bold tracking-tight text-primary/80">
        <span>{getEncoderString()}</span>
      </div>
    </footer>
  );
};

