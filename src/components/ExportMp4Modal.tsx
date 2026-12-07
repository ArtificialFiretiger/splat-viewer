import { useState } from 'react';
import { CheckCircle2, Download, Film, X } from 'lucide-react';
import type { ExportProgress, ExportVideoOptions } from '../types/splat';

interface ExportMp4ModalProps {
  isOpen: boolean;
  splatName: string;
  pathLabel: string;
  effectiveDuration: number;
  canExport: boolean;
  isExporting: boolean;
  progress: ExportProgress | null;
  exportError: string | null;
  completedFile: { fileName: string; codecLabel: string; sizeBytes: number; onRedownload: () => void } | null;
  onClose: () => void;
  onStartExport: (options: ExportVideoOptions) => void;
  onCancelExport: () => void;
}

const RESOLUTIONS = [
  { id: '720p', label: '720p HD', sub: '1280 × 720', width: 1280, height: 720 },
  { id: '1080p', label: '1080p FHD', sub: '1920 × 1080', width: 1920, height: 1080 },
  { id: 'square', label: 'Square', sub: '1080 × 1080', width: 1080, height: 1080 },
] as const;

const FPS_OPTIONS = [24, 30, 60] as const;

const BITRATE_OPTIONS = [
  { label: 'Standard', sub: '8 Mbps', bitrate: 8_000_000 },
  { label: 'High', sub: '16 Mbps', bitrate: 16_000_000 },
  { label: 'Master', sub: '28 Mbps', bitrate: 28_000_000 },
] as const;

