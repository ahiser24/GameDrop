import React from 'react';
import { GpuInfo } from '../types';
import { APP_VERSION } from '../version';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { Minus, Square, X, Bell, BellOff } from 'lucide-react';

interface HeaderProps {
  gpuInfo: GpuInfo | null;
  notificationsEnabled: boolean;
  onToggleNotifications: () => void;
}

export const Header: React.FC<HeaderProps> = React.memo(({
  gpuInfo,
  notificationsEnabled,
  onToggleNotifications,
}) => {
  const getGpuDisplay = () => {
    if (!gpuInfo) return 'DETECTING...';
    if (gpuInfo.is_steam_deck) return 'GPU: STEAM DECK (VA-API)';
    if (gpuInfo.gpu_type.includes('NVIDIA')) return 'GPU: NVIDIA';
    if (gpuInfo.gpu_type.includes('AMD')) return 'GPU: AMD';
    if (gpuInfo.gpu_type.includes('Intel')) return 'GPU: INTEL';
    if (gpuInfo.gpu_type.includes('VA-API')) return 'GPU: VA-API';
    return 'GPU: CPU LIBX264';
  };

  const handleMinimize = (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      getCurrentWindow().minimize();
    } catch (err) {
      console.error('Failed to minimize window', err);
    }
  };

  const handleToggleMaximize = (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      getCurrentWindow().toggleMaximize();
    } catch (err) {
      console.error('Failed to toggle maximize window', err);
    }
  };

  const handleClose = (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      getCurrentWindow().close();
    } catch (err) {
      console.error('Failed to close window', err);
    }
  };

  return (
    <header
      data-tauri-drag-region
      onDoubleClick={handleToggleMaximize}
      className="flex items-center justify-between px-5 py-2.5 border-b border-white/10 bg-[#0d1017] flex-none select-none"
    >
      {/* Brand & Version */}
      <div data-tauri-drag-region className="flex items-center gap-3">
        <div className="w-8 h-8 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center p-1 shadow-md shadow-primary/20">
          <img
            src="/logo.png"
            alt="Game Drop Logo"
            className="w-full h-full object-contain filter drop-shadow-[0_0_6px_rgba(204,255,0,0.5)]"
          />
        </div>
        <div data-tauri-drag-region className="flex items-baseline gap-2">
          <h1 data-tauri-drag-region className="text-sm font-black tracking-wider uppercase text-white">
            Game Drop
          </h1>
          <span className="text-[10px] font-bold text-primary font-mono tracking-tight bg-primary/10 px-1.5 py-0.5 rounded border border-primary/20">
            {APP_VERSION}
          </span>
        </div>
      </div>

      {/* Right Controls: GPU & Custom Window Controls */}
      <div className="flex items-center gap-3">
        <div
          className="flex items-center gap-2 px-2.5 py-1 bg-white/5 rounded-full border border-white/5"
          title={gpuInfo?.details || 'Hardware detection active'}
        >
          <span className="w-2 h-2 rounded-full bg-primary shadow-[0_0_8px_rgba(204,255,0,0.8)]"></span>
          <span className="text-[10px] uppercase font-mono font-bold tracking-wider text-slate-300 opacity-80">
            {getGpuDisplay()}
          </span>
        </div>

        {/* Desktop Notifications Toggle */}
        <button
          type="button"
          onClick={onToggleNotifications}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full border transition cursor-pointer text-[10px] font-mono font-bold tracking-wider ${notificationsEnabled
            ? 'bg-primary/10 border-primary/30 text-primary shadow-[0_0_10px_rgba(204,255,0,0.15)] hover:bg-primary/20'
            : 'bg-white/5 border-white/5 text-slate-400 hover:text-white hover:bg-white/10'
            }`}
          title={
            notificationsEnabled
              ? 'Desktop Notifications: ON'
              : 'Desktop Notifications: OFF'
          }
        >
          {notificationsEnabled ? (
            <Bell className="w-3.5 h-3.5 text-primary" />
          ) : (
            <BellOff className="w-3.5 h-3.5 text-slate-500" />
          )}
        </button>

        {/* Window action buttons */}
        <div className="flex items-center gap-0.5 border-l border-white/10 pl-2">
          <button
            type="button"
            onClick={handleMinimize}
            className="w-7 h-7 flex items-center justify-center rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
            title="Minimize"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleToggleMaximize}
            className="w-7 h-7 flex items-center justify-center rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
            title="Maximize"
          >
            <Square className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={handleClose}
            className="w-7 h-7 flex items-center justify-center rounded-md text-slate-400 hover:text-rose-300 hover:bg-rose-500/20 transition cursor-pointer"
            title="Close"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
});
