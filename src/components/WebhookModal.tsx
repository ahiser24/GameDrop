import React, { useState } from 'react';
import { X, Plus, Trash2, Send, CheckCircle2, AlertCircle, Pencil, CheckSquare, Square } from 'lucide-react';
import { invoke } from '@tauri-apps/api/core';
import { WebhookItem } from '../types';

interface WebhookModalProps {
  isOpen: boolean;
  onClose: () => void;
  webhooks: WebhookItem[];
  onSaveWebhooks: (webhooks: WebhookItem[]) => void;
  selectedWebhookIds: string[];
  onToggleSelectWebhook: (id: string) => void;
  onSelectAllWebhooks?: (select: boolean) => void;
}

export const WebhookModal: React.FC<WebhookModalProps> = ({
  isOpen,
  onClose,
  webhooks,
  onSaveWebhooks,
  selectedWebhookIds,
  onToggleSelectWebhook,
  onSelectAllWebhooks,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [botName, setBotName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);

  if (!isOpen) return null;

  const handleStartEdit = (w: WebhookItem) => {
    setEditingId(w.id);
    setName(w.name);
    setUrl(w.url);
    setBotName(w.bot_name || '');
    setAvatarUrl(w.avatar_url || '');
    setTestResult(null);
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setName('');
    setUrl('');
    setBotName('');
    setAvatarUrl('');
    setTestResult(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    let trimmedUrl = url.trim();
    if (!trimmedName || !trimmedUrl) return;

    // Auto prepend https if user omitted it
    if (!trimmedUrl.startsWith('http://') && !trimmedUrl.startsWith('https://')) {
      trimmedUrl = `https://${trimmedUrl}`;
    }

    if (editingId) {
      // Update existing webhook
      const updated = webhooks.map((w) =>
        w.id === editingId
          ? {
              ...w,
              name: trimmedName,
              url: trimmedUrl,
              bot_name: botName.trim() || undefined,
              avatar_url: avatarUrl.trim() || undefined,
            }
          : w
      );
      onSaveWebhooks(updated);
      setEditingId(null);
    } else {
      // Add new webhook
      const newItem: WebhookItem = {
        id: Date.now().toString(),
        name: trimmedName,
        url: trimmedUrl,
        bot_name: botName.trim() || undefined,
        avatar_url: avatarUrl.trim() || undefined,
      };
      onSaveWebhooks([...webhooks, newItem]);
      // Auto-select newly added webhook
      onToggleSelectWebhook(newItem.id);
    }

    setName('');
    setUrl('');
    setBotName('');
    setAvatarUrl('');
    setTestResult(null);
  };

  const handleDelete = (id: string) => {
    if (editingId === id) {
      handleCancelEdit();
    }
    onSaveWebhooks(webhooks.filter((w) => w.id !== id));
  };

  const handleTestPing = async (testUrl: string) => {
    let cleanUrl = testUrl.trim();
    if (!cleanUrl.startsWith('http://') && !cleanUrl.startsWith('https://')) {
      cleanUrl = `https://${cleanUrl}`;
    }

    setIsTesting(true);
    setTestResult(null);
    try {
      await invoke('test_webhook_connection', { url: cleanUrl });
      setTestResult({
        success: true,
        message: 'Ping verified successfully! Check your Discord channel for the test message.',
      });
    } catch (err: any) {
      setTestResult({
        success: false,
        message: String(err),
      });
    } finally {
      setIsTesting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 select-none">
      <div className="w-full max-w-xl bg-[#0f141d] border border-white/10 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-[#131924]">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-white tracking-wide">
              Discord Webhook Manager
            </h2>
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/40 font-mono font-bold">
              {selectedWebhookIds.length} of {webhooks.length} active
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 custom-scrollbar">
          {/* Add / Edit Form */}
          <form onSubmit={handleSubmit} className="p-4 rounded-xl bg-white/[0.03] border border-white/10 space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-200 flex items-center gap-1.5 uppercase tracking-wider">
                {editingId ? (
                  <>
                    <Pencil className="w-3.5 h-3.5 text-primary" />
                    <span>Edit Webhook</span>
                  </>
                ) : (
                  <>
                    <Plus className="w-3.5 h-3.5 text-primary" />
                    <span>Add New Webhook</span>
                  </>
                )}
              </h3>
              {editingId && (
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  className="text-[11px] text-primary hover:underline cursor-pointer"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-400 mb-1">
                  Channel / Webhook Label
                </label>
                <input
                  type="text"
                  placeholder="#gaming-clips"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-black/40 text-xs text-white border border-white/10 focus:border-primary focus:outline-none placeholder:text-slate-600 transition"
                  required
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-400 mb-1">
                  Custom Bot Name <span className="text-[10px] text-slate-500">(Optional)</span>
                </label>
                <input
                  type="text"
                  placeholder="Game Drop"
                  value={botName}
                  onChange={(e) => setBotName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-black/40 text-xs text-white border border-white/10 focus:border-primary focus:outline-none placeholder:text-slate-600 transition"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-400 mb-1">
                Discord Webhook URL
              </label>
              <input
                type="text"
                placeholder="https://discord.com/api/webhooks/..."
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-black/40 text-xs text-white font-mono border border-white/10 focus:border-primary focus:outline-none placeholder:text-slate-600 transition"
                required
              />
            </div>

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                disabled={!url.trim() || isTesting}
                onClick={() => handleTestPing(url)}
                className="px-3.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10 text-xs font-medium transition disabled:opacity-40 flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3 h-3 text-primary" />
                <span>{isTesting ? 'Verifying...' : 'Test Connection'}</span>
              </button>

              <button
                type="submit"
                disabled={!name.trim() || !url.trim()}
                className="px-4 py-1.5 rounded-lg bg-primary hover:brightness-105 text-slate-950 text-xs font-bold shadow-md shadow-primary/20 transition disabled:opacity-40 cursor-pointer"
              >
                {editingId ? 'Update Webhook' : 'Save Webhook'}
              </button>
            </div>

            {/* Test Connection Result Box (Full Width, No Cutoff) */}
            {testResult && (
              <div
                className={`p-3 rounded-xl text-xs flex flex-col gap-1 border animate-in fade-in duration-150 ${
                  testResult.success
                    ? 'bg-emerald-950/60 text-emerald-200 border-emerald-800/60'
                    : 'bg-rose-950/60 text-rose-200 border-rose-800/60'
                }`}
              >
                <div className="flex items-center gap-1.5 font-semibold">
                  {testResult.success ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                  )}
                  <span>{testResult.success ? 'Verification Passed' : 'Verification Error'}</span>
                </div>
                <div className="text-[11px] leading-relaxed break-words font-mono bg-black/40 p-2.5 rounded-lg border border-white/5 whitespace-pre-wrap max-h-36 overflow-y-auto custom-scrollbar">
                  {testResult.message}
                </div>
              </div>
            )}
          </form>

          {/* Webhook Targets List */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-2">
                <span>Destination Webhooks</span>
                <span className="text-[10px] lowercase font-normal text-slate-500">
                  (select all channels to post to)
                </span>
              </h3>
              {webhooks.length > 1 && onSelectAllWebhooks && (
                <div className="flex items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => onSelectAllWebhooks(true)}
                    className="text-primary hover:underline cursor-pointer"
                  >
                    Select All
                  </button>
                  <span className="text-slate-600">•</span>
                  <button
                    type="button"
                    onClick={() => onSelectAllWebhooks(false)}
                    className="text-slate-400 hover:underline cursor-pointer"
                  >
                    Deselect All
                  </button>
                </div>
              )}
            </div>

            {webhooks.length === 0 ? (
              <div className="text-center py-6 border border-dashed border-white/10 rounded-xl bg-white/[0.01]">
                <p className="text-xs text-slate-500 italic">
                  No saved webhooks yet. Add a Discord webhook URL above to get started.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {webhooks.map((w) => {
                  const isSelected = selectedWebhookIds.includes(w.id);
                  const isCurrentEditing = editingId === w.id;

                  return (
                    <div
                      key={w.id}
                      className={`flex items-center justify-between p-3 rounded-xl border transition ${
                        isCurrentEditing
                          ? 'bg-primary/20 border-primary/70 shadow-lg shadow-primary/20 ring-1 ring-primary/50'
                          : isSelected
                          ? 'bg-primary/15 border-primary/60 shadow-md shadow-primary/15 ring-1 ring-primary/40'
                          : 'bg-white/[0.03] border-white/5 hover:border-white/10'
                      }`}
                    >
                      {/* Checkbox & Details */}
                      <div
                        onClick={() => onToggleSelectWebhook(w.id)}
                        className="flex items-center gap-3 min-w-0 pr-3 cursor-pointer select-none flex-1"
                      >
                        <button
                          type="button"
                          className="flex-none text-primary focus:outline-none"
                          title={isSelected ? 'Active destination' : 'Click to activate'}
                        >
                          {isSelected ? (
                            <CheckSquare className="w-4 h-4 fill-primary/30 text-primary" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-500" />
                          )}
                        </button>

                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className={`text-xs font-semibold truncate ${
                                isSelected || isCurrentEditing ? 'text-white' : 'text-slate-400'
                              }`}
                            >
                              {w.name}
                            </span>
                            {w.bot_name && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/5 text-slate-400 font-mono">
                                {w.bot_name}
                              </span>
                            )}
                            {isSelected && (
                              <span className="text-[9px] px-1.5 py-0.5 rounded bg-primary text-slate-950 font-bold uppercase tracking-wider">
                                Active Target
                              </span>
                            )}
                            {isCurrentEditing && (
                              <span className="text-[9px] px-1.5 py-0.5 rounded bg-primary/20 border border-primary/40 text-primary font-bold uppercase tracking-wider font-mono">
                                Editing
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 font-mono truncate max-w-xs mt-0.5">
                            {w.url}
                          </p>
                        </div>
                      </div>

                      {/* Action buttons: Edit, Test, Delete */}
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleStartEdit(w)}
                          className="p-1.5 rounded-lg hover:bg-white/10 text-slate-400 hover:text-primary transition cursor-pointer"
                          title="Edit Webhook"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleTestPing(w.url)}
                          className="p-1.5 rounded-lg hover:bg-white/10 text-slate-400 hover:text-primary transition cursor-pointer"
                          title="Test Connection"
                        >
                          <Send className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(w.id)}
                          className="p-1.5 rounded-lg hover:bg-white/10 text-slate-400 hover:text-rose-400 transition cursor-pointer"
                          title="Delete Webhook"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
