import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  ChevronLeft,
  ChevronRight,
  Crop,
  Download,
  Edit3,
  ImagePlus,
  RotateCw,
  Share2,
  Sliders,
  Trash2,
} from 'lucide-react';
import type { ScanDocument, ScannedPage } from '../types';
import { useBlobUrl } from '../hooks/useBlobUrl';
import { downloadPageJpg } from '../lib/exporter';

interface DocumentViewProps {
  document: ScanDocument;
  onBack: () => void;
  onRename: (newName: string) => void;
  onAddFromCamera: () => void;
  onAddFromGallery: (files: File[]) => void;
  onEditCrop: (pageIndex: number) => void;
  onEditFilter: (pageIndex: number) => void;
  onQuickRotate: (pageIndex: number) => void;
  onDeletePage: (pageIndex: number) => void;
  onReorderPages: (fromIndex: number, toIndex: number) => void;
  onOpenExport: () => void;
  onNotify: (msg: string) => void;
}

function PageThumbnail({
  page,
  index,
  selected,
  onSelect,
  onDragStart,
  onDragOver,
  onDrop,
}: {
  page: ScannedPage;
  index: number;
  selected: boolean;
  onSelect: () => void;
  onDragStart: () => void;
  onDragOver: (e: React.DragEvent) => void;
  onDrop: () => void;
}) {
  const thumbUrl = useBlobUrl(page.thumbnailBlob);

  return (
    <button
      type="button"
      draggable
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onClick={onSelect}
      className={`relative shrink-0 h-20 w-15 overflow-hidden rounded-xl border-2 bg-white shadow-sm transition active:scale-95 ${
        selected
          ? 'border-teal-600 ring-2 ring-teal-500/30 scale-[1.03]'
          : 'border-slate-200 opacity-80 hover:opacity-100'
      }`}
    >
      {thumbUrl && (
        <img
          src={thumbUrl}
          alt={`Página ${index + 1}`}
          className="h-full w-full object-cover"
          draggable={false}
        />
      )}
      <span
        className={`absolute bottom-1 right-1 flex h-5 min-w-5 items-center justify-center rounded-md px-1 text-[10px] font-bold ${
          selected ? 'bg-teal-600 text-white' : 'bg-slate-900/75 text-white'
        }`}
      >
        {index + 1}
      </span>
    </button>
  );
}

