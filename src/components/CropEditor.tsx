import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Maximize2,
  RotateCcw,
  RotateCw,
  Scan,
  AlertTriangle,
} from 'lucide-react';
import {
  DEFAULT_CORNERS,
  FULL_CORNERS,
  type Point,
  type QuadCorners,
} from '../types';
import {
  clamp,
  createRotatedCanvas,
  detectDocumentCorners,
  isConvexQuad,
  loadImageFromBlob,
  rotateCorners,
} from '../lib/imageProcessing';

interface CropEditorProps {
  originalBlob: Blob;
  initialCorners?: QuadCorners;
  initialRotation?: number;
  queueInfo?: { current: number; total: number };
  onCancel: () => void;
  onConfirm: (result: {
    corners: QuadCorners;
    rotation: number;
    rotatedCanvas: HTMLCanvasElement;
  }) => void;
}

interface ImageBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function CropEditor({
  originalBlob,
  initialCorners,
  initialRotation = 0,
  queueInfo,
  onCancel,
  onConfirm,
}: CropEditorProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const displayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const loupeCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [sourceImg, setSourceImg] = useState<HTMLImageElement | null>(null);
  const [rotation, setRotation] = useState<number>(initialRotation);
  const [corners, setCorners] = useState<QuadCorners>(
    initialCorners ?? DEFAULT_CORNERS
  );
  const [rotatedCanvas, setRotatedCanvas] = useState<HTMLCanvasElement | null>(null);
  const [stageSize, setStageSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const [activeCorner, setActiveCorner] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);

  const hasAutoDetectedRef = useRef(Boolean(initialCorners));

  // Load original image once
  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    loadImageFromBlob(originalBlob)
      .then((img) => {
        if (!cancelled) {
          setSourceImg(img);
          setIsLoading(false);
        }
      })
      .catch((err) => {
        console.error(err);
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [originalBlob]);

  // Produce rotated working canvas whenever sourceImg or rotation changes
  useEffect(() => {
    if (!sourceImg) return;
    const canvas = createRotatedCanvas(sourceImg, rotation, 2200);
    setRotatedCanvas(canvas);

    if (!hasAutoDetectedRef.current) {
      hasAutoDetectedRef.current = true;
      const detected = detectDocumentCorners(canvas);
      setCorners(detected);
    }
  }, [sourceImg, rotation]);

  // Measure stage dimensions for responsive fit
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      setStageSize({ width: el.clientWidth, height: el.clientHeight });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Compute fitted image rectangle inside the stage (leaving padding for corner handles)
  const imageBox: ImageBox | null = useMemo(() => {
    if (!rotatedCanvas || stageSize.width === 0 || stageSize.height === 0) {
      return null;
    }
    const padX = 24;
    const padY = 24;
    const availW = Math.max(80, stageSize.width - padX * 2);
    const availH = Math.max(80, stageSize.height - padY * 2);
    const imgRatio = rotatedCanvas.width / rotatedCanvas.height;
    const boxRatio = availW / availH;

    let width: number;
    let height: number;
    if (imgRatio > boxRatio) {
      width = availW;
      height = availW / imgRatio;
    } else {
      height = availH;
      width = availH * imgRatio;
    }

    return {
      left: (stageSize.width - width) / 2,
      top: (stageSize.height - height) / 2,
      width,
      height,
    };
  }, [rotatedCanvas, stageSize]);

  // Draw the rotated canvas onto the display canvas
  useEffect(() => {
    const canvas = displayCanvasRef.current;
    if (!canvas || !rotatedCanvas || !imageBox) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(imageBox.width * dpr));
    canvas.height = Math.max(1, Math.round(imageBox.height * dpr));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(rotatedCanvas, 0, 0, canvas.width, canvas.height);
  }, [rotatedCanvas, imageBox]);

  // Draw real-time magnifying loupe while dragging a corner
  useEffect(() => {
    if (activeCorner === null || !rotatedCanvas) return;
    const loupe = loupeCanvasRef.current;
    if (!loupe) return;

    const size = 128;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    loupe.width = size * dpr;
    loupe.height = size * dpr;
    const ctx = loupe.getContext('2d');
    if (!ctx) return;

    ctx.scale(dpr, dpr);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, size, size);

    const pt = corners[activeCorner];
    const srcX = pt.x * rotatedCanvas.width;
    const srcY = pt.y * rotatedCanvas.height;
    const zoomSpan = Math.min(rotatedCanvas.width, rotatedCanvas.height) * 0.16;

    ctx.drawImage(
      rotatedCanvas,
      srcX - zoomSpan / 2,
      srcY - zoomSpan / 2,
      zoomSpan,
      zoomSpan,
      0,
      0,
      size,
      size
    );

    // Precision crosshair
    const mid = size / 2;
    ctx.strokeStyle = 'rgba(20, 184, 166, 0.95)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(mid - 16, mid);
    ctx.lineTo(mid - 4, mid);
    ctx.moveTo(mid + 4, mid);
    ctx.lineTo(mid + 16, mid);
    ctx.moveTo(mid, mid - 16);
    ctx.lineTo(mid, mid - 4);
    ctx.moveTo(mid, mid + 4);
    ctx.lineTo(mid, mid + 16);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(mid, mid, 3, 0, Math.PI * 2);
    ctx.fillStyle = '#14b8a6';
    ctx.fill();
  }, [activeCorner, corners, rotatedCanvas]);

  const quadValid = useMemo(() => isConvexQuad(corners), [corners]);

  const updateCornerFromPointer = (index: number, clientX: number, clientY: number) => {
    const stageEl = stageRef.current;
    if (!stageEl || !imageBox) return;
    const rect = stageEl.getBoundingClientRect();
    const x = clamp((clientX - rect.left - imageBox.left) / imageBox.width, 0, 1);
    const y = clamp((clientY - rect.top - imageBox.top) / imageBox.height, 0, 1);

    setCorners((prev) => {
      const next = [...prev] as QuadCorners;
      next[index] = { x, y };
      return next;
    });
  };

  const handleCornerPointerDown = (
    index: number,
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setActiveCorner(index);
    updateCornerFromPointer(index, e.clientX, e.clientY);
  };

  const handleCornerPointerMove = (
    index: number,
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    if (activeCorner !== index) return;
    e.preventDefault();
    updateCornerFromPointer(index, e.clientX, e.clientY);
  };

  const handleCornerPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setActiveCorner(null);
  };

  const handleRotate = (dir: 'ccw' | 'cw') => {
    setRotation((r) => (r + (dir === 'cw' ? 90 : 270)) % 360);
    setCorners((c) => rotateCorners(c, dir));
  };

  const handleAutoDetect = () => {
    if (!rotatedCanvas) return;
    setCorners(detectDocumentCorners(rotatedCanvas));
  };

  const handleFullFrame = () => {
    setCorners([...FULL_CORNERS] as QuadCorners);
  };

  const handleConfirm = () => {
    if (!rotatedCanvas || !quadValid || isProcessing) return;
    setIsProcessing(true);
    // Yield a frame so spinner shows cleanly during heavy perspective warp
    requestAnimationFrame(() => {
      onConfirm({ corners, rotation, rotatedCanvas });
    });
  };

  // Screen pixel coordinates of corners inside stage
  const screenPts: Point[] = useMemo(() => {
    if (!imageBox) return [];
    return corners.map((c) => ({
      x: imageBox.left + c.x * imageBox.width,
      y: imageBox.top + c.y * imageBox.height,
    }));
  }, [corners, imageBox]);

  // Subtle internal perspective grid lines (1/3 and 2/3)
  const gridLines = useMemo(() => {
    if (screenPts.length !== 4) return [];
    const [tl, tr, br, bl] = screenPts;
    const lerp = (a: Point, b: Point, t: number): Point => ({
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
    });
    const lines: Array<[Point, Point]> = [];
    for (const t of [1 / 3, 2 / 3]) {
      lines.push([lerp(tl, tr, t), lerp(bl, br, t)]);
      lines.push([lerp(tl, bl, t), lerp(tr, br, t)]);
    }
    return lines;
  }, [screenPts]);

  // Put loupe on opposite horizontal side of active corner so finger never covers it
  const loupeOnRight =
    activeCorner !== null ? corners[activeCorner].x < 0.5 : false;

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-slate-950 text-white select-none">
      {/* Top header */}
      <header className="safe-top flex items-center justify-between px-4 pb-3 border-b border-white/10 bg-slate-950/90 backdrop-blur-md">
        <button
          type="button"
          onClick={onCancel}
          className="flex h-10 items-center gap-1.5 rounded-xl px-3 text-sm font-medium text-slate-300 hover:bg-white/10 active:scale-95 transition"
        >
          <ArrowLeft className="h-5 w-5" />
          <span>Cancelar</span>
        </button>

        <div className="flex flex-col items-center">
          <h2 className="text-sm font-bold tracking-tight">Recortar perspectiva</h2>
          {queueInfo && queueInfo.total > 1 ? (
            <span className="text-[11px] font-medium text-teal-400">
              Imagen {queueInfo.current} de {queueInfo.total}
            </span>
          ) : (
            <span className="text-[11px] text-slate-400">
              Arrastra las 4 esquinas al borde
            </span>
          )}
        </div>

        <button
          type="button"
          disabled={!quadValid || isLoading || isProcessing}
          onClick={handleConfirm}
          className="flex h-10 items-center gap-1.5 rounded-xl bg-teal-500 px-4 text-sm font-semibold text-white shadow-md shadow-teal-500/25 hover:bg-teal-400 disabled:opacity-40 active:scale-95 transition"
        >
          <span>{isProcessing ? 'Procesando...' : 'Siguiente'}</span>
          {!isProcessing && <ArrowRight className="h-4 w-4" />}
        </button>
      </header>

      {/* Interactive Crop Stage */}
      <div
        ref={stageRef}
        className="relative flex-1 overflow-hidden touch-none bg-slate-950"
      >
        {isLoading && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
            <div className="h-9 w-9 animate-spin rounded-full border-3 border-teal-400 border-t-transparent" />
            <p className="text-sm text-slate-400">Cargando imagen...</p>
          </div>
        )}

        {imageBox && (
          <>
            {/* Fitted image */}
            <canvas
              ref={displayCanvasRef}
              style={{
                left: imageBox.left,
                top: imageBox.top,
                width: imageBox.width,
                height: imageBox.height,
              }}
              className="absolute rounded-sm shadow-2xl pointer-events-none"
            />

            {/* SVG dark mask + perspective wireframe */}
            {screenPts.length === 4 && (
              <svg
                className="pointer-events-none absolute inset-0 h-full w-full"
                viewBox={`0 0 ${stageSize.width} ${stageSize.height}`}
              >
                {/* Even-odd dark overlay outside the selected quad */}
                <path
                  fill="rgba(2, 6, 23, 0.58)"
                  fillRule="evenodd"
                  d={`M ${imageBox.left} ${imageBox.top} H ${
                    imageBox.left + imageBox.width
                  } V ${imageBox.top + imageBox.height} H ${imageBox.left} Z M ${
                    screenPts[0].x
                  } ${screenPts[0].y} L ${screenPts[1].x} ${screenPts[1].y} L ${
                    screenPts[2].x
                  } ${screenPts[2].y} L ${screenPts[3].x} ${screenPts[3].y} Z`}
                />

                {/* Perspective alignment grid inside quad */}
                {gridLines.map(([a, b], idx) => (
                  <line
                    key={idx}
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke={quadValid ? 'rgba(45, 212, 191, 0.35)' : 'rgba(248, 113, 113, 0.35)'}
                    strokeWidth={1}
                    strokeDasharray="4 4"
                  />
                ))}

                {/* Outer quad border */}
                <polygon
                  points={screenPts.map((p) => `${p.x},${p.y}`).join(' ')}
                  fill="none"
                  stroke={quadValid ? '#2dd4bf' : '#f87171'}
                  strokeWidth={2.5}
                  strokeLinejoin="round"
                />
              </svg>
            )}

            {/* 4 Touch-friendly corner handles */}
            {screenPts.map((pt, idx) => {
              const isActive = activeCorner === idx;
              return (
                <div
                  key={idx}
                  onPointerDown={(e) => handleCornerPointerDown(idx, e)}
                  onPointerMove={(e) => handleCornerPointerMove(idx, e)}
                  onPointerUp={handleCornerPointerUp}
                  onPointerCancel={handleCornerPointerUp}
                  style={{
                    left: pt.x,
                    top: pt.y,
                    transform: 'translate(-50%, -50%)',
                  }}
                  className="absolute z-20 flex h-14 w-14 cursor-grab active:cursor-grabbing items-center justify-center touch-none"
                  role="slider"
                  aria-label={`Esquina ${idx + 1}`}
                >
                  <div
                    className={`flex items-center justify-center rounded-full border-[3px] shadow-lg transition-transform ${
                      isActive
                        ? 'h-9 w-9 scale-110 border-white bg-teal-400/90 ring-4 ring-teal-400/35'
                        : quadValid
                          ? 'h-7 w-7 border-white bg-teal-500/85'
                          : 'h-7 w-7 border-white bg-rose-500/90'
                    }`}
                  >
                    <div className="h-2 w-2 rounded-full bg-white" />
                  </div>
                </div>
              );
            })}

            {/* Magnifier Loupe (Lupa) */}
            {activeCorner !== null && (
              <div
                className={`pointer-events-none absolute top-4 z-30 overflow-hidden rounded-full border-3 border-teal-400 shadow-2xl shadow-black/70 ring-4 ring-black/40 ${
                  loupeOnRight ? 'right-4' : 'left-4'
                }`}
                style={{ width: 128, height: 128 }}
              >
                <canvas
                  ref={loupeCanvasRef}
                  className="h-full w-full"
                  style={{ width: 128, height: 128 }}
                />
                <span className="absolute bottom-1.5 inset-x-0 text-center text-[10px] font-bold uppercase tracking-wider text-teal-200 drop-shadow">
                  Lupa 2.5×
                </span>
              </div>
            )}

            {/* Convexity warning */}
            {!quadValid && (
              <div className="pointer-events-none absolute bottom-3 inset-x-0 flex justify-center z-30 px-4">
                <div className="flex items-center gap-2 rounded-full bg-rose-600/95 px-4 py-1.5 text-xs font-semibold text-white shadow-lg">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>Las esquinas no deben cruzarse entre sí</span>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Bottom Controls: Rotate Left/Right, Auto, Full */}
      <footer className="safe-bottom border-t border-white/10 bg-slate-900/95 px-4 pt-3">
        <div className="mx-auto grid max-w-md grid-cols-4 gap-2">
          <button
            type="button"
            onClick={() => handleRotate('ccw')}
            className="flex flex-col items-center justify-center gap-1 rounded-2xl py-2.5 text-slate-200 hover:bg-white/10 active:scale-95 transition"
          >
            <RotateCcw className="h-5 w-5" />
            <span className="text-[11px] font-medium">Rotar -90°</span>
          </button>

          <button
            type="button"
            onClick={() => handleRotate('cw')}
            className="flex flex-col items-center justify-center gap-1 rounded-2xl py-2.5 text-slate-200 hover:bg-white/10 active:scale-95 transition"
          >
            <RotateCw className="h-5 w-5" />
            <span className="text-[11px] font-medium">Rotar +90°</span>
          </button>

          <button
            type="button"
            onClick={handleAutoDetect}
            className="flex flex-col items-center justify-center gap-1 rounded-2xl py-2.5 text-teal-300 hover:bg-white/10 active:scale-95 transition"
          >
            <Scan className="h-5 w-5" />
            <span className="text-[11px] font-medium">Auto</span>
          </button>

          <button
            type="button"
            onClick={handleFullFrame}
            className="flex flex-col items-center justify-center gap-1 rounded-2xl py-2.5 text-slate-200 hover:bg-white/10 active:scale-95 transition"
          >
            <Maximize2 className="h-5 w-5" />
            <span className="text-[11px] font-medium">Todo</span>
          </button>
        </div>
      </footer>
    </div>
  );
}
