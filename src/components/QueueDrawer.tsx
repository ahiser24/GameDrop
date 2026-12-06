import React from 'react';
import {
  Layers,
  Plus,
  Trash2,
  FolderOpen,
  ChevronUp,
  ChevronDown,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Clock,
  Film,
} from 'lucide-react';
import { QueueItem, TranscodeProgress } from '../types';

interface QueueDrawerProps {
  queue: QueueItem[];
  activeItemId: string | null;
  onSelectActiveItem: (id: string) => void;
  onRemoveItem: (id: string) => void;
  onClearCompleted: () => void;
  onAddClips: () => void;
  onRevealFolder: (path: string) => void;
  isProcessing: boolean;
  isExpanded: boolean;
  onToggleExpanded: () => void;
  progress?: TranscodeProgress | null;
}

export const QueueDrawer: React.FC<QueueDrawerProps> = ({
  queue,
  activeItemId,
  onSelectActiveItem,
  onRemoveItem,
  onClearCompleted,
  onAddClips,
  onRevealFolder,
  isProcessing,
  isExpanded,
  onToggleExpanded,
  progress,
}) => {
  if (queue.length === 0) {
    return null;
  }

  const doneCount = queue.filter((q) => q.status === 'done').length;
  const queuedCount = queue.filter((q) => q.status === 'queued').length;
  const processingItem = queue.find((q) => q.status === 'processing');

  const formatTime = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const remainder = Math.floor(secs % 60);
    return `${mins}:${remainder.toString().padStart(2, '0')}`;
  };

  return (
    <div className="w-full flex-none bg-[#111620] border border-white/10 rounded-xl overflow-hidden shadow-lg transition-all duration-200">
      {/* Drawer Header Bar */}
      <div className="flex items-center justify-between px-3.5 py-2 bg-white/5 border-b border-white/5 select-none">
        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-primary/10 border border-primary/25 text-primary text-[11px] font-mono font-bold tracking-wider">
            <Layers className="w-3.5 h-3.5" />
            <span>QUEUE ({queue.length})</span>
          </div>

          <span className="text-[11px] font-mono text-slate-400">
            {processingItem ? (
              <span className="text-primary font-semibold flex items-center gap-1">
                <Loader2 className="w-3 h-3 animate-spin" />
                Encoding: {processingItem.clipName || processingItem.fileName}
                {progress?.eta_seconds && progress.eta_seconds > 0 ? (
                  <span className="text-slate-400 font-normal">
                    •{' '}
                    {progress.eta_seconds >= 60
                      ? `${Math.floor(progress.eta_seconds / 60)}m ${Math.floor(progress.eta_seconds % 60)}s left`
                      : `${Math.ceil(progress.eta_seconds)}s left`}
                  </span>
                ) : null}
              </span>
            ) : (
              <span>
                {queuedCount} queued • {doneCount} completed
              </span>
            )}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {doneCount > 0 && !isProcessing && (
            <button
              type="button"
              onClick={onClearCompleted}
              className="text-[10px] font-mono text-slate-400 hover:text-white px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 transition cursor-pointer"
            >
              Clear Done ({doneCount})
            </button>
          )}

          <button
            type="button"
            onClick={onAddClips}
            disabled={isProcessing}
            className="flex items-center gap-1 px-2.5 py-1 rounded bg-white/10 hover:bg-white/15 text-slate-200 hover:text-white text-xs font-mono font-bold transition cursor-pointer disabled:opacity-50"
            title="Add more videos to queue"
          >
            <Plus className="w-3.5 h-3.5 text-primary" />
            <span>Add Clips</span>
          </button>

          <button
            type="button"
            onClick={onToggleExpanded}
            className="p-1 rounded text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
            title={isExpanded ? 'Collapse Queue' : 'Expand Queue'}
          >
            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Queue Items Horizontal Carousel */}
      {isExpanded && (
        <div className="p-2.5 flex items-stretch gap-2.5 overflow-x-auto custom-scrollbar max-h-36">
          {queue.map((item, index) => {
            const isActive = item.id === activeItemId;
            const clipDuration = Math.max(0.1, item.endTime - item.startTime);

            return (
              <div
                key={item.id}
                onClick={() => !isProcessing && onSelectActiveItem(item.id)}
                className={`flex-none w-56 p-2 rounded-lg border transition-all duration-150 flex flex-col justify-between relative group ${isProcessing ? 'cursor-not-allowed opacity-80' : 'cursor-pointer'
                  } ${isActive
                    ? 'border-primary/80 bg-primary/10 shadow-[0_0_12px_rgba(204,255,0,0.18)] ring-1 ring-primary/40'
                    : 'border-white/10 bg-[#161d2a]/80 hover:border-white/20 hover:bg-[#1a2332]'
                  }`}
              >
                {/* Top: Index & Status badge */}
                <div className="flex items-center justify-between gap-1 mb-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-mono font-bold text-slate-500">
                      #{index + 1}
                    </span>
                    <span
                      className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded flex items-center gap-1 ${item.status === 'processing'
                        ? 'bg-primary/20 text-primary border border-primary/30 animate-pulse'
                        : item.status === 'done'
                          ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                          : item.status === 'error'
                            ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                            : 'bg-white/5 text-slate-300 border border-white/10'
                        }`}
                    >
                      {item.status === 'processing' && <Loader2 className="w-2.5 h-2.5 animate-spin" />}
                      {item.status === 'done' && <CheckCircle2 className="w-2.5 h-2.5" />}
                      {item.status === 'error' && <AlertCircle className="w-2.5 h-2.5" />}
                      {item.status === 'queued' && <Clock className="w-2.5 h-2.5 text-slate-400" />}
                      <span className="uppercase tracking-wider">
                        {item.status === 'processing'
                          ? `${item.progressPercent || 0}%${progress?.eta_seconds && progress.eta_seconds > 0
                            ? ` (${Math.ceil(progress.eta_seconds)}s)`
                            : ''
                          }`
                          : item.status}
                      </span>
                    </span>
                  </div>

                  {/* Actions: Reveal Folder / Remove */}
                  <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                    {item.status === 'done' && item.outputPath && (
                      <button
                        type="button"
                        onClick={() => onRevealFolder(item.outputPath!)}
                        className="p-1 rounded text-emerald-400 hover:text-white hover:bg-emerald-500/20 transition cursor-pointer"
                        title="Show in folder"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {!isProcessing && (
                      <button
                        type="button"
                        onClick={() => onRemoveItem(item.id)}
                        className="p-1 rounded text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                        title="Remove clip from queue"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Middle: Title */}
                <div className="mb-1.5">
                  <div className="flex items-center gap-1">
                    <Film className={`w-3 h-3 flex-none ${isActive ? 'text-primary' : 'text-slate-400'}`} />
                    <span
                      className="text-xs font-bold text-white truncate leading-tight"
                      title={item.clipName || item.fileName}
                    >
                      {item.clipName || item.fileName}
                    </span>
                  </div>
                </div>

                {/* Bottom: Trims & Target Mode Info */}
                <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 pt-1 border-t border-white/5">
                  <span>
                    {formatTime(item.startTime)} - {formatTime(item.endTime)} ({clipDuration.toFixed(1)}s)
                  </span>
                  <span
                    className={`font-bold ${item.exportMode === 'lossless' ? 'text-amber-400' : 'text-primary'
                      }`}
                  >
                    {item.exportMode === 'lossless' ? 'Lossless' : `${item.targetMb}MB`}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