export function DocumentView({
  document: doc,
  onBack,
  onRename,
  onAddFromCamera,
  onAddFromGallery,
  onEditCrop,
  onEditFilter,
  onQuickRotate,
  onDeletePage,
  onReorderPages,
  onOpenExport,
  onNotify,
}: DocumentViewProps) {
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(doc.name);
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  useEffect(() => {
    setTitleDraft(doc.name);
  }, [doc.name]);

  useEffect(() => {
    if (selectedIndex >= doc.pages.length) {
      setSelectedIndex(Math.max(0, doc.pages.length - 1));
    }
  }, [doc.pages.length, selectedIndex]);

  const currentPage = doc.pages[selectedIndex];
  const currentUrl = useBlobUrl(currentPage?.processedBlob);

  const commitTitle = () => {
    setIsEditingTitle(false);
    const trimmed = titleDraft.trim();
    if (trimmed && trimmed !== doc.name) {
      onRename(trimmed);
    } else {
      setTitleDraft(doc.name);
    }
  };

  const handleGalleryChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).filter((f) =>
      f.type.startsWith('image/')
    );
    e.target.value = '';
    if (files.length > 0) {
      onAddFromGallery(files);
    }
  };

  const handleMove = (delta: -1 | 1) => {
    const target = selectedIndex + delta;
    if (target < 0 || target >= doc.pages.length) return;
    onReorderPages(selectedIndex, target);
    setSelectedIndex(target);
  };

  const handleDeleteCurrent = () => {
    if (!currentPage) return;
    const msg =
      doc.pages.length === 1
        ? '¿Eliminar esta última página? El documento completo se eliminará.'
        : `¿Eliminar la página ${selectedIndex + 1} de este documento?`;
    if (window.confirm(msg)) {
      onDeletePage(selectedIndex);
    }
  };

  const filterBadgeLabel: Record<string, string> = {
    original: 'Original',
    magic: 'Color Mágico',
    grayscale: 'Grises',
    bw: 'Blanco y Negro',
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

      {/* Clean Top Bar */}
      <header className="safe-top sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 px-3 sm:px-6 pb-3 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-slate-700 hover:bg-slate-100 active:scale-95 transition"
            aria-label="Volver al historial"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>

          <div className="min-w-0 flex-1">
            {isEditingTitle ? (
              <input
                type="text"
                autoFocus
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                onBlur={commitTitle}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitTitle();
                  if (e.key === 'Escape') {
                    setTitleDraft(doc.name);
                    setIsEditingTitle(false);
                  }
                }}
                className="h-9 w-full rounded-xl border border-teal-500 bg-white px-3 text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              />
            ) : (
              <button
                type="button"
                onClick={() => setIsEditingTitle(true)}
                className="group flex max-w-full items-center gap-1.5 rounded-xl px-1.5 py-1 text-left hover:bg-slate-100 transition"
                title="Toca para renombrar"
              >
                <span className="truncate text-base font-bold text-slate-900">
                  {doc.name}
                </span>
                <Edit3 className="h-3.5 w-3.5 shrink-0 text-slate-400 group-hover:text-teal-600" />
              </button>
            )}
            <p className="px-1.5 text-xs text-slate-500">
              {doc.pages.length} {doc.pages.length === 1 ? 'página' : 'páginas'}
              {currentPage && (
                <>
                  {' · '}
                  <span className="font-medium text-teal-700">
                    {filterBadgeLabel[currentPage.settings.filter] ?? 'Escaneo'}
                  </span>
                </>
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenExport}
            className="flex h-11 shrink-0 items-center gap-2 rounded-2xl bg-teal-600 px-4 text-sm font-bold text-white shadow-md shadow-teal-600/20 hover:bg-teal-700 active:scale-95 transition"
          >
            <Share2 className="h-4 w-4" />
            <span className="hidden sm:inline">Exportar / Compartir</span>
            <span className="sm:hidden">PDF</span>
          </button>
        </div>
      </header>

      {/* Main Content: Active Page Preview + Page Controls */}
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 px-4 py-4 pb-32">
        {currentPage && (
          <>
            {/* Page Stage */}
            <div className="relative flex min-h-[46vh] max-h-[60vh] flex-1 items-center justify-center overflow-hidden rounded-3xl bg-slate-900/5 border border-slate-200/80 p-3 sm:p-6">
              {currentUrl && (
                <img
                  src={currentUrl}
                  alt={`Página ${selectedIndex + 1}`}
                  className="max-h-[54vh] max-w-full rounded-lg object-contain shadow-xl shadow-slate-900/15 bg-white"
                />
              )}

              {/* Page Counter Pill */}
              <div className="absolute top-3 left-3 rounded-full bg-slate-900/75 px-3 py-1 text-xs font-semibold text-white backdrop-blur-sm">
                Página {selectedIndex + 1} / {doc.pages.length}
              </div>

              {/* Prev / Next Navigation Arrows */}
              {doc.pages.length > 1 && (
                <>
                  <button
                    type="button"
                    disabled={selectedIndex === 0}
                    onClick={() => setSelectedIndex((i) => Math.max(0, i - 1))}
                    className="absolute left-3 top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-slate-800 shadow-md disabled:opacity-30 hover:bg-white active:scale-95 transition"
                    aria-label="Página anterior"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    disabled={selectedIndex === doc.pages.length - 1}
                    onClick={() =>
                      setSelectedIndex((i) => Math.min(doc.pages.length - 1, i + 1))
                    }
                    className="absolute right-3 top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-slate-800 shadow-md disabled:opacity-30 hover:bg-white active:scale-95 transition"
                    aria-label="Página siguiente"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                </>
              )}
            </div>

            {/* Per-Page Quick Edit Toolbar */}
            <div className="grid grid-cols-5 gap-1.5 sm:gap-2 rounded-2xl bg-white p-2 shadow-sm border border-slate-200/80">
              <button
                type="button"
                onClick={() => onEditCrop(selectedIndex)}
                className="flex flex-col items-center justify-center gap-1 rounded-xl py-2 text-slate-700 hover:bg-slate-50 active:scale-95 transition"
              >
                <Crop className="h-5 w-5 text-teal-600" />
                <span className="text-[11px] font-semibold">Recorte</span>
              </button>

              <button
                type="button"
                onClick={() => onEditFilter(selectedIndex)}
                className="flex flex-col items-center justify-center gap-1 rounded-xl py-2 text-slate-700 hover:bg-slate-50 active:scale-95 transition"
              >
                <Sliders className="h-5 w-5 text-teal-600" />
                <span className="text-[11px] font-semibold">Filtros</span>
              </button>

              <button
                type="button"
                onClick={() => onQuickRotate(selectedIndex)}
                className="flex flex-col items-center justify-center gap-1 rounded-xl py-2 text-slate-700 hover:bg-slate-50 active:scale-95 transition"
              >
                <RotateCw className="h-5 w-5 text-slate-600" />
                <span className="text-[11px] font-semibold">Rotar 90°</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  downloadPageJpg(currentPage, doc.name, selectedIndex);
                  onNotify(`Página ${selectedIndex + 1} descargada como JPG`);
                }}
                className="flex flex-col items-center justify-center gap-1 rounded-xl py-2 text-slate-700 hover:bg-slate-50 active:scale-95 transition"
              >
                <Download className="h-5 w-5 text-slate-600" />
                <span className="text-[11px] font-semibold">JPG</span>
              </button>

              <button
                type="button"
                onClick={handleDeleteCurrent}
                className="flex flex-col items-center justify-center gap-1 rounded-xl py-2 text-rose-600 hover:bg-rose-50 active:scale-95 transition"
              >
                <Trash2 className="h-5 w-5" />
                <span className="text-[11px] font-semibold">Eliminar</span>
              </button>
            </div>

            {/* Multipage Strip & Reorder Controls */}
            <section className="rounded-2xl bg-white p-3 shadow-sm border border-slate-200/80">
              <div className="mb-2.5 flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Páginas ({doc.pages.length})
                </span>

                {doc.pages.length > 1 && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-slate-400 mr-1 hidden sm:inline">
                      Reordenar:
                    </span>
                    <button
                      type="button"
                      disabled={selectedIndex === 0}
                      onClick={() => handleMove(-1)}
                      className="flex h-7 items-center gap-1 rounded-lg bg-slate-100 px-2 text-xs font-semibold text-slate-700 hover:bg-slate-200 disabled:opacity-35 active:scale-95 transition"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      Mover izq.
                    </button>
                    <button
                      type="button"
                      disabled={selectedIndex === doc.pages.length - 1}
                      onClick={() => handleMove(1)}
                      className="flex h-7 items-center gap-1 rounded-lg bg-slate-100 px-2 text-xs font-semibold text-slate-700 hover:bg-slate-200 disabled:opacity-35 active:scale-95 transition"
                    >
                      Mover der.
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>

              <div className="no-scrollbar flex items-center gap-2.5 overflow-x-auto pb-1">
                {doc.pages.map((page, idx) => (
                  <PageThumbnail
                    key={page.id}
                    page={page}
                    index={idx}
                    selected={idx === selectedIndex}
                    onSelect={() => setSelectedIndex(idx)}
                    onDragStart={() => setDragIndex(idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragIndex !== null && dragIndex !== idx) {
                        onReorderPages(dragIndex, idx);
                        setSelectedIndex(idx);
                      }
                      setDragIndex(null);
                    }}
                  />
                ))}

                {/* Quick + Add Page tile */}
                <button
                  type="button"
                  onClick={onAddFromCamera}
                  className="flex h-20 w-15 shrink-0 flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-teal-400/80 bg-teal-50/50 text-teal-700 hover:bg-teal-50 active:scale-95 transition"
                  title="Agregar otra página con cámara"
                >
                  <Camera className="h-5 w-5" />
                  <span className="text-[10px] font-bold">Agregar</span>
                </button>
              </div>
            </section>
          </>
        )}
      </main>

      {/* Mobile-first sticky bottom dock */}
      <footer className="safe-bottom fixed inset-x-0 bottom-0 z-20 border-t border-slate-200/90 bg-white/95 px-4 pt-3 backdrop-blur-md">
        <div className="mx-auto flex max-w-lg items-center gap-2.5">
          <button
            type="button"
            onClick={onAddFromCamera}
            className="flex h-13 flex-1 items-center justify-center gap-2 rounded-2xl bg-teal-600 text-sm font-bold text-white shadow-lg shadow-teal-600/25 hover:bg-teal-700 active:scale-[0.98] transition"
          >
            <Camera className="h-5 w-5" />
            <span>Agregar foto</span>
          </button>

          <button
            type="button"
            onClick={() => galleryInputRef.current?.click()}
            className="flex h-13 items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 text-sm font-semibold text-slate-800 hover:bg-slate-100 active:scale-[0.98] transition"
          >
            <ImagePlus className="h-5 w-5 text-teal-600" />
            <span>Galería</span>
          </button>

          <button
            type="button"
            onClick={onOpenExport}
            className="flex h-13 items-center justify-center gap-2 rounded-2xl bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800 active:scale-[0.98] transition"
            aria-label="Exportar o compartir"
          >
            <Share2 className="h-5 w-5" />
          </button>
        </div>
      </footer>
    </div>
  );
}
