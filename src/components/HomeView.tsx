import { useMemo, useRef, useState } from 'react';
import {
  Camera,
  Download,
  FileText,
  ImagePlus,
  ScanLine,
  Search,
  Share2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { ScanDocument } from '../types';
import { useBlobUrl } from '../hooks/useBlobUrl';

interface HomeViewProps {
  documents: ScanDocument[];
  isLoading: boolean;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
  onOpenCamera: () => void;
  onImportFiles: (files: File[]) => void;
  onOpenDocument: (docId: string) => void;
  onExportDocument: (docId: string) => void;
  onDeleteDocument: (docId: string) => void;
}

function formatDate(ts: number): string {
  return new Intl.DateTimeFormat('es', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ts));
}

function DocumentCard({
  doc,
  onOpen,
  onExport,
  onDelete,
}: {
  doc: ScanDocument;
  onOpen: () => void;
  onExport: () => void;
  onDelete: () => void;
}) {
  const coverUrl = useBlobUrl(doc.pages[0]?.thumbnailBlob);

  return (
    <div
      onClick={onOpen}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen();
        }
      }}
      className="group flex items-center gap-3.5 rounded-2xl bg-white p-3 shadow-sm border border-slate-200/80 hover:border-teal-300 hover:shadow-md active:scale-[0.99] transition cursor-pointer"
    >
      {/* Cover thumbnail */}
      <div className="relative h-20 w-15 shrink-0 overflow-hidden rounded-xl bg-slate-100 border border-slate-200/70">
        {coverUrl ? (
          <img
            src={coverUrl}
            alt={doc.name}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-slate-400">
            <FileText className="h-6 w-6" />
          </div>
        )}
        <span className="absolute bottom-1 right-1 rounded-md bg-slate-900/80 px-1.5 py-0.5 text-[10px] font-bold text-white">
          {doc.pages.length} {doc.pages.length === 1 ? 'pág' : 'págs'}
        </span>
      </div>

      {/* Metadata */}
      <div className="min-w-0 flex-1">
        <h3 className="truncate text-sm sm:text-base font-bold text-slate-900 group-hover:text-teal-700 transition">
          {doc.name}
        </h3>
        <p className="mt-0.5 text-xs text-slate-500">{formatDate(doc.updatedAt)}</p>
        <div className="mt-2 flex items-center gap-1.5">
          <span className="inline-flex items-center rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-700">
            PDF / JPG
          </span>
        </div>
      </div>

      {/* Quick actions */}
      <div
        className="flex shrink-0 items-center gap-1"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onExport}
          className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 hover:bg-teal-50 hover:text-teal-700 active:scale-95 transition"
          aria-label="Exportar o compartir documento"
          title="Exportar / Compartir"
        >
          <Share2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            if (window.confirm(`¿Eliminar "${doc.name}" permanentemente?`)) {
              onDelete();
            }
          }}
          className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600 active:scale-95 transition"
          aria-label="Eliminar documento"
          title="Eliminar"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

