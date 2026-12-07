import { useRef } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Eye,
  EyeOff,
  MapPin,
  Maximize2,
  Move,
  Move3d,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  RotateCcw,
  RotateCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { CAMERA_PATHS } from '../camera/cameraPaths';
import type {
  CameraPathId,
  CameraWaypoint,
  SplatTransform,
  TransformGizmoMode,
} from '../types/splat';

interface ControlDockProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  activePath: CameraPathId;
  onSelectPath: (path: CameraPathId) => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  progress: number;
  duration: number;
  onScrub: (nextProgress: number) => void;
  speed: number;
  onCycleSpeed: () => void;
  loopPath: boolean;
  onToggleLoop: () => void;
  showGuides: boolean;
  onToggleGuides: () => void;
  splatScale: number;
  onSplatScaleChange: (scale: number) => void;
  onReorientSplat: (axis: 'x90' | 'flip180') => void;
  splatTransform: SplatTransform;
  onSplatTransformChange: (next: SplatTransform) => void;
  onResetSplatTransform: () => void;
  transformOpen: boolean;
  onToggleTransformOpen: () => void;
  transformMode: TransformGizmoMode;
  onSelectTransformMode: (mode: TransformGizmoMode) => void;
  waypoints: CameraWaypoint[];
  selectedWaypointId: string | null;
  onAddWaypoint: () => void;
  onSelectWaypoint: (id: string) => void;
  onUpdateWaypointToCurrent: (id: string) => void;
  onMoveWaypoint: (id: string, direction: -1 | 1) => void;
  onDeleteWaypoint: (id: string) => void;
  onClearWaypoints: () => void;
  onSeedSampleWaypoints: () => void;
  onResetCamera: () => void;
}

const SPEED_OPTIONS = [0.5, 1, 1.5, 2];

