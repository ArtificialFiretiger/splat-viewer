import { useRef, useState } from 'react';
import { Layers, Plus, Replace, Upload, X } from 'lucide-react';
import { SPLAT_PRESETS } from '../splat/proceduralSplats';
import type { SplatPresetId } from '../types/splat';

interface AddSplatModalProps {
  isOpen: boolean;
  activePresetId: string;
  isImporting: boolean;
  importError: string | null;
  onClose: () => void;
  onSelectPreset: (presetId: SplatPresetId, mode: 'replace' | 'add') => void;
  onUploadFile: (file: File, mode: 'replace' | 'add') => void;
}

function PresetGlyph({ id, accent }: { id: SplatPresetId; accent: string }) {
  if (id === 'bonsai') {
    return (
      <svg viewBox="0 0 64 48" className="w-14 h-11 shrink-0" aria-hidden="true">
        <rect x="14" y="34" width="26" height="7" rx="1.5" fill="#334155" />
        <path d="M27 34 C25 27 21 24 26 17 C29 13 33 14 31 9" stroke="#78350F" strokeWidth="3" fill="none" strokeLinecap="round" />
        <ellipse cx="18" cy="21" rx="8" ry="4.5" fill="#16A34A" opacity="0.85" />
        <ellipse cx="35" cy="18" rx="9" ry="5" fill="#22C55E" opacity="0.8" />
        <ellipse cx="28" cy="10" rx="10" ry="4.5" fill="#15803D" opacity="0.9" />
        <rect x="47" y="26" width="5" height="9" rx="1" fill="#64748B" />
        <circle cx="49.5" cy="28" r="2.2" fill={accent} />
      </svg>
    );
  }
  if (id === 'camera') {
    return (
      <svg viewBox="0 0 64 48" className="w-14 h-11 shrink-0" aria-hidden="true">
        <rect x="11" y="15" width="42" height="24" rx="3" fill="#1E293B" stroke="#94A3B8" strokeWidth="1.5" />
        <rect x="11" y="15" width="42" height="7" rx="2" fill="#CBD5E1" />
        <circle cx="33" cy="28" r="9.5" fill="#0F172A" stroke="#E2E8F0" strokeWidth="2" />
        <circle cx="33" cy="28" r="5" fill={accent} opacity="0.7" />
        <circle cx="19" cy="23" r="2" fill="#EF4444" />
        <rect x="17" y="11" width="7" height="4" rx="1" fill="#D97706" />
      </svg>
    );
  }
  if (id === 'lighthouse') {
    return (
      <svg viewBox="0 0 64 48" className="w-14 h-11 shrink-0" aria-hidden="true">
        <path d="M4 39 Q32 35 60 39" stroke="#38BDF8" strokeWidth="2.5" fill="none" />
        <path d="M8 38 Q22 18 36 38" stroke="#64748B" strokeWidth="5" fill="none" strokeLinecap="round" />
        <polygon points="43,38 46,13 51,13 54,38" fill="#F8FAFC" />
        <polygon points="44.5,28 52.5,28 52,22 45,22" fill="#EF4444" />
        <rect x="46" y="8" width="5" height="5" fill={accent} />
        <polygon points="45,8 48.5,4 52,8" fill="#EF4444" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 64 48" className="w-14 h-11 shrink-0" aria-hidden="true">
      <ellipse cx="32" cy="38" rx="18" ry="4" fill="#92400E" opacity="0.85" />
      <polygon points="32,7 16,22 20,37 44,37 48,22" fill="none" stroke="#D97706" strokeWidth="1.5" />
      <polygon points="30,36 27,17 34,14 36,36" fill="#A855F7" opacity="0.85" />
      <polygon points="36,36 39,20 43,22 40,36" fill="#22D3EE" opacity="0.8" />
      <circle cx="24" cy="24" r="1.5" fill={accent} />
      <circle cx="38" cy="17" r="1.3" fill={accent} />
    </svg>
  );
}

export function AddSplatModal({
  isOpen,
  activePresetId,
  isImporting,
  importError,
  onClose,
  onSelectPreset,
  onUploadFile,
}: AddSplatModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [placementMode, setPlacementMode] = useState<'replace' | 'add'>('replace');

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-splat-title"
    >
      <div
        className="w-full max-w-2xl rounded-xl border border-white/10 bg-[#12141A] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-white/10">
          <div>
            <h2 id="add-splat-title" className="text-base font-semibold text-slate-100">
              Add Splat to Stage
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Load a studio Gaussian splat scene or import your own .splat / .ply capture
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-white/5 transition-colors cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Placement mode selector */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-medium text-slate-300">Placement Mode</span>
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#090A0D] border border-white/10">
              <button
                type="button"
                onClick={() => setPlacementMode('replace')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  placementMode === 'replace'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Replace className="w-3.5 h-3.5" />
                Replace Stage
              </button>
              <button
                type="button"
                onClick={() => setPlacementMode('add')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  placementMode === 'add'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                Add Alongside
              </button>
            </div>
          </div>

          {/* Preset Splat Library */}
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-xs font-medium text-slate-300">Studio Splat Presets</span>
              <span className="text-xs text-slate-500 font-mono-tabular">
                Anisotropic 3D Covariance
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {SPLAT_PRESETS.map((preset) => {
                const isActive = activePresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      onSelectPreset(preset.id, placementMode);
                      onClose();
                    }}
                    className={`group flex items-center gap-3.5 p-3.5 rounded-lg border text-left transition-colors cursor-pointer ${
                      isActive
                        ? 'border-amber-500/60 bg-amber-500/10'
                        : 'border-white/10 bg-[#171A21] hover:border-white/25 hover:bg-[#1C2029]'
                    }`}
                  >
                    <div className="rounded-md bg-[#090A0D] border border-white/10 p-1.5 shrink-0">
                      <PresetGlyph id={preset.id} accent={preset.accentHex} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-slate-100 truncate">
                          {preset.name}
                        </span>
                        <Plus className="w-3.5 h-3.5 text-slate-400 group-hover:text-amber-400 shrink-0" />
                      </div>
                      <p className="mt-0.5 text-xs text-slate-400 line-clamp-1">
                        {preset.subtitle}
                      </p>
                      <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-500 font-mono-tabular">
                        <span>{preset.splatCountLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span>{isActive ? 'Loaded' : 'Ready'}</span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Upload local .splat / .ply file */}
          <div className="pt-2 border-t border-white/10">
            <input
              ref={fileInputRef}
              type="file"
              accept=".splat,.ply"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  onUploadFile(file, placementMode);
                }
                e.target.value = '';
              }}
            />
            <button
              type="button"
              disabled={isImporting}
              onClick={() => fileInputRef.current?.click()}
              className="w-full flex items-center justify-center gap-2.5 px-4 py-3 rounded-lg border border-dashed border-white/20 bg-[#0D0F14] hover:border-amber-500/60 hover:bg-[#151821] text-sm font-medium text-slate-200 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Upload className="w-4 h-4 text-amber-400" />
              <span>
                {isImporting
                  ? 'Parsing Gaussian splat buffers...'
                  : 'Import .splat or .ply file from disk'}
              </span>
            </button>
            {importError && (
              <p className="mt-2 text-xs text-rose-400" role="alert">
                {importError}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