export function HomeView({
  documents,
  isLoading,
  canInstallPwa,
  onInstallPwa,
  onOpenCamera,
  onImportFiles,
  onOpenDocument,
  onExportDocument,
  onDeleteDocument,
}: HomeViewProps) {
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState('');

  const filteredDocs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return documents;
    return documents.filter((d) => d.name.toLowerCase().includes(q));
  }, [documents, query]);

  const handleGalleryChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).filter((f) =>
      f.type.startsWith('image/')
    );
    e.target.value = '';
    if (files.length > 0) {
      onImportFiles(files);
    }
  };

  return (
    <div className="flex min-h-full flex-col bg-[#f6f8fb] text-slate-900">
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={handleGalleryChange}
      />

      {/* Clean Modern Header */}
      <header className="safe-top sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 px-4 sm:px-6 pb-3.5 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-600 to-teal-500 text-white shadow-md shadow-teal-600/25">
              <ScanLine className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold tracking-tight text-slate-900 leading-none">
                DocScan
              </h1>
              <p className="mt-1 text-xs font-medium text-slate-500">
                Escáner inteligente de documentos
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {canInstallPwa && (
              <button
                type="button"
                onClick={onInstallPwa}
                className="flex h-9 items-center gap-1.5 rounded-full bg-teal-50 border border-teal-200 px-3 text-xs font-bold text-teal-700 hover:bg-teal-100 active:scale-95 transition"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Instalar app</span>
              </button>
            )}
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
              {documents.length} {documents.length === 1 ? 'doc' : 'docs'}
            </span>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 sm:px-6 pt-5 pb-32">
        {documents.length > 0 && (
          <div className="mb-4 relative">
            <Search className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar documentos escaneados..."
              className="h-12 w-full rounded-2xl border border-slate-200/90 bg-white pl-11 pr-4 text-sm text-slate-900 placeholder:text-slate-400 shadow-xs focus:border-teal-500 focus:outline-none focus:ring-4 focus:ring-teal-500/10 transition"
            />
          </div>
        )}

        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3 text-slate-400">
            <div className="h-8 w-8 animate-spin rounded-full border-3 border-teal-500 border-t-transparent" />
            <span className="text-sm font-medium">Cargando tus documentos...</span>
          </div>
        ) : documents.length === 0 ? (
          <div className="mx-auto mt-6 max-w-md rounded-3xl bg-white p-7 sm:p-8 text-center shadow-sm border border-slate-200/80">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-3xl bg-teal-50 text-teal-600">
              <Sparkles className="h-8 w-8" />
            </div>
            <h2 className="text-xl font-extrabold text-slate-900">
              Escanea en segundos
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-500">
              Toma una foto con la cámara o sube imágenes desde tu galería. Endereza
              la perspectiva, mejora el texto y exporta a PDF multipágina sin subir
              nada a servidores externos.
            </p>

            <div className="mt-6 grid grid-cols-3 gap-2 text-left">
              <div className="rounded-2xl bg-slate-50 p-3">
                <span className="block text-xs font-bold text-teal-700">1. Recorte</span>
                <span className="mt-0.5 block text-[11px] text-slate-500">
                  4 esquinas con lupa táctil
                </span>
              </div>
              <div className="rounded-2xl bg-slate-50 p-3">
                <span className="block text-xs font-bold text-teal-700">2. Filtros</span>
                <span className="mt-0.5 block text-[11px] text-slate-500">
                  Color Mágico y B&N puro
                </span>
              </div>
              <div className="rounded-2xl bg-slate-50 p-3">
                <span className="block text-xs font-bold text-teal-700">3. PDF</span>
                <span className="mt-0.5 block text-[11px] text-slate-500">
                  Carta, Oficio o A4 listo
                </span>
              </div>
            </div>
          </div>
        ) : filteredDocs.length === 0 ? (
          <div className="py-16 text-center text-sm text-slate-500">
            No se encontraron documentos que coincidan con "{query}".
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Historial local
              </h2>
              <span className="text-xs text-slate-400">
                Guardado en tu dispositivo
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredDocs.map((doc) => (
                <DocumentCard
                  key={doc.id}
                  doc={doc}
                  onOpen={() => onOpenDocument(doc.id)}
                  onExport={() => onExportDocument(doc.id)}
                  onDelete={() => onDeleteDocument(doc.id)}
                />
              ))}
            </div>
          </div>
        )}
      </main>

      {/* Mobile-First One-Handed Sticky Action Dock */}
      <footer className="safe-bottom fixed inset-x-0 bottom-0 z-20 border-t border-slate-200/90 bg-white/95 px-4 pt-3 backdrop-blur-md">
        <div className="mx-auto flex max-w-lg items-center gap-3">
          <button
            type="button"
            onClick={onOpenCamera}
            className="flex h-14 flex-1 items-center justify-center gap-2.5 rounded-2xl bg-teal-600 px-5 text-base font-bold text-white shadow-lg shadow-teal-600/30 hover:bg-teal-700 active:scale-[0.98] transition"
          >
            <Camera className="h-5 w-5" />
            <span>Escanear con cámara</span>
          </button>

          <button
            type="button"
            onClick={() => galleryInputRef.current?.click()}
            className="flex h-14 items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-5 text-sm font-bold text-slate-800 hover:bg-slate-100 active:scale-[0.98] transition"
          >
            <ImagePlus className="h-5 w-5 text-teal-600" />
            <span>Galería</span>
          </button>
        </div>
      </footer>
    </div>
  );
}