export function ControlDock({
  collapsed,
  onToggleCollapse,
  activePath,
  onSelectPath,
  isPlaying,
  onTogglePlay,
  progress,
  duration,
  onScrub,
  speed,
  onCycleSpeed,
  loopPath,
  onToggleLoop,
  showGuides,
  onToggleGuides,
  splatScale,
  onSplatScaleChange,
  onReorientSplat,
  splatTransform,
  onSplatTransformChange,
  onResetSplatTransform,
  transformOpen,
  onToggleTransformOpen,
  transformMode,
  onSelectTransformMode,
  waypoints,
  selectedWaypointId,
  onAddWaypoint,
  onSelectWaypoint,
  onUpdateWaypointToCurrent,
  onMoveWaypoint,
  onDeleteWaypoint,
  onClearWaypoints,
  onSeedSampleWaypoints,
  onResetCamera,
}: ControlDockProps) {
  const pathStripRef = useRef<HTMLDivElement | null>(null);
  const currentTime = (progress * duration).toFixed(1);
  const totalTime = duration.toFixed(1);
  const showWaypointRack = activePath === 'custom';

  const scrollPaths = (dir: -1 | 1) => {
    pathStripRef.current?.scrollBy({ left: dir * 240, behavior: 'smooth' });
  };

  return (
    <div
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-20 w-[min(960px,95vw)] pointer-events-none flex flex-col items-center"
    >
      {/* Collapse / Expand Handle */}
      <button
        type="button"
        onClick={onToggleCollapse}
        className="pointer-events-auto inline-flex items-center gap-1.5 px-3 py-1 rounded-t-lg border border-b-0 border-white/12 bg-[#111319]/95 text-[11px] font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
        title="Toggle controls (H)"
      >
        {collapsed ? (
          <>
            <ChevronUp className="w-3.5 h-3.5 text-amber-400" />
            <span>Show Controls</span>
          </>
        ) : (
          <>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            <span>Hide Controls</span>
          </>
        )}
      </button>

      {/* Main Dock Panel (solid semi-opaque surface, NO backdrop-filter over WebGL) */}
      <div
        className={`pointer-events-auto w-full rounded-xl border border-white/12 bg-[#111319]/95 shadow-2xl transition-transform duration-200 ease-out origin-bottom ${
          collapsed ? 'translate-y-[120%] opacity-0 pointer-events-none h-0 overflow-hidden border-0' : 'translate-y-0 opacity-100'
        }`}
      >
        {/* Row 1: Camera Paths + Quick Add Waypoint */}
        <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 px-3.5 pt-3 pb-2.5 border-b border-white/10">
          <div className="flex items-center gap-1 flex-1 min-w-0">
            <button
              type="button"
              onClick={() => scrollPaths(-1)}
              aria-label="Scroll camera paths left"
              className="hidden sm:inline-flex items-center justify-center w-6 h-7 rounded-md text-slate-400 hover:text-white hover:bg-white/8 shrink-0 cursor-pointer transition-colors"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>

            <div
              ref={pathStripRef}
              className="flex items-center gap-1 overflow-x-auto studio-scroll pb-0.5 flex-1 min-w-0"
            >
              {CAMERA_PATHS.map((path) => {
                const active = activePath === path.id;
                const isCustom = path.id === 'custom';
                return (
                  <button
                    key={path.id}
                    type="button"
                    onClick={(e) => {
                      onSelectPath(path.id);
                      e.currentTarget.scrollIntoView({
                        block: 'nearest',
                        inline: 'center',
                        behavior: 'smooth',
                      });
                    }}
                    title={path.description}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-amber-500 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-white hover:bg-white/8'
                    }`}
                  >
                    {path.shortLabel}
                    {isCustom && waypoints.length > 0 && (
                      <span
                        className={`ml-1.5 font-mono-tabular text-[11px] ${
                          active ? 'text-slate-900' : 'text-amber-400'
                        }`}
                      >
                        ({waypoints.length})
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => scrollPaths(1)}
              aria-label="Scroll camera paths right"
              className="hidden sm:inline-flex items-center justify-center w-6 h-7 rounded-md text-slate-400 hover:text-white hover:bg-white/8 shrink-0 cursor-pointer transition-colors"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onAddWaypoint}
              title="Capture current camera position & look-at as a waypoint (K)"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/15 border border-white/12 text-xs font-medium text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-amber-400" />
              <span>Add Waypoint</span>
            </button>
            <button
              type="button"
              onClick={onResetCamera}
              title="Reset camera framing (R)"
              className="p-1.5 rounded-lg bg-white/5 hover:bg-white/12 border border-white/10 text-slate-300 hover:text-white transition-colors cursor-pointer"
              aria-label="Reset camera"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Row 2: Transport, Scrubber, Speed, Guides, Splat Size */}
        <div className="flex flex-wrap items-center gap-3 px-3.5 py-2.5">
          {/* Play / Pause */}
          <button
            type="button"
            onClick={onTogglePlay}
            disabled={activePath === 'custom' && waypoints.length < 2}
            title={
              activePath === 'custom' && waypoints.length < 2
                ? 'Add at least 2 waypoints to play custom camera path'
                : isPlaying
                  ? 'Pause path (Space)'
                  : 'Play camera path (Space)'
            }
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-white/10 disabled:text-slate-500 text-slate-950 transition-colors shrink-0 cursor-pointer disabled:cursor-not-allowed"
            aria-label={isPlaying ? 'Pause camera path' : 'Play camera path'}
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
          </button>

          {/* Timeline Scrubber */}
          <div className="flex items-center gap-2.5 flex-1 min-w-[180px]">
            <span className="text-[11px] font-mono-tabular text-slate-400 whitespace-nowrap shrink-0">
              {currentTime}s / {totalTime}s
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.002}
              value={progress}
              onChange={(e) => onScrub(parseFloat(e.target.value))}
              aria-label="Camera path timeline"
              className="studio-slider w-full"
            />
          </div>

          {/* Speed & Loop & Guides */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onCycleSpeed}
              title={`Playback speed (options: ${SPEED_OPTIONS.join('x, ')}x)`}
              className="px-2.5 py-1 rounded-md bg-white/5 hover:bg-white/12 border border-white/10 text-xs font-mono-tabular text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {speed}x
            </button>

            <button
              type="button"
              onClick={onToggleLoop}
              title={loopPath ? 'Looping enabled' : 'Looping disabled'}
              className={`p-1.5 rounded-md border transition-colors cursor-pointer ${
                loopPath
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                  : 'bg-white/5 border-white/10 text-slate-400 hover:text-slate-200'
              }`}
              aria-label="Toggle loop"
            >
              <Repeat className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={onToggleGuides}
              title={showGuides ? 'Hide 3D path & waypoint guides (G)' : 'Show 3D path & waypoint guides (G)'}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showGuides
                  ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                  : 'bg-white/5 border-white/10 text-slate-400 hover:text-slate-200'
              }`}
            >
              {showGuides ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              <span>Path</span>
            </button>
            <button
              type="button"
              onClick={onToggleTransformOpen}
              title="Move, rotate, and scale the splat object"
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                transformOpen
                  ? 'bg-amber-500/18 border-amber-500/50 text-amber-300'
                  : 'bg-white/5 border-white/10 text-slate-300 hover:text-white'
              }`}
            >
              <Move3d className="w-3.5 h-3.5" />
              <span>Transform</span>
            </button>
          </div>

          {/* Splat Kernel Scale & Orientation Calibration */}
          <div className="hidden sm:flex items-center gap-2 pl-2 border-l border-white/10 shrink-0">
            <span className="text-[11px] text-slate-400 whitespace-nowrap">Splat Size</span>
            <input
              type="range"
              min={0.4}
              max={1.8}
              step={0.05}
              value={splatScale}
              onChange={(e) => onSplatScaleChange(parseFloat(e.target.value))}
              aria-label="Gaussian splat kernel size"
              className="studio-slider w-20"
            />
            <span className="text-[11px] font-mono-tabular text-slate-300 w-8 text-right">
              {splatScale.toFixed(1)}x
            </span>
          </div>

          <div className="flex items-center gap-1 pl-2 border-l border-white/10 shrink-0">
            <button
              type="button"
              onClick={() => onReorientSplat('flip180')}
              title="Flip splat upside down (180° X)"
              className="px-2 py-1 rounded-md bg-white/5 hover:bg-white/12 border border-white/10 text-[11px] font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
            >
              Flip
            </button>
            <button
              type="button"
              onClick={() => onReorientSplat('x90')}
              title="Tilt splat 90° (Z-up / Y-up conversion)"
              className="px-2 py-1 rounded-md bg-white/5 hover:bg-white/12 border border-white/10 text-[11px] font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
            >
              Tilt 90°
            </button>
          </div>
        </div>

        {/* Splat Transform Drawer (Move, Rotate, Scale + 3D Viewport Gizmo) */}
        {transformOpen && (
          <div className="px-3.5 py-2.5 border-t border-white/10 bg-[#0D0F14]">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-medium text-slate-300 mr-1">3D Gizmo</span>
                {(
                  [
                    { id: 'translate', label: 'Move', Icon: Move },
                    { id: 'rotate', label: 'Rotate', Icon: RotateCw },
                    { id: 'scale', label: 'Scale', Icon: Maximize2 },
                  ] as const
                ).map(({ id, label, Icon }) => {
                  const active = transformMode === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onSelectTransformMode(active ? 'off' : id)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] font-medium transition-colors cursor-pointer ${
                        active
                          ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
                          : 'bg-white/5 border-white/10 text-slate-300 hover:text-white hover:bg-white/10'
                      }`}
                    >
                      <Icon className="w-3 h-3" />
                      <span>{label}</span>
                    </button>
                  );
                })}
                {transformMode !== 'off' && (
                  <button
                    type="button"
                    onClick={() => onSelectTransformMode('off')}
                    className="px-2 py-1 rounded-md bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] text-slate-400 hover:text-slate-200 cursor-pointer"
                  >
                    Hide Gizmo
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={onResetSplatTransform}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/5 hover:bg-white/12 border border-white/10 text-[11px] font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset Transform</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {/* Position X / Y / Z */}
              <div className="p-2.5 rounded-lg border border-white/8 bg-[#12151C] space-y-1.5">
                <div className="text-[11px] font-medium text-slate-300">Move (Position)</div>
                {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                  <div key={axis} className="flex items-center gap-2">
                    <span className="w-3 text-[11px] font-mono-tabular text-slate-400">{axis}</span>
                    <input
                      type="range"
                      min={-4}
                      max={4}
                      step={0.05}
                      value={splatTransform.position[idx]}
                      onChange={(e) => {
                        const nextPos: [number, number, number] = [...splatTransform.position];
                        nextPos[idx] = parseFloat(e.target.value);
                        onSplatTransformChange({ ...splatTransform, position: nextPos });
                      }}
                      aria-label={`Move splat ${axis}`}
                      className="studio-slider flex-1"
                    />
                    <span className="w-11 text-right text-[11px] font-mono-tabular text-slate-300">
                      {splatTransform.position[idx].toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>

              {/* Rotation X / Y / Z */}
              <div className="p-2.5 rounded-lg border border-white/8 bg-[#12151C] space-y-1.5">
                <div className="text-[11px] font-medium text-slate-300">Rotate (Degrees)</div>
                {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                  <div key={axis} className="flex items-center gap-2">
                    <span className="w-3 text-[11px] font-mono-tabular text-slate-400">{axis}</span>
                    <input
                      type="range"
                      min={-180}
                      max={180}
                      step={1}
                      value={splatTransform.rotationDeg[idx]}
                      onChange={(e) => {
                        const nextRot: [number, number, number] = [...splatTransform.rotationDeg];
                        nextRot[idx] = parseFloat(e.target.value);
                        onSplatTransformChange({ ...splatTransform, rotationDeg: nextRot });
                      }}
                      aria-label={`Rotate splat ${axis}`}
                      className="studio-slider flex-1"
                    />
                    <span className="w-11 text-right text-[11px] font-mono-tabular text-slate-300">
                      {Math.round(splatTransform.rotationDeg[idx])}°
                    </span>
                  </div>
                ))}
              </div>

              {/* Object Scale */}
              <div className="p-2.5 rounded-lg border border-white/8 bg-[#12151C] flex flex-col justify-between gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-slate-300">Scale (Object)</span>
                  <span className="text-[11px] font-mono-tabular text-amber-300">
                    {splatTransform.scale.toFixed(2)}x
                  </span>
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={3.0}
                  step={0.05}
                  value={splatTransform.scale}
                  onChange={(e) =>
                    onSplatTransformChange({
                      ...splatTransform,
                      scale: parseFloat(e.target.value),
                    })
                  }
                  aria-label="Scale splat object"
                  className="studio-slider w-full"
                />
                <div className="grid grid-cols-4 gap-1">
                  {[0.5, 1.0, 1.5, 2.0].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => onSplatTransformChange({ ...splatTransform, scale: preset })}
                      className={`py-1 rounded text-[11px] font-mono-tabular transition-colors cursor-pointer ${
                        Math.abs(splatTransform.scale - preset) < 0.03
                          ? 'bg-amber-500 text-slate-950 font-semibold'
                          : 'bg-white/6 text-slate-300 hover:bg-white/12'
                      }`}
                    >
                      {preset.toFixed(1)}x
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Row 3: Custom Waypoints Authoring Strip (shown when Waypoints path is selected) */}
        {showWaypointRack && (
          <div className="px-3.5 py-2.5 border-t border-white/10 bg-[#0D0F14] rounded-b-xl">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2 text-xs text-slate-300">
                <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span className="font-medium">Camera Waypoints</span>
                <span className="text-slate-500 hidden sm:inline">
                  Orbit anywhere and press Add Waypoint (K) to build a custom spline
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={onSeedSampleWaypoints}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Sparkles className="w-3 h-3 text-amber-400" />
                  <span>Sample Loop</span>
                </button>
                {waypoints.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearWaypoints}
                    className="px-2.5 py-1 rounded-md bg-white/5 hover:bg-rose-500/15 border border-white/10 hover:border-rose-500/30 text-[11px] font-medium text-slate-400 hover:text-rose-300 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            {waypoints.length === 0 ? (
              <div className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg border border-dashed border-white/12 text-xs text-slate-400">
                <span>
                  No waypoints captured yet. Move the camera in the 3D viewport and click{' '}
                  <strong className="text-slate-200">Add Waypoint</strong> (or press{' '}
                  <kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono-tabular text-[10px] text-slate-200">
                    K
                  </kbd>
                  ).
                </span>
                <button
                  type="button"
                  onClick={onAddWaypoint}
                  className="px-3 py-1 rounded-md bg-amber-500 text-slate-950 font-medium whitespace-nowrap shrink-0 cursor-pointer hover:bg-amber-400 transition-colors"
                >
                  + Capture First
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2 overflow-x-auto studio-scroll pb-1">
                {waypoints.map((wp, idx) => {
                  const selected = wp.id === selectedWaypointId;
                  return (
                    <div
                      key={wp.id}
                      className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border shrink-0 transition-colors ${
                        selected
                          ? 'border-amber-500/70 bg-amber-500/12'
                          : 'border-white/10 bg-[#151821] hover:border-white/25'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectWaypoint(wp.id)}
                        className="text-left cursor-pointer"
                        title="Fly camera to this waypoint"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-mono-tabular font-semibold text-amber-400">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <span className="text-xs font-medium text-slate-100 whitespace-nowrap">
                            {wp.label}
                          </span>
                        </div>
                        <div className="text-[10px] font-mono-tabular text-slate-400 whitespace-nowrap">
                          {wp.position[0].toFixed(1)}, {wp.position[1].toFixed(1)}, {wp.position[2].toFixed(1)} · {wp.fov}°
                        </div>
                      </button>

                      <div className="flex items-center gap-0.5 pl-1.5 border-l border-white/10">
                        <button
                          type="button"
                          onClick={() => onUpdateWaypointToCurrent(wp.id)}
                          title="Overwrite with current camera view"
                          className="p-1 rounded text-slate-400 hover:text-sky-300 hover:bg-white/5 cursor-pointer"
                          aria-label="Update waypoint to current camera"
                        >
                          <RefreshCw className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => onMoveWaypoint(wp.id, -1)}
                          title="Move earlier"
                          className="p-1 rounded text-slate-400 hover:text-white disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                          aria-label="Move waypoint left"
                        >
                          <ArrowLeft className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === waypoints.length - 1}
                          onClick={() => onMoveWaypoint(wp.id, 1)}
                          title="Move later"
                          className="p-1 rounded text-slate-400 hover:text-white disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                          aria-label="Move waypoint right"
                        >
                          <ArrowRight className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteWaypoint(wp.id)}
                          title="Remove waypoint"
                          className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-white/5 cursor-pointer"
                          aria-label="Delete waypoint"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
