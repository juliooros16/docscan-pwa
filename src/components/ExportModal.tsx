import { useState } from 'react';
import {
  Check,
  FileDown,
  FileText,
  Image as ImageIcon,
  Share2,
  X,
} from 'lucide-react';
import {
  PAPER_SIZES,
  type PaperSizeId,
  type ScanDocument,
} from '../types';
import {
  downloadAllPagesJpg,
  downloadDocumentPdf,
  shareDocumentPdf,
} from '../lib/exporter';

interface ExportModalProps {
  document: ScanDocument;
  onRename: (newName: string) => void;
  onClose: () => void;
  onNotify: (message: string) => void;
}

export function ExportModal({
  document: doc,
  onRename,
  onClose,
  onNotify,
}: ExportModalProps) {
  const [nameInput, setNameInput] = useState(doc.name);
  const [paperSize, setPaperSize] = useState<PaperSizeId>('letter');
  const [withMargin, setWithMargin] = useState(true);
  const [busyAction, setBusyAction] = useState<'pdf' | 'share' | 'jpg' | null>(null);

  const commitNameIfChanged = (): ScanDocument => {
    const trimmed = nameInput.trim();
    if (trimmed && trimmed !== doc.name) {
      onRename(trimmed);
      return { ...doc, name: trimmed };
    }
    return doc;
  };

  const handleDownloadPdf = async () => {
    setBusyAction('pdf');
    try {
      const targetDoc = commitNameIfChanged();
      const filename = await downloadDocumentPdf(targetDoc, {
        paperSize,
        withMargin,
      });
      onNotify(`PDF guardado: ${filename}`);
      onClose();
    } catch (err) {
      console.error(err);
      onNotify('No se pudo generar el PDF.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSharePdf = async () => {
    setBusyAction('share');
    try {
      const targetDoc = commitNameIfChanged();
      const result = await shareDocumentPdf(targetDoc, { paperSize, withMargin });
      if (result === 'shared') {
        onNotify('PDF compartido correctamente');
        onClose();
      } else if (result === 'fallback-downloaded') {
        onNotify(
          'Tu navegador no permite compartir archivos directamente. Se descargó el PDF.'
        );
        onClose();
      }
    } catch (err) {
      console.error(err);
      onNotify('Error al compartir el documento.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadJpg = async () => {
    setBusyAction('jpg');
    try {
      const targetDoc = commitNameIfChanged();
      const count = await downloadAllPagesJpg(targetDoc);
      onNotify(
        count === 1
          ? 'Imagen JPG descargada'
          : `${count} imágenes JPG descargadas`
      );
      onClose();
    } catch (err) {
      console.error(err);
      onNotify('No se pudieron descargar las imágenes JPG.');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="safe-bottom w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-white p-5 sm:p-6 shadow-2xl border border-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag handle on mobile */}
        <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-slate-200 sm:hidden" />

        <div className="flex items-center justify-between mb-5">
          <div>
            <h3 className="text-lg font-bold text-slate-900">Exportar y compartir</h3>
            <p className="text-xs text-slate-500">
              {doc.pages.length} {doc.pages.length === 1 ? 'página' : 'páginas'} listas
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200 active:scale-95 transition"
            aria-label="Cerrar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5">
          {/* Document Name */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
              Nombre del documento
            </label>
            <input
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="Ej. Contrato firmado"
              className="h-12 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 text-sm font-medium text-slate-900 focus:border-teal-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-teal-500/15 transition"
            />
          </div>

          {/* Paper Size Selector: Carta, Oficio, A4 */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
              Tamaño de hoja (PDF)
            </label>
            <div className="grid grid-cols-3 gap-2.5">
              {(Object.keys(PAPER_SIZES) as PaperSizeId[]).map((sizeKey) => {
                const info = PAPER_SIZES[sizeKey];
                const selected = paperSize === sizeKey;
                return (
                  <button
                    key={sizeKey}
                    type="button"
                    onClick={() => setPaperSize(sizeKey)}
                    className={`relative flex flex-col items-center justify-center rounded-2xl border-2 p-3 text-center transition active:scale-95 ${
                      selected
                        ? 'border-teal-600 bg-teal-50/70 text-teal-900'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    {selected && (
                      <span className="absolute right-2 top-2 flex h-4 w-4 items-center justify-center rounded-full bg-teal-600 text-white">
                        <Check className="h-2.5 w-2.5" />
                      </span>
                    )}
                    <FileText
                      className={`h-5 w-5 mb-1 ${
                        selected ? 'text-teal-600' : 'text-slate-400'
                      }`}
                    />
                    <span className="text-sm font-bold">{info.label}</span>
                    <span className="text-[11px] text-slate-500">
                      {info.dimensionsLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Margin toggle */}
          <label className="flex items-center justify-between rounded-2xl bg-slate-50 px-4 py-3 border border-slate-100 cursor-pointer">
            <div>
              <span className="block text-sm font-semibold text-slate-800">
                Márgenes de impresión
              </span>
              <span className="text-xs text-slate-500">
                Deja un borde blanco limpio de 10 mm en el PDF
              </span>
            </div>
            <input
              type="checkbox"
              checked={withMargin}
              onChange={(e) => setWithMargin(e.target.checked)}
              className="h-5 w-5 rounded accent-teal-600 cursor-pointer"
            />
          </label>

          {/* Action Buttons */}
          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleDownloadPdf}
              className="flex h-13 w-full items-center justify-center gap-2.5 rounded-2xl bg-teal-600 text-base font-bold text-white shadow-lg shadow-teal-600/25 hover:bg-teal-700 disabled:opacity-60 active:scale-[0.98] transition"
            >
              <FileDown className="h-5 w-5" />
              <span>
                {busyAction === 'pdf'
                  ? 'Generando PDF...'
                  : `Descargar PDF (${PAPER_SIZES[paperSize].label})`}
              </span>
            </button>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={handleSharePdf}
                className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-slate-900 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 active:scale-[0.98] transition"
              >
                <Share2 className="h-4 w-4" />
                <span>
                  {busyAction === 'share' ? 'Preparando...' : 'Compartir PDF'}
                </span>
              </button>

              <button
                type="button"
                disabled={busyAction !== null}
                onClick={handleDownloadJpg}
                className="flex h-12 items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60 active:scale-[0.98] transition"
              >
                <ImageIcon className="h-4 w-4 text-teal-600" />
                <span>
                  {busyAction === 'jpg'
                    ? 'Descargando...'
                    : doc.pages.length > 1
                      ? 'Descargar JPGs'
                      : 'Descargar JPG'}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
