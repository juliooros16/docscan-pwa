import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Contrast,
  RotateCcw,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import type { FilterType } from '../types';
import { applyScanFilter, canvasToBlob } from '../lib/imageProcessing';

interface FilterEditorProps {
  warpedCanvas: HTMLCanvasElement;
  initialFilter?: FilterType;
  initialBrightness?: number;
  initialContrast?: number;
  queueInfo?: { current: number; total: number };
  onBack: () => void;
  onSave: (result: {
    filter: FilterType;
    brightness: number;
    contrast: number;
    processedBlob: Blob;
    thumbnailBlob: Blob;
    width: number;
    height: number;
  }) => void;
}

const FILTER_OPTIONS: Array<{ id: FilterType; label: string; shortDesc: string }> = [
  { id: 'original', label: 'Original', shortDesc: 'Sin filtro' },
  { id: 'magic', label: 'Color Mágico', shortDesc: 'Realza texto' },
  { id: 'grayscale', label: 'Grises', shortDesc: 'Tonos suaves' },
  { id: 'bw', label: 'Blanco y Negro', shortDesc: 'Umbral puro' },
];

export function FilterEditor({
  warpedCanvas,
  initialFilter = 'magic',
  initialBrightness = 0,
  initialContrast = 0,
  queueInfo,
  onBack,
  onSave,
}: FilterEditorProps) {
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [filter, setFilter] = useState<FilterType>(initialFilter);
  const [brightness, setBrightness] = useState<number>(initialBrightness);
  const [contrast, setContrast] = useState<number>(initialContrast);
  const [showSliders, setShowSliders] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [filterThumbs, setFilterThumbs] = useState<Record<FilterType, string> | null>(
    null
  );

  // Create a fast working preview canvas (max 1050px) so sliders and filter switches feel instant
  const previewSource = useMemo(() => {
    const maxDim = 1050;
    const scale = Math.min(1, maxDim / Math.max(warpedCanvas.width, warpedCanvas.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(warpedCanvas.width * scale));
    c.height = Math.max(1, Math.round(warpedCanvas.height * scale));
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (ctx) {
      ctx.drawImage(warpedCanvas, 0, 0, c.width, c.height);
    }
    return c;
  }, [warpedCanvas]);

  // Generate mini filter preview thumbnails once
  useEffect(() => {
    const maxThumb = 140;
    const scale = Math.min(
      1,
      maxThumb / Math.max(warpedCanvas.width, warpedCanvas.height)
    );
    const small = document.createElement('canvas');
    small.width = Math.max(1, Math.round(warpedCanvas.width * scale));
    small.height = Math.max(1, Math.round(warpedCanvas.height * scale));
    const sCtx = small.getContext('2d', { willReadFrequently: true });
    if (!sCtx) return;
    sCtx.drawImage(warpedCanvas, 0, 0, small.width, small.height);

    const urls: Partial<Record<FilterType, string>> = {};
    for (const opt of FILTER_OPTIONS) {
      const rendered = applyScanFilter(small, opt.id, 0, 0);
      urls[opt.id] = rendered.toDataURL('image/jpeg', 0.72);
    }
    setFilterThumbs(urls as Record<FilterType, string>);
  }, [warpedCanvas]);

  // Re-render live preview when filter / brightness / contrast changes
  useEffect(() => {
    const target = previewCanvasRef.current;
    if (!target) return;

    const rafId = requestAnimationFrame(() => {
      const filtered = applyScanFilter(previewSource, filter, brightness, contrast);
      target.width = filtered.width;
      target.height = filtered.height;
      const ctx = target.getContext('2d');
      if (ctx) {
        ctx.drawImage(filtered, 0, 0);
      }
    });

    return () => cancelAnimationFrame(rafId);
  }, [previewSource, filter, brightness, contrast]);

  const handleSave = async () => {
    if (isSaving) return;
    setIsSaving(true);

    // Yield one frame to paint the saving state before full-res filter pass
    await new Promise((r) => requestAnimationFrame(r));

    try {
      const fullFiltered = applyScanFilter(warpedCanvas, filter, brightness, contrast);
      const processedBlob = await canvasToBlob(fullFiltered, 'image/jpeg', 0.9);

      const thumbScale = Math.min(
        1,
        420 / Math.max(fullFiltered.width, fullFiltered.height)
      );
      const thumbCanvas = document.createElement('canvas');
      thumbCanvas.width = Math.max(1, Math.round(fullFiltered.width * thumbScale));
      thumbCanvas.height = Math.max(1, Math.round(fullFiltered.height * thumbScale));
      const tCtx = thumbCanvas.getContext('2d');
      if (tCtx) {
        tCtx.drawImage(fullFiltered, 0, 0, thumbCanvas.width, thumbCanvas.height);
      }
      const thumbnailBlob = await canvasToBlob(thumbCanvas, 'image/jpeg', 0.8);

      onSave({
        filter,
        brightness,
        contrast,
        processedBlob,
        thumbnailBlob,
        width: fullFiltered.width,
        height: fullFiltered.height,
      });
    } catch (err) {
      console.error('Error guardando filtro:', err);
      setIsSaving(false);
    }
  };

  const hasAdjustments = brightness !== 0 || contrast !== 0;

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-slate-950 text-white select-none">
      {/* Top bar */}
      <header className="safe-top flex items-center justify-between px-4 pb-3 border-b border-white/10 bg-slate-950/90 backdrop-blur-md">
        <button
          type="button"
          onClick={onBack}
          className="flex h-10 items-center gap-1.5 rounded-xl px-3 text-sm font-medium text-slate-300 hover:bg-white/10 active:scale-95 transition"
        >
          <ArrowLeft className="h-5 w-5" />
          <span>Recorte</span>
        </button>

        <div className="flex flex-col items-center">
          <h2 className="text-sm font-bold tracking-tight">Mejorar escaneo</h2>
          {queueInfo && queueInfo.total > 1 && (
            <span className="text-[11px] font-medium text-teal-400">
              Imagen {queueInfo.current} de {queueInfo.total}
            </span>
          )}
        </div>

        <button
          type="button"
          disabled={isSaving}
          onClick={handleSave}
          className="flex h-10 items-center gap-1.5 rounded-xl bg-teal-500 px-4 text-sm font-semibold text-white shadow-md shadow-teal-500/25 hover:bg-teal-400 disabled:opacity-50 active:scale-95 transition"
        >
          <Check className="h-4 w-4" />
          <span>
            {isSaving
              ? 'Guardando...'
              : queueInfo && queueInfo.current < queueInfo.total
                ? 'Siguiente'
                : 'Guardar'}
          </span>
        </button>
      </header>

      {/* Main Document Preview */}
      <div className="relative flex-1 overflow-hidden flex items-center justify-center p-4 sm:p-6 bg-slate-950">
        <canvas
          ref={previewCanvasRef}
          className="max-h-full max-w-full rounded-md object-contain shadow-2xl shadow-black/70 ring-1 ring-white/10"
        />
      </div>

      {/* Filter & Adjustment Dock */}
      <footer className="safe-bottom border-t border-white/10 bg-slate-900/95 px-4 pt-3">
        <div className="mx-auto max-w-xl space-y-3">
          {/* Brightness & Contrast Quick Controls */}
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setShowSliders((s) => !s)}
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-300 hover:text-white transition"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-teal-400" />
              <span>Brillo y contraste</span>
            </button>

            {hasAdjustments && (
              <button
                type="button"
                onClick={() => {
                  setBrightness(0);
                  setContrast(0);
                }}
                className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-medium text-teal-300 hover:bg-white/15 active:scale-95 transition"
              >
                <RotateCcw className="h-3 w-3" />
                Restablecer
              </button>
            )}
          </div>

          {showSliders && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-2xl bg-slate-950/70 p-3 border border-white/5">
              <label className="flex items-center gap-3">
                <Sun className="h-4 w-4 shrink-0 text-amber-300" />
                <span className="w-16 shrink-0 text-xs text-slate-300">Brillo</span>
                <input
                  type="range"
                  min={-50}
                  max={50}
                  step={1}
                  value={brightness}
                  onChange={(e) => setBrightness(Number(e.target.value))}
                  className="scan-slider flex-1"
                />
                <span className="w-8 text-right text-xs font-mono text-slate-400">
                  {brightness > 0 ? `+${brightness}` : brightness}
                </span>
              </label>

              <label className="flex items-center gap-3">
                <Contrast className="h-4 w-4 shrink-0 text-teal-300" />
                <span className="w-16 shrink-0 text-xs text-slate-300">Contraste</span>
                <input
                  type="range"
                  min={-50}
                  max={50}
                  step={1}
                  value={contrast}
                  onChange={(e) => setContrast(Number(e.target.value))}
                  className="scan-slider flex-1"
                />
                <span className="w-8 text-right text-xs font-mono text-slate-400">
                  {contrast > 0 ? `+${contrast}` : contrast}
                </span>
              </label>
            </div>
          )}

          {/* 4 CamScanner-style Filter Cards */}
          <div className="grid grid-cols-4 gap-2">
            {FILTER_OPTIONS.map((opt) => {
              const selected = filter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFilter(opt.id)}
                  className={`flex flex-col items-center gap-1.5 rounded-2xl p-1.5 transition active:scale-95 ${
                    selected
                      ? 'bg-teal-500/20 ring-2 ring-teal-400'
                      : 'bg-white/5 hover:bg-white/10 ring-1 ring-white/5'
                  }`}
                >
                  <div className="h-14 w-full overflow-hidden rounded-xl bg-slate-800 flex items-center justify-center">
                    {filterThumbs?.[opt.id] ? (
                      <img
                        src={filterThumbs[opt.id]}
                        alt={opt.label}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="h-4 w-4 animate-pulse rounded-full bg-slate-700" />
                    )}
                  </div>
                  <span
                    className={`text-[11px] font-semibold leading-tight text-center ${
                      selected ? 'text-teal-300' : 'text-slate-300'
                    }`}
                  >
                    {opt.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </footer>
    </div>
  );
}
