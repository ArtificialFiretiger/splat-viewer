import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Film, Plus } from 'lucide-react';
import { CAMERA_PATHS } from './camera/cameraPaths';
import { AddSplatModal } from './components/AddSplatModal';
import { ControlDock } from './components/ControlDock';
import { ExportMp4Modal } from './components/ExportMp4Modal';
import { SplatViewport, type SplatViewportHandle } from './components/SplatViewport';
import { mergeSplatClouds, parseSplatFile, rotateSplatCloud, transformSplatBounds } from './splat/parsers';
import { getPresetSplatCloud } from './splat/proceduralSplats';
import type {
  CameraPathId,
  CameraWaypoint,
  ExportProgress,
  ExportVideoOptions,
  SplatCloudData,
  SplatPresetId,
  SplatTransform,
  TransformGizmoMode,
} from './types/splat';
import { exportCameraPathToMp4, triggerBlobDownload } from './video/mp4Exporter';

const SPEED_OPTIONS = [0.5, 1, 1.5, 2];

const DEFAULT_SPLAT_TRANSFORM: SplatTransform = {
  position: [0, 0, 0],
  rotationDeg: [0, 0, 0],
  scale: 1,
};

export default function App() {
  const viewportRef = useRef<SplatViewportHandle | null>(null);

  const [activePresetId, setActivePresetId] = useState<string>('bonsai');
  const [splatCloud, setSplatCloud] = useState<SplatCloudData>(() => getPresetSplatCloud('bonsai'));
  const [layerCount, setLayerCount] = useState(1);

  const [activePath, setActivePath] = useState<CameraPathId>('stadium-pan');
  const [isPlaying, setIsPlaying] = useState(true);
  const [progress, setProgress] = useState(0);
  const [speedIdx, setSpeedIdx] = useState(1); // 1x
  const [loopPath, setLoopPath] = useState(true);
  const [showGuides, setShowGuides] = useState(true);
  const [splatScale, setSplatScale] = useState(1.0);
  const [splatTransform, setSplatTransform] = useState<SplatTransform>(DEFAULT_SPLAT_TRANSFORM);
  const [transformOpen, setTransformOpen] = useState(false);
  const [transformMode, setTransformMode] = useState<TransformGizmoMode>('off');
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [liveFov, setLiveFov] = useState(54);

  const effectiveBounds = useMemo(
    () => transformSplatBounds(splatCloud.bounds, splatTransform),
    [splatCloud.bounds, splatTransform]
  );

  const [waypoints, setWaypoints] = useState<CameraWaypoint[]>([]);
  const [selectedWaypointId, setSelectedWaypointId] = useState<string | null>(null);

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<ExportProgress | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [completedExport, setCompletedExport] = useState<{
    fileName: string;
    codecLabel: string;
    sizeBytes: number;
    blob: Blob;
  } | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);

  const noticeTimerRef = useRef<number | null>(null);
  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setNotice(null), 2600);
  }, []);

  const activePathMeta = useMemo(
    () => CAMERA_PATHS.find((p) => p.id === activePath) ?? CAMERA_PATHS[0],
    [activePath]
  );

  const duration = useMemo(() => {
    if (activePath === 'custom') {
      return Math.max(4, waypoints.length * 2.5);
    }
    return activePathMeta.defaultDuration;
  }, [activePath, activePathMeta.defaultDuration, waypoints.length]);

  const handleSelectPath = useCallback(
    (pathId: CameraPathId) => {
      setActivePath(pathId);
      setProgress(0);
      if (pathId === 'custom') {
        setShowGuides(true);
        if (waypoints.length >= 2) {
          setIsPlaying(true);
        } else {
          setIsPlaying(false);
        }
      } else {
        setIsPlaying(true);
      }
    },
    [waypoints.length]
  );

  const handleAddWaypoint = useCallback(() => {
    const pose = viewportRef.current?.getCurrentPose();
    if (!pose) return;

    const nextIdx = waypoints.length + 1;
    const newWp: CameraWaypoint = {
      id: `wp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label: `Shot ${nextIdx}`,
      position: [...pose.position],
      target: [...pose.target],
      fov: pose.fov,
    };

    setWaypoints((prev) => [...prev, newWp]);
    setSelectedWaypointId(newWp.id);
    setShowGuides(true);
    showNotice(`Captured Waypoint ${String(nextIdx).padStart(2, '0')} (${pose.fov}° FOV)`);
  }, [waypoints.length, showNotice]);

  const handleSelectWaypoint = useCallback(
    (id: string) => {
      const wp = waypoints.find((w) => w.id === id);
      if (!wp) return;
      setSelectedWaypointId(id);
      setIsPlaying(false);
      viewportRef.current?.flyToPose({
        position: [...wp.position],
        target: [...wp.target],
        up: [0, 1, 0],
        fov: wp.fov,
      });
    },
    [waypoints]
  );

  const handleUpdateWaypointToCurrent = useCallback(
    (id: string) => {
      const pose = viewportRef.current?.getCurrentPose();
      if (!pose) return;
      setWaypoints((prev) =>
        prev.map((w) =>
          w.id === id
            ? {
                ...w,
                position: [...pose.position],
                target: [...pose.target],
                fov: pose.fov,
              }
            : w
        )
      );
      setSelectedWaypointId(id);
      showNotice('Updated waypoint to current camera view');
    },
    [showNotice]
  );

  const handleMoveWaypoint = useCallback((id: string, dir: -1 | 1) => {
    setWaypoints((prev) => {
      const idx = prev.findIndex((w) => w.id === id);
      if (idx < 0) return prev;
      const targetIdx = idx + dir;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(targetIdx, 0, item);
      return next;
    });
  }, []);

  const handleDeleteWaypoint = useCallback((id: string) => {
    setWaypoints((prev) => prev.filter((w) => w.id !== id));
    setSelectedWaypointId((cur) => (cur === id ? null : cur));
  }, []);

  const handleClearWaypoints = useCallback(() => {
    setWaypoints([]);
    setSelectedWaypointId(null);
    if (activePath === 'custom') {
      setIsPlaying(false);
    }
  }, [activePath]);

  const handleSeedSampleWaypoints = useCallback(() => {
    const b = effectiveBounds;
    const [cx, cy, cz] = b.center;
    const r = Math.max(1.2, b.radius);

    const sample: CameraWaypoint[] = [
      {
        id: `wp-seed-1-${Date.now()}`,
        label: 'Establishing',
        position: [cx + r * 2.7, cy + r * 1.1, cz + r * 2.3],
        target: [cx, cy, cz],
        fov: 48,
      },
      {
        id: `wp-seed-2-${Date.now()}`,
        label: 'Low Hero',
        position: [cx + r * 1.4, Math.max(0.35, b.min[1] + 0.35), cz - r * 1.3],
        target: [cx, cy + r * 0.12, cz],
        fov: 42,
      },
      {
        id: `wp-seed-3-${Date.now()}`,
        label: 'Detail Macro',
        position: [cx - r * 1.15, cy + r * 0.45, cz - r * 0.9],
        target: [cx, cy + r * 0.1, cz],
        fov: 34,
      },
      {
        id: `wp-seed-4-${Date.now()}`,
        label: 'Top Reveal',
        position: [cx - r * 1.7, cy + r * 2.1, cz + r * 1.6],
        target: [cx, cy, cz],
        fov: 46,
      },
    ];

    setWaypoints(sample);
    setSelectedWaypointId(sample[0].id);
    setActivePath('custom');
    setProgress(0);
    setShowGuides(true);
    setIsPlaying(true);
    showNotice('Loaded 4-waypoint cinema spline');
  }, [effectiveBounds, showNotice]);

  const handleSelectPreset = useCallback(
    (presetId: SplatPresetId, mode: 'replace' | 'add') => {
      const nextCloud = getPresetSplatCloud(presetId);
      if (mode === 'replace') {
        setActivePresetId(presetId);
        setSplatCloud(nextCloud);
        setSplatTransform(DEFAULT_SPLAT_TRANSFORM);
        setLayerCount(1);
        setWaypoints([]);
        setSelectedWaypointId(null);
        setProgress(0);
        showNotice(`Loaded ${nextCloud.name}`);
      } else {
        const offsetX = (layerCount % 2 === 1 ? 1 : -1) * Math.ceil(layerCount / 2) * 2.4;
        const offsetZ = layerCount > 1 ? -1.4 : 0.4;
        setSplatCloud((prev) => mergeSplatClouds(prev, nextCloud, [offsetX, 0, offsetZ]));
        setLayerCount((c) => c + 1);
        setActivePresetId('custom-composite');
        showNotice(`Added ${nextCloud.name} to stage`);
      }
    },
    [layerCount, showNotice]
  );

  const handleUploadFile = useCallback(
    async (file: File, mode: 'replace' | 'add' = 'replace') => {
      setImportError(null);
      setIsImporting(true);
      try {
        const parsed = await parseSplatFile(file);
        if (mode === 'replace') {
          setSplatCloud(parsed);
          setSplatTransform(DEFAULT_SPLAT_TRANSFORM);
          setActivePresetId(parsed.id);
          setLayerCount(1);
          setWaypoints([]);
          setSelectedWaypointId(null);
          setProgress(0);
          showNotice(`Loaded ${parsed.name} (${parsed.count.toLocaleString()} splats)`);
        } else {
          const offsetX = (layerCount % 2 === 1 ? 1 : -1) * Math.ceil(layerCount / 2) * 2.4;
          setSplatCloud((prev) => mergeSplatClouds(prev, parsed, [offsetX, 0, 0.35]));
          setLayerCount((c) => c + 1);
          setActivePresetId('custom-composite');
          showNotice(`Added ${parsed.name} to stage`);
        }
        setIsAddModalOpen(false);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to parse splat file.';
        setImportError(message);
        showNotice(message);
      } finally {
        setIsImporting(false);
      }
    },
    [layerCount, showNotice]
  );

  const effectiveExportDuration = useMemo(
    () => Math.max(1.5, duration / SPEED_OPTIONS[speedIdx]),
    [duration, speedIdx]
  );

  const handleStartExport = useCallback(
    async (options: ExportVideoOptions) => {
      const viewport = viewportRef.current;
      if (!viewport) return;

      const controller = new AbortController();
      exportAbortRef.current = controller;
      setIsPlaying(false);
      setIsExporting(true);
      setExportError(null);
      setCompletedExport(null);
      setExportProgress({
        frame: 0,
        totalFrames: Math.max(2, Math.round(effectiveExportDuration * options.fps)),
        percent: 0,
        codecLabel: 'MP4',
      });

      try {
        const result = await exportCameraPathToMp4({
          viewport,
          splatCloud,
          bounds: effectiveBounds,
          activePath,
          durationSeconds: effectiveExportDuration,
          waypoints,
          loopPath,
          options,
          signal: controller.signal,
          onProgress: setExportProgress,
        });

        setCompletedExport({
          fileName: result.fileName,
          codecLabel: result.codecLabel,
          sizeBytes: result.blob.size,
          blob: result.blob,
        });
        triggerBlobDownload(result.blob, result.fileName);
        showNotice(`Rendered ${result.fileName}`);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          showNotice('MP4 render cancelled');
        } else {
          const msg = err instanceof Error ? err.message : 'Failed to render MP4 video.';
          setExportError(msg);
        }
      } finally {
        exportAbortRef.current = null;
        setIsExporting(false);
      }
    },
    [splatCloud, effectiveBounds, activePath, effectiveExportDuration, waypoints, loopPath, showNotice]
  );

  const handleCancelExport = useCallback(() => {
    exportAbortRef.current?.abort();
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (activePath === 'custom' && waypoints.length < 2) return;
        setIsPlaying((p) => !p);
      } else if (e.key === 'k' || e.key === 'K') {
        e.preventDefault();
        handleAddWaypoint();
      } else if (e.key === 'h' || e.key === 'H') {
        e.preventDefault();
        setDockCollapsed((c) => !c);
      } else if (e.key === 'g' || e.key === 'G') {
        e.preventDefault();
        setShowGuides((g) => !g);
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        setIsPlaying(false);
        viewportRef.current?.resetCamera();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activePath, waypoints.length, handleAddWaypoint]);

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#090A0D] select-none">
      {/* Full-Viewport 3D Gaussian Splat Stage */}
      <SplatViewport
        ref={viewportRef}
        splatCloud={splatCloud}
        effectiveBounds={effectiveBounds}
        splatTransform={splatTransform}
        transformMode={transformMode}
        activePath={activePath}
        isPlaying={isPlaying}
        progress={progress}
        duration={duration}
        speed={SPEED_OPTIONS[speedIdx]}
        loopPath={loopPath}
        showGuides={showGuides}
        splatScale={splatScale}
        waypoints={waypoints}
        selectedWaypointId={selectedWaypointId}
        onProgressChange={setProgress}
        onUserInterrupt={() => setIsPlaying(false)}
        onSelectWaypoint={handleSelectWaypoint}
        onSplatTransformChange={setSplatTransform}
        onDropSplatFile={(file) => handleUploadFile(file, 'replace')}
        onFovChange={setLiveFov}
      />

      {/* Minimal Top-Left Header Bar (non-occluding, zero pills, single action) */}
      <header className="fixed top-4 left-4 right-4 z-20 flex items-center justify-between gap-4 pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-4 px-3.5 py-2 rounded-lg border border-white/10 bg-[#111319]/92">
          <span className="text-sm font-semibold tracking-tight text-slate-100 whitespace-nowrap">
            LumenSplat
          </span>
          <span className="h-3.5 w-px bg-white/15" aria-hidden="true" />
          <div className="hidden sm:flex items-center gap-2 text-xs text-slate-400 font-mono-tabular whitespace-nowrap">
            <span className="text-slate-200 font-sans font-medium">{splatCloud.name}</span>
            <span aria-hidden="true">·</span>
            <span>{splatCloud.count.toLocaleString()} splats</span>
            <span aria-hidden="true">·</span>
            <span>{liveFov}° FOV</span>
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setExportError(null);
              setIsExportModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/15 bg-[#111319]/92 hover:bg-[#1C202B] text-slate-200 hover:text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-lg"
          >
            <Film className="w-3.5 h-3.5 text-amber-400" />
            <span>Render MP4</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setImportError(null);
              setIsAddModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-lg"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Splat</span>
          </button>
        </div>
      </header>

      {/* Quiet Transient Action Toast */}
      {notice && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-30 pointer-events-none px-3.5 py-1.5 rounded-lg border border-white/12 bg-[#111319]/95 text-xs font-medium text-slate-100 shadow-lg">
          {notice}
        </div>
      )}

      {/* Collapsible Bottom Control Dock */}
      <ControlDock
        collapsed={dockCollapsed}
        onToggleCollapse={() => setDockCollapsed((c) => !c)}
        activePath={activePath}
        onSelectPath={handleSelectPath}
        isPlaying={isPlaying}
        onTogglePlay={() => {
          if (activePath === 'custom' && waypoints.length < 2) return;
          if (!isPlaying && progress >= 0.995) {
            setProgress(0);
          }
          setIsPlaying((p) => !p);
        }}
        progress={progress}
        duration={duration}
        onScrub={(next) => {
          setIsPlaying(false);
          setProgress(next);
        }}
        speed={SPEED_OPTIONS[speedIdx]}
        onCycleSpeed={() => setSpeedIdx((i) => (i + 1) % SPEED_OPTIONS.length)}
        loopPath={loopPath}
        onToggleLoop={() => setLoopPath((l) => !l)}
        showGuides={showGuides}
        onToggleGuides={() => setShowGuides((g) => !g)}
        splatScale={splatScale}
        onSplatScaleChange={setSplatScale}
        onReorientSplat={(axis) => {
          setSplatCloud((prev) => rotateSplatCloud(prev, axis));
          showNotice(axis === 'flip180' ? 'Flipped splat 180°' : 'Tilted splat 90°');
        }}
        splatTransform={splatTransform}
        onSplatTransformChange={setSplatTransform}
        onResetSplatTransform={() => {
          setSplatTransform(DEFAULT_SPLAT_TRANSFORM);
          showNotice('Reset splat transform');
        }}
        transformOpen={transformOpen}
        onToggleTransformOpen={() => {
          setTransformOpen((open) => {
            const next = !open;
            if (next) {
              setTransformMode((m) => (m === 'off' ? 'translate' : m));
            } else {
              setTransformMode('off');
            }
            return next;
          });
        }}
        transformMode={transformMode}
        onSelectTransformMode={setTransformMode}
        waypoints={waypoints}
        selectedWaypointId={selectedWaypointId}
        onAddWaypoint={handleAddWaypoint}
        onSelectWaypoint={handleSelectWaypoint}
        onUpdateWaypointToCurrent={handleUpdateWaypointToCurrent}
        onMoveWaypoint={handleMoveWaypoint}
        onDeleteWaypoint={handleDeleteWaypoint}
        onClearWaypoints={handleClearWaypoints}
        onSeedSampleWaypoints={handleSeedSampleWaypoints}
        onResetCamera={() => {
          setIsPlaying(false);
          viewportRef.current?.resetCamera();
        }}
      />

      {/* Add / Import Splat Modal */}
      <AddSplatModal
        isOpen={isAddModalOpen}
        activePresetId={activePresetId}
        isImporting={isImporting}
        importError={importError}
        onClose={() => setIsAddModalOpen(false)}
        onSelectPreset={handleSelectPreset}
        onUploadFile={handleUploadFile}
      />

      {/* Render Camera Path to MP4 Modal */}
      <ExportMp4Modal
        isOpen={isExportModalOpen}
        splatName={splatCloud.name}
        pathLabel={activePathMeta.label}
        effectiveDuration={effectiveExportDuration}
        canExport={activePath !== 'custom' || waypoints.length >= 2}
        isExporting={isExporting}
        progress={exportProgress}
        exportError={exportError}
        completedFile={
          completedExport
            ? {
                fileName: completedExport.fileName,
                codecLabel: completedExport.codecLabel,
                sizeBytes: completedExport.sizeBytes,
                onRedownload: () => triggerBlobDownload(completedExport.blob, completedExport.fileName),
              }
            : null
        }
        onClose={() => setIsExportModalOpen(false)}
        onStartExport={handleStartExport}
        onCancelExport={handleCancelExport}
      />
    </div>
  );
}
