import { useState, useEffect, useRef } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { open } from '@tauri-apps/plugin-dialog';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from '@tauri-apps/plugin-notification';

import { Header } from './components/Header';
import { VideoPlayer, VideoPlayerHandle } from './components/VideoPlayer';
import { RangeSlider, RangeSliderHandle } from './components/RangeSlider';
import { SidebarControls } from './components/SidebarControls';
import { StatusBar } from './components/StatusBar';
import { QueueDrawer } from './components/QueueDrawer';
import { WebhookModal } from './components/WebhookModal';
import { LogsModal } from './components/LogsModal';
import { APP_VERSION } from './version';

import {
  VideoMetadata,
  GpuInfo,
  TranscodeProgress,
  TranscodeResult,
  WebhookItem,
  CropMode,
  ExportMode,
  QueueItem,
} from './types';

export function App() {
  const [videoMeta, setVideoMeta] = useState<VideoMetadata | null>(null);
  const [gpuInfo, setGpuInfo] = useState<GpuInfo | null>(null);
  const [startTime, setStartTime] = useState(0);
  const [endTime, setEndTime] = useState(0);

  const videoPlayerRef = useRef<VideoPlayerHandle>(null);
  const rangeSliderRef = useRef<RangeSliderHandle>(null);
  const batchCancelRef = useRef(false);

  // Settings & Toggles (persisted in localStorage)
  const [exportMode, setExportMode] = useState<ExportMode>(() => {
    const saved = localStorage.getItem('gamedrop_export_mode');
    return saved === 'lossless' || saved === 'compress' ? saved : 'compress';
  });
  const [sendToDiscord, setSendToDiscord] = useState<boolean>(() => {
    const saved = localStorage.getItem('gamedrop_send_to_discord');
    return saved !== null ? saved === 'true' : true;
  });
  const [extraQuality, setExtraQuality] = useState<boolean>(() => {
    return localStorage.getItem('gamedrop_extra_quality') === 'true';
  });
  const [cropMode, setCropMode] = useState<CropMode>(() => {
    const saved = localStorage.getItem('gamedrop_crop_mode');
    return saved === 'Original' || saved === 'Vertical9x16' || saved === 'Landscape16x9'
      ? saved
      : 'Original';
  });
  const [targetMb, setTargetMb] = useState<number>(() => {
    const saved = parseInt(localStorage.getItem('gamedrop_target_mb') || '10', 10);
    return !isNaN(saved) && saved > 0 ? saved : 10;
  });
  const [clipName, setClipName] = useState('');
  const [muteAudio, setMuteAudio] = useState(false);
  const [selectedAudioTrackIndex, setSelectedAudioTrackIndex] = useState<number | null>(null);

  // Modals & Webhooks
  const [webhooks, setWebhooks] = useState<WebhookItem[]>([]);
  const [selectedWebhookIds, setSelectedWebhookIds] = useState<string[]>([]);
  const [isWebhookModalOpen, setIsWebhookModalOpen] = useState(false);
  const [isLogsModalOpen, setIsLogsModalOpen] = useState(false);

  // Output Directory & Destination State
  const [outputDir, setOutputDir] = useState<string>(() => localStorage.getItem('gamedrop_output_dir') || '');
  const outputDirRef = useRef<string>(localStorage.getItem('gamedrop_output_dir') || '');
  const [defaultDir, setDefaultDir] = useState<string>('');
  const [lastSavedPath, setLastSavedPath] = useState<string | null>(null);

  // Processing state
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState<TranscodeProgress | null>(null);
  const [statusText, setStatusText] = useState('READY');
  const [isError, setIsError] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);

  // Batch Queue State
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [activeQueueItemId, setActiveQueueItemId] = useState<string | null>(null);
  const [isQueueExpanded, setIsQueueExpanded] = useState<boolean>(true);
  const [isBatchProcessing, setIsBatchProcessing] = useState<boolean>(false);
  const [batchCurrentIndex, setBatchCurrentIndex] = useState<number>(1);

  const updateActiveQueueItem = (patch: Partial<QueueItem>) => {
    if (!activeQueueItemId) return;
    setQueue((prev) =>
      prev.map((item) => (item.id === activeQueueItemId ? { ...item, ...patch } : item))
    );
  };
  const [notificationsEnabled, setNotificationsEnabled] = useState<boolean>(() => {
    const saved = localStorage.getItem('gamedrop_notifications_enabled');
    return saved !== null ? saved === 'true' : true;
  });

  const addLog = (entry: string) => {
    const timestamp = new Date().toLocaleTimeString();
    setLogs((prev) => [`[${timestamp}] ${entry}`, ...prev]);
  };

  const setTemporaryStatus = (text: string, durationMs = 5000) => {
    setStatusText(text);
    setTimeout(() => {
      setStatusText((curr) => (curr === text ? 'READY' : curr));
    }, durationMs);
  };

  const handleToggleNotifications = async () => {
    if (!notificationsEnabled) {
      try {
        let granted = await isPermissionGranted();
        if (!granted) {
          const permission = await requestPermission();
          granted = permission === 'granted';
        }
        if (granted) {
          setNotificationsEnabled(true);
          localStorage.setItem('gamedrop_notifications_enabled', 'true');
          addLog('[INFO] Desktop notifications enabled.');
        } else {
          addLog('[WARN] Desktop notification permission denied by system.');
        }
      } catch (e) {
        setNotificationsEnabled(true);
        localStorage.setItem('gamedrop_notifications_enabled', 'true');
        addLog('[INFO] Desktop notifications enabled.');
      }
    } else {
      setNotificationsEnabled(false);
      localStorage.setItem('gamedrop_notifications_enabled', 'false');
      addLog('[INFO] Desktop notifications disabled.');
    }
  };

  const notifyCompletion = async (title: string, body: string) => {
    if (!notificationsEnabled) return;
    try {
      const granted = await isPermissionGranted();
      if (granted) {
        sendNotification({ title, body });
      }
    } catch (err) {
      console.warn('Failed to send notification:', err);
    }
  };

  // Hardware detection & saved webhooks & output dir loading
  useEffect(() => {
    addLog(`[INFO] Initializing Game Drop ${APP_VERSION}...`);
    invoke<GpuInfo>('detect_hardware_info')
      .then((info) => {
        setGpuInfo(info);
        addLog(`[INFO] Hardware detected: ${info.gpu_type} (encoder: ${info.recommended_encoder})`);
      })
      .catch((err) => {
        addLog(`[WARN] Hardware detection warning: ${err}`);
      });

    invoke<string>('get_default_clips_dir')
      .then((dir) => {
        setDefaultDir(dir);
        const savedDir = localStorage.getItem('gamedrop_output_dir');
        const resolved = savedDir || outputDirRef.current || dir;
        outputDirRef.current = resolved;
        setOutputDir(resolved);
      })
      .catch((err) => {
        addLog(`[WARN] Could not get default clips dir: ${err}`);
      });

    const saved = localStorage.getItem('gamedrop_webhooks');
    if (saved) {
      try {
        const parsed: WebhookItem[] = JSON.parse(saved);
        setWebhooks(parsed);
        const savedSelected = localStorage.getItem('gamedrop_selected_webhooks');
        if (savedSelected) {
          try {
            setSelectedWebhookIds(JSON.parse(savedSelected));
          } catch {
            setSelectedWebhookIds(parsed.map((w) => w.id));
          }
        } else if (parsed.length > 0) {
          // Default select all saved webhooks on initial setup
          setSelectedWebhookIds(parsed.map((w) => w.id));
        }
        if (parsed.length > 0) {
          addLog(`[INFO] Loaded ${parsed.length} saved webhook(s)`);
        }
      } catch (e) {
        console.error('Failed to parse saved webhooks', e);
      }
    }
  }, []);

  // Listen to transcode progress events from Rust
  useEffect(() => {
    const unlistenPromise = listen<TranscodeProgress>('encode-progress', (event) => {
      setProgress(event.payload);
      setStatusText(event.payload.status);
      addLog(`[FFMPEG] ${event.payload.status}`);
      setQueue((prev) =>
        prev.map((item) =>
          item.status === 'processing'
            ? { ...item, progressPercent: event.payload.percent }
            : item
        )
      );
    });

    return () => {
      unlistenPromise.then((unlisten) => unlisten());
    };
  }, []);

  const isProbingRef = useRef(false);

  // Native Tauri drag & drop listener (supports single or multi-file drops)
  useEffect(() => {
    const unlistenPromise = getCurrentWebview().onDragDropEvent((event) => {
      if (event.payload.type === 'drop') {
        if (isProcessing) {
          addLog('[WARN] Cannot add files while an encode is in progress.');
          return;
        }
        const dropped = event.payload.paths;
        if (dropped && dropped.length > 0) {
          handleAddFilesToQueue(dropped);
        }
      }
    });

    return () => {
      unlistenPromise.then((unlisten) => unlisten());
    };
  }, [queue, activeQueueItemId, targetMb, cropMode, exportMode, extraQuality, outputDir, defaultDir, isProcessing]);

  const getEstimatedLosslessMb = (durationSecs: number) => {
    if (!videoMeta) return 0;
    const totalDur = Math.max(0.5, videoMeta.duration_seconds || durationSecs);
    if (videoMeta.file_size_bytes > 0) {
      return (videoMeta.file_size_bytes / (1024 * 1024)) * (durationSecs / totalDur);
    }
    const bitrate = videoMeta.bitrate_kbps || 5000;
    return (bitrate * durationSecs) / 8192;
  };

  const handleTargetMbChange = (mb: number) => {
    setTargetMb(mb);
    localStorage.setItem('gamedrop_target_mb', String(mb));
    if (mb > 10 && sendToDiscord) {
      setSendToDiscord(false);
      localStorage.setItem('gamedrop_send_to_discord', 'false');
      addLog(`[INFO] Send to Discord disabled: ${mb}MB exceeds Discord's 10MB webhook upload limit.`);
    }
  };

  const handleExportModeChange = (mode: ExportMode) => {
    setExportMode(mode);
    localStorage.setItem('gamedrop_export_mode', mode);
    updateActiveQueueItem({ exportMode: mode });
    if (mode === 'lossless' && sendToDiscord) {
      const estimatedMb = getEstimatedLosslessMb(Math.max(0.5, endTime - startTime));
      if (estimatedMb > 10) {
        setSendToDiscord(false);
        localStorage.setItem('gamedrop_send_to_discord', 'false');
        addLog(`[INFO] Send to Discord disabled: Lossless cut (~${estimatedMb.toFixed(1)}MB) exceeds Discord's 10MB limit.`);
      }
    }
  };

  const handleToggleSendToDiscord = (enabled: boolean) => {
    if (enabled) {
      if (exportMode === 'lossless') {
        const estimatedMb = getEstimatedLosslessMb(Math.max(0.5, endTime - startTime));
        if (estimatedMb > 10) {
          setExportMode('compress');
          setTargetMb(10);
          setSendToDiscord(true);
          localStorage.setItem('gamedrop_export_mode', 'compress');
          localStorage.setItem('gamedrop_target_mb', '10');
          localStorage.setItem('gamedrop_send_to_discord', 'true');
          updateActiveQueueItem({ exportMode: 'compress', targetMb: 10 });
          addLog(`[INFO] Switched to Compress mode (10MB): Lossless cut (~${estimatedMb.toFixed(1)}MB) exceeds Discord's 10MB limit.`);
          return;
        }
      } else if (targetMb > 10) {
        setTargetMb(10);
        setSendToDiscord(true);
        localStorage.setItem('gamedrop_target_mb', '10');
        localStorage.setItem('gamedrop_send_to_discord', 'true');
        updateActiveQueueItem({ targetMb: 10 });
        addLog('[INFO] Send to Discord enabled: Target filesize auto-adjusted to 10MB max to meet Discord webhook limits.');
        return;
      }
      setSendToDiscord(true);
      localStorage.setItem('gamedrop_send_to_discord', 'true');
    } else {
      setSendToDiscord(false);
      localStorage.setItem('gamedrop_send_to_discord', 'false');
    }
  };

  const handleToggleWebhook = (id: string) => {
    setSelectedWebhookIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      localStorage.setItem('gamedrop_selected_webhooks', JSON.stringify(next));
      return next;
    });
  };

  const handleSelectAllWebhooks = (select: boolean) => {
    const next = select ? webhooks.map((w) => w.id) : [];
    setSelectedWebhookIds(next);
    localStorage.setItem('gamedrop_selected_webhooks', JSON.stringify(next));
  };

  const handleSaveWebhooks = (updated: WebhookItem[]) => {
    setWebhooks(updated);
    localStorage.setItem('gamedrop_webhooks', JSON.stringify(updated));
    setSelectedWebhookIds((prev) => {
      const valid = prev.filter((id) => updated.some((w) => w.id === id));
      localStorage.setItem('gamedrop_selected_webhooks', JSON.stringify(valid));
      return valid;
    });
    addLog(`[SUCCESS] Webhooks configuration updated (${updated.length} destinations)`);
  };

  const SUPPORTED_EXTENSIONS = ['mp4', 'avi', 'mkv', 'mov'];

  const handleSelectActiveQueueItem = async (itemId: string, itemHint?: QueueItem) => {
    if (isProcessing) {
      addLog('[WARN] Cannot switch clips while an encode is in progress.');
      return;
    }
    setActiveQueueItemId(itemId);
    const item = itemHint || queue.find((q) => q.id === itemId);
    if (!item) return;

    setClipName(item.clipName);
    setTargetMb(item.targetMb);
    setCropMode(item.cropMode);
    setExportMode(item.exportMode);
    setExtraQuality(item.extraQuality);
    setMuteAudio(item.muteAudio);
    setSelectedAudioTrackIndex(item.selectedAudioTrackIndex);

    if (item.meta) {
      setVideoMeta(item.meta);
      setStartTime(item.startTime);
      setEndTime(item.endTime);
      setTimeout(() => {
        videoPlayerRef.current?.seekTo(item.startTime);
        rangeSliderRef.current?.updatePlayhead(item.startTime);
      }, 0);
      setStatusText(item.status === 'done' ? 'CLIP READY' : 'READY');
      return;
    }

    if (isProbingRef.current) return;
    isProbingRef.current = true;
    setStatusText('ANALYZING & GENERATING PREVIEW...');
    setIsError(false);
    addLog(`[INFO] Probing clip & generating proxy: ${item.filePath}`);

    try {
      const meta = await invoke<VideoMetadata>('get_video_info', { path: item.filePath });
      setVideoMeta(meta);
      setStartTime(0);
      setEndTime(meta.duration_seconds);
      setTimeout(() => {
        videoPlayerRef.current?.seekTo(0);
        rangeSliderRef.current?.updatePlayhead(0);
      }, 0);
      setStatusText('READY');
      setQueue((prev) =>
        prev.map((q) =>
          q.id === itemId
            ? { ...q, meta, startTime: 0, endTime: meta.duration_seconds }
            : q
        )
      );
      addLog(
        `[SUCCESS] Loaded: ${meta.file_name} (${meta.width}x${meta.height} @ ${Math.round(meta.fps)}fps, ${meta.duration_seconds.toFixed(2)}s)`
      );
    } catch (err: any) {
      setIsError(true);
      setStatusText('PROBE FAILED');
      addLog(`[ERROR] Failed to probe video: ${String(err)}`);
    } finally {
      isProbingRef.current = false;
    }
  };

  const handleAddFilesToQueue = async (filePaths: string[]) => {
    if (isProcessing) {
      addLog('[WARN] Cannot add files while an encode is in progress.');
      return;
    }
    const validPaths = filePaths.map((p) => p.trim()).filter((p) => {
      const ext = p.split('.').pop()?.toLowerCase() ?? '';
      return SUPPORTED_EXTENSIONS.includes(ext);
    });

    if (validPaths.length === 0) {
      if (filePaths.length > 0) {
        addLog('[ERROR] No supported video files found. Supported formats: MP4, AVI, MKV, MOV.');
      }
      return;
    }

    const newItems: QueueItem[] = validPaths.map((path) => {
      const fileName = path.split('/').pop()?.split('\\').pop() || 'video';
      const cleanName = fileName.replace(/\.[^/.]+$/, '');
      return {
        id: `item_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        filePath: path,
        fileName,
        meta: null,
        startTime: 0,
        endTime: 30,
        clipName: cleanName,
        targetMb,
        cropMode,
        exportMode,
        extraQuality,
        muteAudio: false,
        selectedAudioTrackIndex: null,
        outputDir: outputDirRef.current || outputDir || defaultDir,
        status: 'queued',
      };
    });

    setQueue((prev) => [...prev, ...newItems]);
    addLog(`[INFO] Added ${newItems.length} clip${newItems.length > 1 ? 's' : ''} to queue.`);

    if (!activeQueueItemId || queue.length === 0) {
      handleSelectActiveQueueItem(newItems[0].id, newItems[0]);
    }
  };

  const handleBrowseVideo = async () => {
    if (isProcessing) {
      addLog('[WARN] Cannot browse or load files while an encode is in progress.');
      return;
    }
    try {
      const selected = await open({
        multiple: true,
        defaultPath: outputDir || defaultDir || undefined,
        filters: [
          {
            name: 'Video Files',
            extensions: ['mp4', 'avi', 'mkv', 'mov'],
          },
        ],
      });
      if (selected) {
        const paths = Array.isArray(selected) ? selected : [selected];
        if (paths.length > 0) {
          handleAddFilesToQueue(paths);
        }
      }
    } catch (err) {
      addLog(`[ERROR] File browse error: ${err}`);
    }
  };

  const handleRemoveQueueItem = (id: string) => {
    setQueue((prev) => {
      const updated = prev.filter((item) => item.id !== id);
      if (activeQueueItemId === id) {
        if (updated.length > 0) {
          const nextItem = updated[0];
          setTimeout(() => handleSelectActiveQueueItem(nextItem.id, nextItem), 0);
        } else {
          setActiveQueueItemId(null);
          setVideoMeta(null);
          setClipName('');
          setStatusText('READY');
        }
      }
      return updated;
    });
  };

  const handleClearCompletedQueue = () => {
    setQueue((prev) => prev.filter((item) => item.status !== 'done'));
    addLog('[INFO] Cleared completed items from queue.');
  };

  const normalizeSelectedDir = (raw: string | string[]) => {
    const str = (Array.isArray(raw) ? raw[0] : raw) || '';
    const stripped = str.trim().replace(/^file:\/\/(localhost)?/, '');
    try {
      return decodeURIComponent(stripped);
    } catch {
      return stripped;
    }
  };

  const handleSelectOutputDir = async () => {
    if (isProcessing) return;
    try {
      const selected = await open({
        directory: true,
        multiple: false,
        defaultPath: outputDirRef.current || outputDir || defaultDir || undefined,
      });
      if (selected) {
        const cleanDir = normalizeSelectedDir(selected);
        if (cleanDir) {
          outputDirRef.current = cleanDir;
          setOutputDir(cleanDir);
          localStorage.setItem('gamedrop_output_dir', cleanDir);
          setQueue((prev) => prev.map((item) => ({ ...item, outputDir: cleanDir })));
          addLog(`[INFO] Output directory changed: ${cleanDir}`);
        }
      }
    } catch (err) {
      addLog(`[ERROR] Failed to select output folder: ${err}`);
    }
  };

  const handleResetOutputDir = () => {
    if (isProcessing) return;
    if (defaultDir) {
      outputDirRef.current = defaultDir;
      setOutputDir(defaultDir);
      localStorage.removeItem('gamedrop_output_dir');
      setQueue((prev) => prev.map((item) => ({ ...item, outputDir: defaultDir })));
      addLog(`[INFO] Output directory reset to default: ${defaultDir}`);
    }
  };

  const handleRevealFolderWithPath = async (path: string) => {
    try {
      await invoke('reveal_file_in_folder', { path });
    } catch (err) {
      addLog(`[ERROR] Could not open folder: ${err}`);
    }
  };

  const handleRevealFolder = () => {
    if (lastSavedPath) {
      handleRevealFolderWithPath(lastSavedPath);
    }
  };

  // Drag & drop support
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (isProcessing) {
      addLog('[WARN] Cannot drop files while an encode is in progress.');
      return;
    }
    const uriList = e.dataTransfer.getData('text/uri-list');
    if (uriList) {
      const uris = uriList.split('\n').map((u) => u.trim()).filter(Boolean);
      if (uris.length > 0) {
        handleAddFilesToQueue(uris);
        return;
      }
    }

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const paths = Array.from(e.dataTransfer.files)
        .map((f: any) => f.path || f.name)
        .filter(Boolean);
      if (paths.length > 0) {
        handleAddFilesToQueue(paths);
      }
    }
  };

  const handleRangeChange = (start: number, end: number) => {
    setStartTime(start);
    setEndTime(end);
    updateActiveQueueItem({ startTime: start, endTime: end });
    if (exportMode === 'lossless' && sendToDiscord) {
      const estimatedMb = getEstimatedLosslessMb(Math.max(0.5, end - start));
      if (estimatedMb > 10) {
        setSendToDiscord(false);
        localStorage.setItem('gamedrop_send_to_discord', 'false');
        addLog(`[INFO] Send to Discord disabled: Lossless trim (~${estimatedMb.toFixed(1)}MB) exceeds Discord's 10MB limit.`);
      }
    }
  };

  // Global keyboard shortcuts (Space, Left/Right arrows, I/O trim points)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isProcessing || isWebhookModalOpen || isLogsModalOpen) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (!videoMeta) return;

      if (e.code === 'Space') {
        e.preventDefault();
        videoPlayerRef.current?.togglePlay();
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        videoPlayerRef.current?.seekRelative(e.shiftKey ? -5 : -1);
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        videoPlayerRef.current?.seekRelative(e.shiftKey ? 5 : 1);
      } else if (e.key === 'i' || e.key === 'I') {
        e.preventDefault();
        const t = videoPlayerRef.current?.getCurrentTime() ?? 0;
        if (t < endTime - 0.5) {
          handleRangeChange(t, endTime);
        }
      } else if (e.key === 'o' || e.key === 'O') {
        e.preventDefault();
        const t = videoPlayerRef.current?.getCurrentTime() ?? 0;
        if (t > startTime + 0.5) {
          handleRangeChange(startTime, t);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [videoMeta, startTime, endTime, isProcessing, isWebhookModalOpen, isLogsModalOpen, exportMode, sendToDiscord, activeQueueItemId]);

  const handleCancelEncode = async () => {
    batchCancelRef.current = true;
    try {
      await invoke('cancel_transcode');
      addLog('[WARN] Encode cancelled by user.');
      setTemporaryStatus('ENCODE CANCELLED', 4000);
    } catch (err) {
      addLog(`[ERROR] Failed to cancel encode: ${err}`);
    }
  };

  // DROP IT!
  const handleDropIt = async () => {
    if (!videoMeta) {
      handleBrowseVideo();
      return;
    }

    const targetWebhooks = sendToDiscord
      ? webhooks.filter((w) => selectedWebhookIds.includes(w.id))
      : [];

    if (sendToDiscord && targetWebhooks.length === 0) {
      setIsWebhookModalOpen(true);
      addLog('[WARN] No Discord destination selected. Select one or more webhooks or turn off Send to Discord.');
      return;
    }

    videoPlayerRef.current?.pause();
    batchCancelRef.current = false;
    setIsProcessing(true);
    setIsError(false);
    setStatusText('COMPRESSING CLIP...');
    addLog(`[INFO] Initiating Drop It pipeline: ${videoMeta.file_name}`);

    try {
      const targetDir =
        outputDirRef.current ||
        localStorage.getItem('gamedrop_output_dir') ||
        outputDir ||
        defaultDir ||
        (await invoke<string>('get_default_clips_dir'));
      const rawBaseName = clipName.trim() || `${videoMeta.file_name.replace(/\.[^/.]+$/, '')}_clip`;
      const outputPath = await invoke<string>('resolve_unique_output_path', {
        dir: targetDir,
        baseName: rawBaseName,
        extension: 'mp4',
      });
      const resolvedFileName = outputPath.split(/[/\\]/).pop() || rawBaseName;

      // 1. Transcode clip with strict rate control
      const clipDuration = Math.max(0.5, endTime - startTime);
      const totalDur = Math.max(0.5, videoMeta.duration_seconds || clipDuration);
      const sourceClipMb = (videoMeta.file_size_bytes / (1024 * 1024)) * (clipDuration / totalDur);
      const effectiveMb = Math.min(targetMb, sourceClipMb);

      const isLossless = exportMode === 'lossless';
      if (isLossless) {
        addLog(`[INFO] Lossless Cut from ${startTime.toFixed(2)}s to ${endTime.toFixed(2)}s (Stream Copy)`);
      } else {
        if (effectiveMb < targetMb) {
          addLog(`[INFO] Target ${targetMb}MB exceeds source clip size (${sourceClipMb.toFixed(2)}MB). Clamped to ${effectiveMb.toFixed(2)}MB ceiling to prevent bloat.`);
        }
        addLog(`[INFO] Transcoding from ${startTime.toFixed(2)}s to ${endTime.toFixed(2)}s targeting ${effectiveMb.toFixed(2)}MB (Extra Quality: ${extraQuality ? 'ON' : 'OFF'}, Aspect: ${cropMode})`);
      }

      const transcodeResult = await invoke<TranscodeResult>('transcode_clip', {
        req: {
          input_path: videoMeta.file_path,
          start_time: startTime,
          end_time: endTime,
          target_mb: targetMb,
          output_path: outputPath,
          codec_choice: 'auto',
          crop_mode: cropMode,
          source_width: videoMeta.width,
          source_height: videoMeta.height,
          source_fps: videoMeta.fps,
          extra_quality: extraQuality,
          is_lossless: isLossless,
          source_bitrate_kbps: videoMeta.bitrate_kbps,
          source_duration_seconds: videoMeta.duration_seconds,
          mute_audio: muteAudio,
          selected_audio_track_indices: selectedAudioTrackIndex !== null ? [selectedAudioTrackIndex] : [],
        },
      });

      const finalMb = (transcodeResult.final_size_bytes / (1024 * 1024)).toFixed(2);
      setLastSavedPath(transcodeResult.output_path);
      addLog(`[SUCCESS] ${isLossless ? 'Lossless cut' : 'Transcode'} finished: ${finalMb} MB (${isLossless ? 'stream copy' : transcodeResult.used_fallback ? 'via fallback pass' : 'hardware pass'})`);

      const canUploadDiscord = sendToDiscord && targetWebhooks.length > 0 && transcodeResult.final_size_bytes <= 10.5 * 1024 * 1024;
      if (sendToDiscord && transcodeResult.final_size_bytes > 10.5 * 1024 * 1024) {
        addLog(`[WARN] Output clip (${finalMb} MB) exceeds Discord's 10MB limit. Saved locally.`);
      }

      // 2. Upload to selected Discord webhooks (0, 1, or multiple)
      if (canUploadDiscord) {
        let successCount = 0;
        for (let i = 0; i < targetWebhooks.length; i++) {
          const wh = targetWebhooks[i];
          setStatusText(`UPLOADING TO DISCORD (${i + 1}/${targetWebhooks.length})...`);
          addLog(`[INFO] Uploading to Discord: ${wh.name} (${i + 1}/${targetWebhooks.length})`);

          try {
            await invoke('post_to_discord', {
              req: {
                webhook_url: wh.url,
                video_path: transcodeResult.output_path,
                comment: clipName.trim() || undefined,
                username: wh.bot_name,
                avatar_url: wh.avatar_url,
              },
            });
            successCount++;
            addLog(`[SUCCESS] Clip successfully posted to ${wh.name}!`);
          } catch (postErr: any) {
            addLog(`[ERROR] Failed to post to ${wh.name}: ${String(postErr)}`);
          }
        }

        if (successCount === targetWebhooks.length) {
          setTemporaryStatus(targetWebhooks.length === 1 ? 'CLIP POSTED TO DISCORD!' : `POSTED TO ALL ${successCount} CHANNELS!`, 5000);
        } else if (successCount > 0) {
          setTemporaryStatus(`POSTED TO ${successCount}/${targetWebhooks.length} CHANNELS (CHECK LOGS)`, 5000);
        } else {
          setIsError(true);
          setTemporaryStatus('DISCORD POST FAILED', 5000);
        }
      } else {
        setTemporaryStatus(isLossless ? 'LOSSLESS CLIP SAVED!' : 'CLIP SAVED LOCALLY!', 5000);
        addLog(`[SUCCESS] Clip successfully saved: ${transcodeResult.output_path}`);
      }

      if (activeQueueItemId) {
        setQueue((prev) =>
          prev.map((q) =>
            q.id === activeQueueItemId
              ? {
                  ...q,
                  status: 'done',
                  outputPath: transcodeResult.output_path,
                  progressPercent: 100,
                }
              : q
          )
        );
      }

      notifyCompletion(
        'Game Drop',
        `Clip ready: ${resolvedFileName} (${finalMb} MB)${canUploadDiscord ? ' • Sent to Discord' : ' • Saved locally'}`
      );
    } catch (err: any) {
      const errStr = String(err);
      const isCancelled = errStr.toLowerCase().includes('cancelled');
      if (isCancelled) {
        setIsError(false);
        setTemporaryStatus('ENCODE CANCELLED', 4000);
        if (activeQueueItemId) {
          setQueue((prev) =>
            prev.map((q) =>
              q.id === activeQueueItemId ? { ...q, status: 'queued', progressPercent: 0 } : q
            )
          );
        }
      } else {
        setIsError(true);
        setStatusText(exportMode === 'lossless' ? 'CUT FAILED' : 'DROP FAILED');
        addLog(`[ERROR] Processing failed: ${errStr}`);
        if (activeQueueItemId) {
          setQueue((prev) =>
            prev.map((q) =>
              q.id === activeQueueItemId
                ? { ...q, status: 'error', errorMessage: errStr }
                : q
            )
          );
        }
      }
    } finally {
      setIsProcessing(false);
      setProgress(null);
    }
  };

  // DROP ALL IN BATCH QUEUE
  const handleDropAll = async () => {
    if (queue.length === 0 || isProcessing) return;

    const pendingItems = queue.filter((item) => item.status !== 'done');
    if (pendingItems.length === 0) {
      addLog('[INFO] All clips in queue are already completed.');
      return;
    }

    videoPlayerRef.current?.pause();
    batchCancelRef.current = false;
    setIsProcessing(true);
    setIsBatchProcessing(true);
    setIsError(false);
    setStatusText(`BATCH QUEUE: 0/${pendingItems.length}`);
    addLog(`[INFO] Starting batch processing for ${pendingItems.length} clips...`);

    let completedCount = 0;
    let failedCount = 0;

    for (let i = 0; i < pendingItems.length; i++) {
      if (batchCancelRef.current) {
        addLog('[WARN] Batch queue cancelled by user.');
        break;
      }

      const item = pendingItems[i];
      setBatchCurrentIndex(i + 1);

      setQueue((prev) =>
        prev.map((q) => (q.id === item.id ? { ...q, status: 'processing', progressPercent: 0 } : q))
      );
      setStatusText(`ENCODING (${i + 1}/${pendingItems.length}): ${item.clipName || item.fileName}`);
      addLog(`[INFO] [Batch ${i + 1}/${pendingItems.length}] Processing: ${item.fileName}`);

      try {
        let itemMeta = item.meta;
        if (!itemMeta) {
          itemMeta = await invoke<VideoMetadata>('get_video_info', { path: item.filePath });
          setQueue((prev) =>
            prev.map((q) => (q.id === item.id ? { ...q, meta: itemMeta } : q))
          );
        }

        const targetDir =
          outputDirRef.current ||
          localStorage.getItem('gamedrop_output_dir') ||
          outputDir ||
          item.outputDir ||
          defaultDir ||
          (await invoke<string>('get_default_clips_dir'));
        const rawBaseName = item.clipName.trim() || `${itemMeta.file_name.replace(/\.[^/.]+$/, '')}_clip`;
        const outputPath = await invoke<string>('resolve_unique_output_path', {
          dir: targetDir,
          baseName: rawBaseName,
          extension: 'mp4',
        });

        const isLossless = item.exportMode === 'lossless';
        const transcodeResult = await invoke<TranscodeResult>('transcode_clip', {
          req: {
            input_path: item.filePath,
            start_time: item.startTime,
            end_time: item.endTime,
            target_mb: item.targetMb,
            output_path: outputPath,
            codec_choice: 'auto',
            crop_mode: item.cropMode,
            source_width: itemMeta.width,
            source_height: itemMeta.height,
            source_fps: itemMeta.fps,
            extra_quality: item.extraQuality,
            is_lossless: isLossless,
            source_bitrate_kbps: itemMeta.bitrate_kbps,
            source_duration_seconds: itemMeta.duration_seconds,
            mute_audio: item.muteAudio,
            selected_audio_track_indices: item.selectedAudioTrackIndex !== null ? [item.selectedAudioTrackIndex] : [],
          },
        });

        const finalMb = (transcodeResult.final_size_bytes / (1024 * 1024)).toFixed(2);
        setLastSavedPath(transcodeResult.output_path);

        const targetWebhooks = sendToDiscord ? webhooks.filter((w) => selectedWebhookIds.includes(w.id)) : [];
        const canUploadDiscord = sendToDiscord && targetWebhooks.length > 0 && transcodeResult.final_size_bytes <= 10.5 * 1024 * 1024;

        if (canUploadDiscord) {
          for (const wh of targetWebhooks) {
            try {
              await invoke('post_to_discord', {
                req: {
                  webhook_url: wh.url,
                  video_path: transcodeResult.output_path,
                  comment: item.clipName.trim() || undefined,
                  username: wh.bot_name,
                  avatar_url: wh.avatar_url,
                },
              });
            } catch (postErr) {
              addLog(`[ERROR] Webhook upload failed for ${wh.name}: ${postErr}`);
            }
          }
        }

        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id
              ? {
                  ...q,
                  status: 'done',
                  outputPath: transcodeResult.output_path,
                  progressPercent: 100,
                }
              : q
          )
        );
        completedCount++;
        addLog(`[SUCCESS] [Batch ${i + 1}/${pendingItems.length}] Saved: ${finalMb}MB to ${transcodeResult.output_path}`);
      } catch (itemErr: any) {
        const errStr = String(itemErr);
        if (errStr.toLowerCase().includes('cancelled') || batchCancelRef.current) {
          setQueue((prev) =>
            prev.map((q) => (q.id === item.id ? { ...q, status: 'queued', progressPercent: 0 } : q))
          );
          break;
        }
        failedCount++;
        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id
              ? { ...q, status: 'error', errorMessage: errStr }
              : q
          )
        );
        addLog(`[ERROR] [Batch ${i + 1}/${pendingItems.length}] Failed: ${errStr}`);
      }
    }

    setIsProcessing(false);
    setIsBatchProcessing(false);
    setProgress(null);
    if (batchCancelRef.current) {
      setTemporaryStatus(`BATCH CANCELLED (${completedCount} DONE)`, 4000);
    } else {
      setTemporaryStatus(`BATCH COMPLETE: ${completedCount} DONE${failedCount > 0 ? `, ${failedCount} FAILED` : ''}`, 5000);
      notifyCompletion(
        'Game Drop Batch Complete',
        `Processed ${completedCount} clip${completedCount > 1 ? 's' : ''}${failedCount > 0 ? ` (${failedCount} failed)` : ''}.`
      );
    }
  };

  return (
    <div
      onDragOver={handleDragOver}
      onDrop={handleDrop}
      className="h-screen w-screen flex flex-col font-display text-slate-100 bg-background-dark overflow-hidden select-none"
    >
      {/* Top Header - Edge to Edge */}
      <Header
        gpuInfo={gpuInfo}
        notificationsEnabled={notificationsEnabled}
        onToggleNotifications={handleToggleNotifications}
      />

      {/* Two-Column Studio Layout: Expansive Video Viewport (Left) + Settings & Action Sidebar (Right) */}
      <div className="flex-1 w-full min-h-0 flex flex-col lg:flex-row overflow-hidden p-3 gap-3">
        {/* Left Column: Video Player, Timeline, & Batch Queue Shelf (~70% width) */}
        <div className="flex-1 min-h-0 flex flex-col gap-2 overflow-hidden">
          <VideoPlayer
            ref={videoPlayerRef}
            metadata={videoMeta}
            startTime={startTime}
            endTime={endTime}
            cropMode={cropMode}
            exportMode={exportMode}
            disabled={isProcessing}
            onTimeUpdate={(t) => rangeSliderRef.current?.updatePlayhead(t)}
            onSetStartTime={(t) => handleRangeChange(t, endTime)}
            onSetEndTime={(t) => handleRangeChange(startTime, t)}
            onLoadClick={handleBrowseVideo}
          />

          <RangeSlider
            ref={rangeSliderRef}
            duration={videoMeta ? videoMeta.duration_seconds : 0}
            startTime={startTime}
            endTime={endTime}
            disabled={isProcessing}
            onRangeChange={handleRangeChange}
            onSeek={(time) => videoPlayerRef.current?.seekTo(time)}
          />

          {/* Batch Processing Queue Drawer */}
          <QueueDrawer
            queue={queue}
            activeItemId={activeQueueItemId}
            onSelectActiveItem={(id) => handleSelectActiveQueueItem(id)}
            onRemoveItem={handleRemoveQueueItem}
            onClearCompleted={handleClearCompletedQueue}
            onAddClips={handleBrowseVideo}
            onRevealFolder={handleRevealFolderWithPath}
            isProcessing={isProcessing}
            isExpanded={isQueueExpanded}
            onToggleExpanded={() => setIsQueueExpanded(!isQueueExpanded)}
            progress={progress}
          />
        </div>

        {/* Right Sidebar: Settings & Action Dock (~380px) */}
        <div className="w-full lg:w-[370px] xl:w-[390px] flex-none flex flex-col h-full bg-[#111620] border border-white/10 rounded-2xl overflow-hidden shadow-xl">
          <SidebarControls
            clipName={clipName}
            onClipNameChange={(name) => {
              setClipName(name);
              updateActiveQueueItem({ clipName: name });
            }}
            outputDir={outputDir}
            defaultDir={defaultDir}
            onSelectOutputDir={handleSelectOutputDir}
            onResetOutputDir={handleResetOutputDir}
            exportMode={exportMode}
            onExportModeChange={handleExportModeChange}
            muteAudio={muteAudio}
            onToggleMuteAudio={(mute) => {
              setMuteAudio(mute);
              updateActiveQueueItem({ muteAudio: mute });
            }}
            selectedAudioTrackIndex={selectedAudioTrackIndex}
            onSelectAudioTrack={(idx) => {
              setSelectedAudioTrackIndex(idx);
              updateActiveQueueItem({ selectedAudioTrackIndex: idx });
            }}
            videoMeta={videoMeta}
            cropMode={cropMode}
            onCropModeChange={(mode) => {
              setCropMode(mode);
              localStorage.setItem('gamedrop_crop_mode', mode);
              updateActiveQueueItem({ cropMode: mode });
            }}
            targetMb={targetMb}
            onTargetMbChange={(mb) => {
              handleTargetMbChange(mb);
              updateActiveQueueItem({ targetMb: mb });
            }}
            extraQuality={extraQuality}
            onToggleExtraQuality={(eq) => {
              setExtraQuality(eq);
              localStorage.setItem('gamedrop_extra_quality', String(eq));
              updateActiveQueueItem({ extraQuality: eq });
            }}
            sendToDiscord={sendToDiscord}
            onToggleSendToDiscord={handleToggleSendToDiscord}
            webhooks={webhooks}
            selectedWebhookIds={selectedWebhookIds}
            onToggleWebhook={handleToggleWebhook}
            onOpenWebhookModal={() => setIsWebhookModalOpen(true)}
            durationSeconds={videoMeta ? Math.max(0, endTime - startTime) : 30}
            onLoadVideo={handleBrowseVideo}
            onOpenLogs={() => setIsLogsModalOpen(true)}
            onDropIt={handleDropIt}
            onCancelEncode={handleCancelEncode}
            isProcessing={isProcessing}
            canDrop={Boolean(videoMeta)}
            progressPercent={progress?.percent}
            progress={progress}
            queueCount={queue.length}
            onDropAll={handleDropAll}
            isBatchProcessing={isBatchProcessing}
            batchCurrentIndex={batchCurrentIndex}
          />
        </div>
      </div>

      {/* Bottom Status Bar - Edge to Edge */}
      <StatusBar
        status={statusText}
        isError={isError}
        gpuInfo={gpuInfo}
        autoSaveEnabled={true}
        lastSavedPath={lastSavedPath}
        onRevealFolder={handleRevealFolder}
      />

      {/* Webhooks Modal */}
      <WebhookModal
        isOpen={isWebhookModalOpen}
        onClose={() => setIsWebhookModalOpen(false)}
        webhooks={webhooks}
        onSaveWebhooks={handleSaveWebhooks}
        selectedWebhookIds={selectedWebhookIds}
        onToggleSelectWebhook={handleToggleWebhook}
        onSelectAllWebhooks={handleSelectAllWebhooks}
      />

      {/* Logs Modal */}
      <LogsModal
        isOpen={isLogsModalOpen}
        onClose={() => setIsLogsModalOpen(false)}
        logs={logs}
        onClear={() => setLogs([])}
      />
    </div>
  );
}

export default App;
