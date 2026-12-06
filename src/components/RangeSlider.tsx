import React, { useRef, useState, useEffect, useCallback, forwardRef, useImperativeHandle } from 'react';

export interface RangeSliderHandle {
  updatePlayhead: (time: number) => void;
}

interface RangeSliderProps {
  duration: number;
  startTime: number;
  endTime: number;
  disabled?: boolean;
  onRangeChange: (start: number, end: number) => void;
  onSeek: (time: number) => void;
}

export const RangeSlider = forwardRef<RangeSliderHandle, RangeSliderProps>(
  ({ duration, startTime, endTime, disabled = false, onRangeChange, onSeek }, ref) => {
    const trackRef = useRef<HTMLDivElement>(null);
    const playheadRef = useRef<HTMLDivElement>(null);
    const [dragging, setDragging] = useState<'start' | 'end' | 'playhead' | null>(null);

    useEffect(() => {
      if (disabled && dragging) {
        setDragging(null);
      }
    }, [disabled, dragging]);

    const updatePlayhead = useCallback(
      (time: number) => {
        if (!playheadRef.current) return;
        const pct = duration > 0 ? Math.max(0, Math.min(100, (time / duration) * 100)) : 0;
        playheadRef.current.style.left = `${pct}%`;
      },
      [duration]
    );

    useImperativeHandle(ref, () => ({
      updatePlayhead,
    }));

    const formatTimestamp = (seconds: number) => {
      if (!seconds || isNaN(seconds) || seconds < 0) return '00:00:00';
      const hrs = Math.floor(seconds / 3600);
      const mins = Math.floor((seconds % 3600) / 60);
      const secs = Math.floor(seconds % 60);

      const pad = (n: number) => n.toString().padStart(2, '0');
      return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
    };

    const getTimeFromEvent = useCallback(
      (e: MouseEvent | React.MouseEvent) => {
        if (!trackRef.current || duration <= 0) return 0;
        const rect = trackRef.current.getBoundingClientRect();
        const pos = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        return pos * duration;
      },
      [duration]
    );

    useEffect(() => {
      const handleMouseMove = (e: MouseEvent) => {
        if (!dragging) return;
        const time = getTimeFromEvent(e);

        if (dragging === 'start') {
          const newStart = Math.max(0, Math.min(time, endTime - 0.5));
          onRangeChange(newStart, endTime);
          updatePlayhead(newStart);
          onSeek(newStart);
        } else if (dragging === 'end') {
          const newEnd = Math.min(duration, Math.max(time, startTime + 0.5));
          onRangeChange(startTime, newEnd);
          updatePlayhead(newEnd);
          onSeek(newEnd);
        } else if (dragging === 'playhead') {
          const newTime = Math.max(startTime, Math.min(endTime, time));
          updatePlayhead(newTime);
          onSeek(newTime);
        }
      };

      const handleMouseUp = () => {
        setDragging(null);
      };

      if (dragging) {
        window.addEventListener('mousemove', handleMouseMove);
        window.addEventListener('mouseup', handleMouseUp);
      }

      return () => {
        window.removeEventListener('mousemove', handleMouseMove);
        window.removeEventListener('mouseup', handleMouseUp);
      };
    }, [dragging, startTime, endTime, duration, getTimeFromEvent, onRangeChange, onSeek, updatePlayhead]);

    const handleTrackMouseDown = (e: React.MouseEvent) => {
      if (disabled) return;
      const time = getTimeFromEvent(e);
      const clamped = Math.max(startTime, Math.min(endTime, time));
      updatePlayhead(clamped);
      onSeek(clamped);
      setDragging('playhead');
    };

    const startPercent = duration > 0 ? (startTime / duration) * 100 : 0;
    const endPercent = duration > 0 ? (endTime / duration) * 100 : 100;

    return (
      <div className={`space-y-1.5 pt-0.5 w-full select-none flex-none ${disabled ? 'opacity-50 pointer-events-none' : ''}`}>
        <div className="flex justify-between items-center text-[11px] font-mono opacity-80 px-1">
          <span className="text-slate-400">{formatTimestamp(0)}</span>
          <div className="flex items-center gap-2.5 px-3 py-0.5 rounded-full border border-primary/30 bg-primary/10 text-primary font-mono text-[10px] font-bold tracking-tight">
            <span>START: {formatTimestamp(startTime)}</span>
            <span className="opacity-30">|</span>
            <span>END: {formatTimestamp(endTime)}</span>
          </div>
          <span className="text-slate-400">{formatTimestamp(duration)}</span>
        </div>

        <div
          ref={trackRef}
          onMouseDown={handleTrackMouseDown}
          className={`relative h-6 flex items-center group ${disabled ? 'cursor-not-allowed' : 'cursor-pointer'}`}
        >
          <div className="absolute inset-0 h-2 my-auto bg-slate-800 rounded-full w-full"></div>

          {/* Active Track (without expensive dynamic blur filter) */}
          <div
            className="absolute h-2 my-auto bg-primary rounded-full pointer-events-none"
            style={{
              left: `${startPercent}%`,
              width: `${Math.max(0, endPercent - startPercent)}%`,
            }}
          ></div>

          {/* Playhead Marker (updated directly via ref for 0-rerender 60fps playback) */}
          <div
            ref={playheadRef}
            className="absolute top-1/2 -translate-y-1/2 w-0.5 h-4 bg-white z-10 pointer-events-none"
            style={{ left: `${startPercent}%`, willChange: 'left' }}
          />

          {/* Left Handle */}
          <div
            onMouseDown={(e) => {
              e.stopPropagation();
              if (!disabled) setDragging('start');
            }}
            className="absolute -ml-1 top-1/2 -translate-y-1/2 w-2 h-6 bg-primary rounded-full cursor-ew-resize border border-black/40 z-20 hover:scale-110 transition-transform"
            style={{ left: `${startPercent}%` }}
          ></div>

          {/* Right Handle */}
          <div
            onMouseDown={(e) => {
              e.stopPropagation();
              if (!disabled) setDragging('end');
            }}
            className="absolute -ml-1 top-1/2 -translate-y-1/2 w-2 h-6 bg-primary rounded-full cursor-ew-resize border border-black/40 z-20 hover:scale-110 transition-transform"
            style={{ left: `${endPercent}%` }}
          ></div>
        </div>
      </div>
    );
  }
);
