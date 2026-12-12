import type { jsPDF as JsPDFType } from 'jspdf';
import { PAPER_SIZES, type ExportOptions, type ScanDocument, type ScannedPage } from '../types';

function sanitizeFilename(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '-')
    .replace(/\s+/g, ' ');
  return cleaned || 'Documento';
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('No se pudo leer la imagen para exportar'));
    reader.readAsDataURL(blob);
  });
}

function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * Generates a multipage PDF Blob matching Carta, Oficio, or A4 dimensions.
 * Automatically picks portrait or landscape per page while fitting the scanned image cleanly.
 */
export async function generatePdfBlob(
  doc: ScanDocument,
  options: ExportOptions
): Promise<{ blob: Blob; filename: string }> {
  if (doc.pages.length === 0) {
    throw new Error('El documento no tiene páginas para exportar.');
  }

  const { jsPDF } = await import('jspdf');
  const spec = PAPER_SIZES[options.paperSize];
  const margin = options.withMargin ? 10 : 0; // mm

  let pdf: JsPDFType | null = null;

  for (let i = 0; i < doc.pages.length; i++) {
    const page = doc.pages[i];
    const isLandscape = page.width > page.height;
    const orientation = isLandscape ? 'landscape' : 'portrait';
    const pageW = isLandscape ? spec.heightMm : spec.widthMm;
    const pageH = isLandscape ? spec.widthMm : spec.heightMm;

    if (!pdf) {
      pdf = new jsPDF({
        orientation,
        unit: 'mm',
        format: [spec.widthMm, spec.heightMm],
        compress: true,
      });
    } else {
      pdf.addPage([spec.widthMm, spec.heightMm], orientation);
    }

    const dataUrl = await blobToDataUrl(page.processedBlob);
    const availW = pageW - margin * 2;
    const availH = pageH - margin * 2;
    const imgAspect = page.width / Math.max(1, page.height);
    const boxAspect = availW / availH;

    let drawW: number;
    let drawH: number;
    if (imgAspect > boxAspect) {
      drawW = availW;
      drawH = availW / imgAspect;
    } else {
      drawH = availH;
      drawW = availH * imgAspect;
    }

    const offsetX = (pageW - drawW) / 2;
    const offsetY = (pageH - drawH) / 2;

    pdf.addImage(dataUrl, 'JPEG', offsetX, offsetY, drawW, drawH, undefined, 'FAST');
  }

  if (!pdf) {
    throw new Error('No se pudo generar el PDF.');
  }

  const blob = pdf.output('blob');
  const filename = `${sanitizeFilename(doc.name)}.pdf`;
  return { blob, filename };
}

export async function downloadDocumentPdf(
  doc: ScanDocument,
  options: ExportOptions
): Promise<string> {
  const { blob, filename } = await generatePdfBlob(doc, options);
  triggerBrowserDownload(blob, filename);
  return filename;
}

export function downloadPageJpg(page: ScannedPage, docName: string, pageIndex: number): void {
  const base = sanitizeFilename(docName);
  const filename = `${base}_pag_${pageIndex + 1}.jpg`;
  triggerBrowserDownload(page.processedBlob, filename);
}

export async function downloadAllPagesJpg(doc: ScanDocument): Promise<number> {
  const base = sanitizeFilename(doc.name);
  for (let i = 0; i < doc.pages.length; i++) {
    const suffix = doc.pages.length > 1 ? `_pag_${i + 1}` : '';
    triggerBrowserDownload(doc.pages[i].processedBlob, `${base}${suffix}.jpg`);
    if (doc.pages.length > 1 && i < doc.pages.length - 1) {
      await new Promise((r) => setTimeout(r, 220));
    }
  }
  return doc.pages.length;
}

export function canShareFiles(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.share === 'function';
}

export async function shareDocumentPdf(
  doc: ScanDocument,
  options: ExportOptions
): Promise<'shared' | 'cancelled' | 'fallback-downloaded'> {
  const { blob, filename } = await generatePdfBlob(doc, options);
  const file = new File([blob], filename, { type: 'application/pdf' });

  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    (!navigator.canShare || navigator.canShare({ files: [file] }))
  ) {
    try {
      await navigator.share({
        title: doc.name,
        text: `Documento escaneado: ${doc.name} (${doc.pages.length} ${
          doc.pages.length === 1 ? 'página' : 'páginas'
        })`,
        files: [file],
      });
      return 'shared';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'cancelled';
      }
      // Fallback to download if Web Share rejects file type on this platform
      triggerBrowserDownload(blob, filename);
      return 'fallback-downloaded';
    }
  }

  triggerBrowserDownload(blob, filename);
  return 'fallback-downloaded';
}
