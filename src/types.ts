export interface Point {
  /** Normalized coordinate in [0, 1] relative to the rotated source image */
  x: number;
  /** Normalized coordinate in [0, 1] relative to the rotated source image */
  y: number;
}

/** Order: Top-Left, Top-Right, Bottom-Right, Bottom-Left */
export type QuadCorners = [Point, Point, Point, Point];

export type FilterType = 'original' | 'magic' | 'grayscale' | 'bw';

export type PaperSizeId = 'letter' | 'oficio' | 'a4';

export interface PageSettings {
  corners: QuadCorners;
  /** Rotation in degrees: 0, 90, 180, 270 */
  rotation: number;
  filter: FilterType;
  /** -50 to +50 */
  brightness: number;
  /** -50 to +50 */
  contrast: number;
}

export interface ScannedPage {
  id: string;
  originalBlob: Blob;
  processedBlob: Blob;
  thumbnailBlob: Blob;
  width: number;
  height: number;
  settings: PageSettings;
  createdAt: number;
}

export interface ScanDocument {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  pages: ScannedPage[];
}

export interface ExportOptions {
  paperSize: PaperSizeId;
  withMargin: boolean;
}

export const DEFAULT_CORNERS: QuadCorners = [
  { x: 0.06, y: 0.06 },
  { x: 0.94, y: 0.06 },
  { x: 0.94, y: 0.94 },
  { x: 0.06, y: 0.94 },
];

export const FULL_CORNERS: QuadCorners = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

export const PAPER_SIZES: Record<
  PaperSizeId,
  { label: string; dimensionsLabel: string; widthMm: number; heightMm: number }
> = {
  letter: {
    label: 'Carta',
    dimensionsLabel: '216 × 279 mm',
    widthMm: 215.9,
    heightMm: 279.4,
  },
  oficio: {
    label: 'Oficio',
    dimensionsLabel: '216 × 330 mm',
    widthMm: 215.9,
    heightMm: 330.2,
  },
  a4: {
    label: 'A4',
    dimensionsLabel: '210 × 297 mm',
    widthMm: 210,
    heightMm: 297,
  },
};

export function createDefaultDocumentName(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const day = pad(date.getDate());
  const month = pad(date.getMonth() + 1);
  const year = date.getFullYear();
  const hours = pad(date.getHours());
  const mins = pad(date.getMinutes());
  return `Escaneo ${day}-${month}-${year} ${hours}.${mins}`;
}

export function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
