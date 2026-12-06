import React from 'react';
import { X, Copy, Check, Terminal } from 'lucide-react';

interface LogsModalProps {
  isOpen: boolean;
  onClose: () => void;
  logs: string[];
  onClear: () => void;
}

export const LogsModal: React.FC<LogsModalProps> = ({ isOpen, onClose, logs, onClear }) => {
  const [copied, setCopied] = React.useState(false);

  if (!isOpen) return null;

  const handleCopy = () => {
    navigator.clipboard.writeText(logs.join('\n'));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 select-none animate-in fade-in duration-150">
      <div className="w-full max-w-2xl bg-[#0f141d] border border-white/10 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[80vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10 bg-[#131924]">
          <div className="flex items-center gap-2 text-white font-semibold text-xs">
            <Terminal className="w-4 h-4 text-primary" />
            <span>Application Logs</span>
            <span className="text-[10px] text-primary font-mono bg-primary/10 border border-primary/20 px-2 py-0.5 rounded font-bold">
              {logs.length} lines
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleCopy}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 text-xs font-medium transition cursor-pointer"
              title="Copy to clipboard"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-primary" /> : <Copy className="w-3.5 h-3.5 text-slate-400" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
            <button
              onClick={onClear}
              className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-400 hover:text-rose-300 text-xs font-medium transition cursor-pointer"
            >
              Clear
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition ml-1 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 font-mono text-[11px] leading-relaxed bg-[#0b0e14] text-slate-300 select-text custom-scrollbar">
          {logs.length === 0 ? (
            <p className="text-slate-600 italic">No logs recorded yet.</p>
          ) : (
            logs.map((line, idx) => (
              <div key={idx} className="hover:bg-white/[0.02] px-1 py-0.5 rounded">
                {line.startsWith('[ERROR]') ? (
                  <span className="text-rose-400 font-semibold">{line}</span>
                ) : line.startsWith('[WARN]') ? (
                  <span className="text-amber-400">{line}</span>
                ) : line.startsWith('[SUCCESS]') ? (
                  <span className="text-primary font-semibold">{line}</span>
                ) : line.startsWith('[FFMPEG]') ? (
                  <span className="text-cyan-400">{line}</span>
                ) : (
                  <span className="text-slate-400">{line}</span>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