export function ExportMp4Modal({
  isOpen,
  splatName,
  pathLabel,
  effectiveDuration,
  canExport,
  isExporting,
  progress,
  exportError,
  completedFile,
  onClose,
  onStartExport,
  onCancelExport,
}: ExportMp4ModalProps) {
  const [resId, setResId] = useState<'720p' | '1080p' | 'square'>('1080p');
  const [fps, setFps] = useState<number>(30);
  const [bitrate, setBitrate] = useState<number>(16_000_000);
  const [includeGuides, setIncludeGuides] = useState(false);

  if (!isOpen) return null;

  const selectedRes = RESOLUTIONS.find((r) => r.id === resId) ?? RESOLUTIONS[1];
  const totalFrames = Math.max(2, Math.round(effectiveDuration * fps));

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4"
      onClick={() => {
        if (!isExporting) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-mp4-title"
    >
      <div
        className="w-full max-w-lg rounded-xl border border-white/10 bg-[#12141A] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <Film className="w-4 h-4 text-amber-400 shrink-0" />
            <div>
              <h2 id="export-mp4-title" className="text-base font-semibold text-slate-100">
                Render Camera Path to MP4
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                {splatName} · {pathLabel}
              </p>
            </div>
          </div>
          {!isExporting && (
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-white/5 transition-colors cursor-pointer"
              aria-label="Close export modal"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="p-6 space-y-5">
          {/* Resolution */}
          <div>
            <span className="block text-xs font-medium text-slate-300 mb-2">Resolution</span>
            <div className="grid grid-cols-3 gap-2">
              {RESOLUTIONS.map((r) => {
                const active = resId === r.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    disabled={isExporting}
                    onClick={() => setResId(r.id)}
                    className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer disabled:opacity-50 ${
                      active
                        ? 'border-amber-500/70 bg-amber-500/12 text-slate-100'
                        : 'border-white/10 bg-[#171A21] text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <div className="text-xs font-semibold">{r.label}</div>
                    <div className="mt-0.5 text-[11px] font-mono-tabular text-slate-400">{r.sub}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Frame Rate & Quality */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <span className="block text-xs font-medium text-slate-300 mb-2">Frame Rate</span>
              <div className="grid grid-cols-3 gap-1.5">
                {FPS_OPTIONS.map((f) => {
                  const active = fps === f;
                  return (
                    <button
                      key={f}
                      type="button"
                      disabled={isExporting}
                      onClick={() => setFps(f)}
                      className={`py-2 rounded-lg border text-xs font-mono-tabular font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                        active
                          ? 'border-amber-500/70 bg-amber-500 text-slate-950 font-semibold'
                          : 'border-white/10 bg-[#171A21] text-slate-300 hover:border-white/25'
                      }`}
                    >
                      {f} fps
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-300 mb-2">Bitrate Quality</span>
              <div className="grid grid-cols-3 gap-1.5">
                {BITRATE_OPTIONS.map((q) => {
                  const active = bitrate === q.bitrate;
                  return (
                    <button
                      key={q.label}
                      type="button"
                      disabled={isExporting}
                      onClick={() => setBitrate(q.bitrate)}
                      className={`py-1.5 px-1 rounded-lg border text-center transition-colors cursor-pointer disabled:opacity-50 ${
                        active
                          ? 'border-amber-500/70 bg-amber-500/15 text-amber-300'
                          : 'border-white/10 bg-[#171A21] text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <div className="text-[11px] font-semibold">{q.label}</div>
                      <div className="text-[10px] font-mono-tabular text-slate-400">{q.sub}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Summary & Guide Toggle */}
          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg border border-white/10 bg-[#0D0F14]">
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                disabled={isExporting}
                checked={includeGuides}
                onChange={(e) => setIncludeGuides(e.target.checked)}
                className="accent-amber-500 rounded cursor-pointer"
              />
              <span>Include 3D path & waypoint guides</span>
            </label>
            <span className="text-[11px] font-mono-tabular text-slate-400 whitespace-nowrap">
              {effectiveDuration.toFixed(1)}s · {totalFrames} frames
            </span>
          </div>

          {/* Render Progress */}
          {isExporting && progress && (
            <div className="space-y-2 p-3.5 rounded-lg border border-amber-500/30 bg-[#0D0F14]">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-200 font-medium">
                  Encoding {progress.codecLabel}...
                </span>
                <span className="font-mono-tabular text-amber-400">
                  {progress.frame} / {progress.totalFrames} ({progress.percent}%)
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-amber-500 transition-[width] duration-100"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>
            </div>
          )}

          {/* Completion Banner */}
          {!isExporting && completedFile && (
            <div className="flex items-center justify-between gap-3 p-3.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10">
              <div className="flex items-center gap-2.5 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-100 truncate">
                    {completedFile.fileName}
                  </div>
                  <div className="text-[11px] font-mono-tabular text-slate-400">
                    {completedFile.codecLabel} · {(completedFile.sizeBytes / (1024 * 1024)).toFixed(2)} MB
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={completedFile.onRedownload}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium text-slate-100 shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Save Again
              </button>
            </div>
          )}

          {exportError && (
            <p className="text-xs text-rose-400" role="alert">
              {exportError}
            </p>
          )}

          {!canExport && (
            <p className="text-xs text-amber-300">
              Add at least 2 waypoints to export the custom Waypoints path.
            </p>
          )}

          {/* Footer CTA */}
          <div className="flex items-center justify-end gap-2 pt-1">
            {isExporting ? (
              <button
                type="button"
                onClick={onCancelExport}
                className="px-4 py-2 rounded-lg border border-rose-500/40 bg-rose-500/15 hover:bg-rose-500/25 text-xs font-semibold text-rose-200 transition-colors cursor-pointer"
              >
                Cancel Render
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg bg-white/6 hover:bg-white/12 text-xs font-medium text-slate-300 transition-colors cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={!canExport}
                  onClick={() =>
                    onStartExport({
                      width: selectedRes.width,
                      height: selectedRes.height,
                      fps,
                      bitrate,
                      includeGuides,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-white/10 disabled:text-slate-500 text-slate-950 text-xs font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  <Film className="w-3.5 h-3.5" />
                  <span>Render & Download MP4</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
