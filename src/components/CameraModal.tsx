import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  ImagePlus,
  RefreshCw,
  X,
  Zap,
  ZapOff,
  AlertCircle,
} from 'lucide-react';

interface CameraModalProps {
  onCapture: (blob: Blob) => void;
  onImportFiles: (files: File[]) => void;
  onClose: () => void;
  pageCountHint?: number;
}

export function CameraModal({
  onCapture,
  onImportFiles,
  onClose,
  pageCountHint = 0,
}: CameraModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isCapturing, setIsCapturing] = useState(false);
  const [flashEffect, setFlashEffect] = useState(false);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, []);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      stopStream();
      setCameraReady(false);
      setErrorMsg(null);
      setTorchOn(false);
      setTorchSupported(false);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setErrorMsg(
          'Tu navegador no permite acceso directo a la cámara en este contexto. Puedes usar la cámara nativa del sistema o subir desde galería.'
        );
        return;
      }

      try {
        const constraints: MediaStreamConstraints = {
          audio: false,
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 2560 },
            height: { ideal: 1920 },
          },
        };

        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        streamRef.current = stream;

        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play();
        }

        const track = stream.getVideoTracks()[0];
        if (track && typeof track.getCapabilities === 'function') {
          const caps = track.getCapabilities() as MediaTrackCapabilities & {
            torch?: boolean;
          };
          if (caps.torch) {
            setTorchSupported(true);
          }
        }

        setCameraReady(true);
      } catch (err) {
        console.error('Camera error:', err);
        setErrorMsg(
          'No se pudo abrir la cámara. Verifica los permisos del navegador o usa la cámara nativa / galería.'
        );
      }
    },
    [stopStream]
  );

  useEffect(() => {
    startCamera(facingMode);
    return () => stopStream();
  }, [facingMode, startCamera, stopStream]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !torchSupported) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  const handleSnap = async () => {
    const video = videoRef.current;
    if (!video || !cameraReady || isCapturing) return;

    setIsCapturing(true);
    setFlashEffect(true);
    setTimeout(() => setFlashEffect(false), 180);

    try {
      const width = video.videoWidth;
      const height = video.videoHeight;
      if (!width || !height) throw new Error('Sin señal de video');

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Error de canvas');
      ctx.drawImage(video, 0, 0, width, height);

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Error capturando foto'))),
          'image/jpeg',
          0.95
        );
      });

      stopStream();
      onCapture(blob);
    } catch (err) {
      console.error(err);
      setIsCapturing(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).filter((f) =>
      f.type.startsWith('image/')
    );
    e.target.value = '';
    if (files.length > 0) {
      stopStream();
      onImportFiles(files);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-950 text-white select-none">
      {/* Hidden native camera & gallery fallbacks */}
      <input
        ref={nativeCameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={handleFileChange}
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={handleFileChange}
      />

      {/* Top bar */}
      <header className="safe-top flex items-center justify-between px-4 pb-3 bg-gradient-to-b from-black/80 to-transparent z-20">
        <button
          type="button"
          onClick={() => {
            stopStream();
            onClose();
          }}
          className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 backdrop-blur-md active:scale-95 transition"
          aria-label="Cerrar cámara"
        >
          <X className="h-6 w-6" />
        </button>

        <div className="flex flex-col items-center">
          <span className="text-sm font-semibold tracking-wide">Escanear documento</span>
          {pageCountHint > 0 && (
            <span className="text-xs text-teal-300">
              Agregando página {pageCountHint + 1}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {torchSupported && (
            <button
              type="button"
              onClick={toggleTorch}
              className={`flex h-11 w-11 items-center justify-center rounded-full backdrop-blur-md active:scale-95 transition ${
                torchOn ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-white'
              }`}
              aria-label="Alternar flash"
            >
              {torchOn ? <Zap className="h-5 w-5" /> : <ZapOff className="h-5 w-5" />}
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))
            }
            className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 backdrop-blur-md active:scale-95 transition"
            aria-label="Cambiar cámara"
          >
            <RefreshCw className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* Live viewfinder */}
      <div className="relative flex-1 overflow-hidden flex items-center justify-center bg-black">
        {!errorMsg ? (
          <>
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className="h-full w-full object-cover"
            />

            {/* Subtle document alignment frame */}
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6 sm:p-10">
              <div className="relative h-full w-full max-w-md max-h-[75vh]">
                <div className="absolute left-0 top-0 h-9 w-9 border-l-4 border-t-4 border-teal-400/90 rounded-tl-xl" />
                <div className="absolute right-0 top-0 h-9 w-9 border-r-4 border-t-4 border-teal-400/90 rounded-tr-xl" />
                <div className="absolute bottom-0 left-0 h-9 w-9 border-b-4 border-l-4 border-teal-400/90 rounded-bl-xl" />
                <div className="absolute bottom-0 right-0 h-9 w-9 border-b-4 border-r-4 border-teal-400/90 rounded-br-xl" />
                <div className="absolute inset-x-0 bottom-3 flex justify-center">
                  <span className="rounded-full bg-black/55 px-3 py-1 text-xs text-white/90 backdrop-blur-sm">
                    Encuadra el documento con buena luz
                  </span>
                </div>
              </div>
            </div>

            {!cameraReady && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-950/85">
                <div className="h-9 w-9 animate-spin rounded-full border-3 border-teal-400 border-t-transparent" />
                <p className="text-sm text-slate-300">Iniciando cámara trasera...</p>
              </div>
            )}

            {flashEffect && (
              <div className="pointer-events-none absolute inset-0 bg-white/80 transition-opacity duration-150" />
            )}
          </>
        ) : (
          <div className="mx-auto flex max-w-sm flex-col items-center gap-4 px-6 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-400">
              <AlertCircle className="h-8 w-8" />
            </div>
            <p className="text-sm leading-relaxed text-slate-300">{errorMsg}</p>
            <div className="flex w-full flex-col gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => nativeCameraInputRef.current?.click()}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-teal-500 font-semibold text-white shadow-lg shadow-teal-500/25 active:scale-[0.98] transition"
              >
                <Camera className="h-5 w-5" />
                Usar cámara del dispositivo
              </button>
              <button
                type="button"
                onClick={() => galleryInputRef.current?.click()}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-white/10 font-semibold text-white active:scale-[0.98] transition"
              >
                <ImagePlus className="h-5 w-5" />
                Elegir de galería
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom shutter dock */}
      <footer className="safe-bottom bg-slate-950/95 px-6 pt-5 border-t border-white/10">
        <div className="mx-auto flex max-w-md items-center justify-between">
          {/* Gallery button */}
          <button
            type="button"
            onClick={() => galleryInputRef.current?.click()}
            className="flex flex-col items-center gap-1.5 text-slate-300 active:scale-95 transition"
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10">
              <ImagePlus className="h-5 w-5" />
            </span>
            <span className="text-[11px] font-medium">Galería</span>
          </button>

          {/* Main Shutter */}
          <button
            type="button"
            disabled={!cameraReady || isCapturing}
            onClick={handleSnap}
            className="relative flex h-20 w-20 items-center justify-center rounded-full border-4 border-white p-1.5 active:scale-95 disabled:opacity-40 transition"
            aria-label="Tomar foto"
          >
            <span className="h-full w-full rounded-full bg-white shadow-inner transition-colors active:bg-teal-300" />
          </button>

          {/* Native high-res camera button */}
          <button
            type="button"
            onClick={() => nativeCameraInputRef.current?.click()}
            className="flex flex-col items-center gap-1.5 text-slate-300 active:scale-95 transition"
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10">
              <Camera className="h-5 w-5" />
            </span>
            <span className="text-[11px] font-medium">Cámara OS</span>
          </button>
        </div>
      </footer>
    </div>
  );
}
