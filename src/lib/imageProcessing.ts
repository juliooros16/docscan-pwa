import {
  DEFAULT_CORNERS,
  type FilterType,
  type PageSettings,
  type Point,
  type QuadCorners,
} from '../types';

export function clamp(val: number, min: number, max: number): number {
  return val < min ? min : val > max ? max : val;
}

export async function loadImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = 'async';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('No se pudo decodificar la imagen'));
      img.src = url;
    });
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType = 'image/jpeg',
  quality = 0.9
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Error generando imagen desde canvas'));
      },
      mimeType,
      quality
    );
  });
}

/**
 * Draws an image rotated by 0, 90, 180, or 270 degrees, optionally capped to maxDimension.
 */
export function createRotatedCanvas(
  source: HTMLImageElement | HTMLCanvasElement,
  rotationDeg: number,
  maxDimension?: number
): HTMLCanvasElement {
  const srcW = source instanceof HTMLImageElement ? source.naturalWidth : source.width;
  const srcH = source instanceof HTMLImageElement ? source.naturalHeight : source.height;
  const normRot = ((rotationDeg % 360) + 360) % 360;
  const swap = normRot === 90 || normRot === 270;

  let outW = swap ? srcH : srcW;
  let outH = swap ? srcW : srcH;

  if (maxDimension && Math.max(outW, outH) > maxDimension) {
    const scale = maxDimension / Math.max(outW, outH);
    outW = Math.max(1, Math.round(outW * scale));
    outH = Math.max(1, Math.round(outH * scale));
  }

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Contexto 2D no disponible');

  ctx.save();
  ctx.translate(outW / 2, outH / 2);
  ctx.rotate((normRot * Math.PI) / 180);
  const drawW = swap ? outH : outW;
  const drawH = swap ? outW : outH;
  ctx.drawImage(source, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  return canvas;
}

/**
 * Rotates normalized quad corners when rotating the image by +90 (CW) or -90 (CCW).
 */
export function rotateCorners(corners: QuadCorners, direction: 'cw' | 'ccw'): QuadCorners {
  const [tl, tr, br, bl] = corners;
  if (direction === 'cw') {
    const rot = (p: Point): Point => ({ x: clamp(1 - p.y, 0, 1), y: clamp(p.x, 0, 1) });
    return [rot(bl), rot(tl), rot(tr), rot(br)];
  } else {
    const rot = (p: Point): Point => ({ x: clamp(p.y, 0, 1), y: clamp(1 - p.x, 0, 1) });
    return [rot(tr), rot(br), rot(bl), rot(tl)];
  }
}

/**
 * Checks whether 4 corners form a strictly convex clockwise quadrilateral.
 */
export function isConvexQuad(corners: QuadCorners): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = corners[i];
    const b = corners[(i + 1) % 4];
    const c = corners[(i + 2) % 4];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 1e-6) return false;
    const currentSign = cross > 0 ? 1 : -1;
    if (sign === 0) sign = currentSign;
    else if (sign !== currentSign) return false;
  }
  return true;
}

/**
 * Lightweight automatic document corner heuristic based on edge energy & luminance contrast.
 * Safely falls back to clean inset margins if no distinct page boundary is found.
 */
export function detectDocumentCorners(canvas: HTMLCanvasElement): QuadCorners {
  const maxSide = 220;
  const scale = Math.min(1, maxSide / Math.max(canvas.width, canvas.height));
  const w = Math.max(32, Math.round(canvas.width * scale));
  const h = Math.max(32, Math.round(canvas.height * scale));

  const tmp = document.createElement('canvas');
  tmp.width = w;
  tmp.height = h;
  const ctx = tmp.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [...DEFAULT_CORNERS] as QuadCorners;

  ctx.drawImage(canvas, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);

  // Convert to grayscale and estimate border luminance
  const gray = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const o = i * 4;
    gray[i] = 0.299 * data[o] + 0.587 * data[o + 1] + 0.114 * data[o + 2];
  }

  // Sobel edge magnitude
  const mag = new Float32Array(w * h);
  let sumMag = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const gx =
        -gray[idx - w - 1] +
        gray[idx - w + 1] -
        2 * gray[idx - 1] +
        2 * gray[idx + 1] -
        gray[idx + w - 1] +
        gray[idx + w + 1];
      const gy =
        -gray[idx - w - 1] -
        2 * gray[idx - w] -
        gray[idx - w + 1] +
        gray[idx + w - 1] +
        2 * gray[idx + w] +
        gray[idx + w + 1];
      const m = Math.hypot(gx, gy);
      mag[idx] = m;
      sumMag += m;
    }
  }

  const threshold = Math.max(45, (sumMag / (w * h)) * 2.1);

  // Collect strong edge points avoiding extreme 2px frame noise
  let tlBest = { x: w * 0.08, y: h * 0.08, score: Infinity };
  let trBest = { x: w * 0.92, y: h * 0.08, score: -Infinity };
  let brBest = { x: w * 0.92, y: h * 0.92, score: -Infinity };
  let blBest = { x: w * 0.08, y: h * 0.92, score: Infinity };
  let count = 0;

  for (let y = 3; y < h - 3; y++) {
    for (let x = 3; x < w - 3; x++) {
      if (mag[y * w + x] >= threshold) {
        count++;
        const s = x + y;
        const d = x - y;
        if (s < tlBest.score) tlBest = { x, y, score: s };
        if (d > trBest.score) trBest = { x, y, score: d };
        if (s > brBest.score) brBest = { x, y, score: s };
        if (d < blBest.score) blBest = { x, y, score: d };
      }
    }
  }

  if (count < 40) return [...DEFAULT_CORNERS] as QuadCorners;

  const candidate: QuadCorners = [
    { x: clamp(tlBest.x / w, 0.01, 0.45), y: clamp(tlBest.y / h, 0.01, 0.45) },
    { x: clamp(trBest.x / w, 0.55, 0.99), y: clamp(trBest.y / h, 0.01, 0.45) },
    { x: clamp(brBest.x / w, 0.55, 0.99), y: clamp(brBest.y / h, 0.55, 0.99) },
    { x: clamp(blBest.x / w, 0.01, 0.45), y: clamp(blBest.y / h, 0.55, 0.99) },
  ];

  // Ensure detected quad covers a reasonable area (at least 22% of frame) and is convex
  const area =
    0.5 *
    Math.abs(
      candidate[0].x * candidate[1].y -
        candidate[1].x * candidate[0].y +
        candidate[1].x * candidate[2].y -
        candidate[2].x * candidate[1].y +
        candidate[2].x * candidate[3].y -
        candidate[3].x * candidate[2].y +
        candidate[3].x * candidate[0].y -
        candidate[0].x * candidate[3].y
    );

  if (area < 0.22 || !isConvexQuad(candidate)) {
    return [...DEFAULT_CORNERS] as QuadCorners;
  }

  return candidate;
}

/**
 * Solves an 8x8 linear system A * x = b using Gaussian elimination with partial pivoting.
 */
function solveLinearSystem8(A: number[][], b: number[]): number[] | null {
  const n = 8;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(M[col][col]);
    for (let row = col + 1; row < n; row++) {
      const val = Math.abs(M[row][col]);
      if (val > maxVal) {
        maxVal = val;
        pivotRow = row;
      }
    }
    if (maxVal < 1e-12) return null;

    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }

    const pivot = M[col][col];
    for (let j = col; j <= n; j++) {
      M[col][j] /= pivot;
    }

    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = M[row][col];
      if (Math.abs(factor) < 1e-12) continue;
      for (let j = col; j <= n; j++) {
        M[row][j] -= factor * M[col][j];
      }
    }
  }

  return M.map((row) => row[n]);
}

/**
 * Computes projective homography mapping destination quad -> source quad.
 */
function computeHomography(
  dstPts: [Point, Point, Point, Point],
  srcPts: [Point, Point, Point, Point]
): number[] | null {
  const A: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i++) {
    const u = dstPts[i].x;
    const v = dstPts[i].y;
    const x = srcPts[i].x;
    const y = srcPts[i].y;

    A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]);
    b.push(x);

    A.push([0, 0, 0, u, v, 1, -u * y, -v * y]);
    b.push(y);
  }

  return solveLinearSystem8(A, b);
}

/**
 * Applies perspective correction (homography + bilinear interpolation) to straighten the document.
 */
export function applyPerspectiveTransform(
  sourceCanvas: HTMLCanvasElement,
  corners: QuadCorners,
  maxOutputDim = 2000
): HTMLCanvasElement {
  const srcW = sourceCanvas.width;
  const srcH = sourceCanvas.height;

  const srcPts: [Point, Point, Point, Point] = [
    { x: corners[0].x * (srcW - 1), y: corners[0].y * (srcH - 1) },
    { x: corners[1].x * (srcW - 1), y: corners[1].y * (srcH - 1) },
    { x: corners[2].x * (srcW - 1), y: corners[2].y * (srcH - 1) },
    { x: corners[3].x * (srcW - 1), y: corners[3].y * (srcH - 1) },
  ];

  // Fast path: if corners are essentially full frame, avoid pixel-by-pixel warp
  const isFullFrame =
    corners[0].x <= 0.002 &&
    corners[0].y <= 0.002 &&
    corners[1].x >= 0.998 &&
    corners[1].y <= 0.002 &&
    corners[2].x >= 0.998 &&
    corners[2].y >= 0.998 &&
    corners[3].x <= 0.002 &&
    corners[3].y >= 0.998;

  if (isFullFrame) {
    const scale = Math.min(1, maxOutputDim / Math.max(srcW, srcH));
    const out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(srcW * scale));
    out.height = Math.max(1, Math.round(srcH * scale));
    const outCtx = out.getContext('2d', { willReadFrequently: true });
    if (!outCtx) throw new Error('Contexto 2D no disponible');
    outCtx.drawImage(sourceCanvas, 0, 0, out.width, out.height);
    return out;
  }

  const widthTop = Math.hypot(srcPts[1].x - srcPts[0].x, srcPts[1].y - srcPts[0].y);
  const widthBottom = Math.hypot(srcPts[2].x - srcPts[3].x, srcPts[2].y - srcPts[3].y);
  const heightLeft = Math.hypot(srcPts[3].x - srcPts[0].x, srcPts[3].y - srcPts[0].y);
  const heightRight = Math.hypot(srcPts[2].x - srcPts[1].x, srcPts[2].y - srcPts[1].y);

  let dstW = Math.max(64, Math.round(Math.max(widthTop, widthBottom)));
  let dstH = Math.max(64, Math.round(Math.max(heightLeft, heightRight)));

  if (Math.max(dstW, dstH) > maxOutputDim) {
    const scale = maxOutputDim / Math.max(dstW, dstH);
    dstW = Math.max(64, Math.round(dstW * scale));
    dstH = Math.max(64, Math.round(dstH * scale));
  }

  const dstPts: [Point, Point, Point, Point] = [
    { x: 0, y: 0 },
    { x: dstW - 1, y: 0 },
    { x: dstW - 1, y: dstH - 1 },
    { x: 0, y: dstH - 1 },
  ];

  const H = computeHomography(dstPts, srcPts);
  const outCanvas = document.createElement('canvas');
  outCanvas.width = dstW;
  outCanvas.height = dstH;
  const outCtx = outCanvas.getContext('2d', { willReadFrequently: true });
  const srcCtx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  if (!outCtx || !srcCtx) throw new Error('Contexto 2D no disponible');

  if (!H) {
    outCtx.drawImage(sourceCanvas, 0, 0, dstW, dstH);
    return outCanvas;
  }

  const [h0, h1, h2, h3, h4, h5, h6, h7] = H;
  const srcData = srcCtx.getImageData(0, 0, srcW, srcH).data;
  const dstImg = outCtx.createImageData(dstW, dstH);
  const dstData = dstImg.data;
  const maxSrcX = srcW - 1;
  const maxSrcY = srcH - 1;

  for (let v = 0; v < dstH; v++) {
    const rowBaseX = h1 * v + h2;
    const rowBaseY = h4 * v + h5;
    const rowBaseW = h7 * v + 1;
    let dstIdx = v * dstW * 4;

    for (let u = 0; u < dstW; u++) {
      const w = h6 * u + rowBaseW;
      const sx = (h0 * u + rowBaseX) / w;
      const sy = (h3 * u + rowBaseY) / w;

      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const fx = sx - x0;
      const fy = sy - y0;

      const cx0 = x0 < 0 ? 0 : x0 > maxSrcX ? maxSrcX : x0;
      const cy0 = y0 < 0 ? 0 : y0 > maxSrcY ? maxSrcY : y0;
      const cx1 = cx0 + 1 > maxSrcX ? maxSrcX : cx0 + 1;
      const cy1 = cy0 + 1 > maxSrcY ? maxSrcY : cy0 + 1;

      const i00 = (cy0 * srcW + cx0) * 4;
      const i10 = (cy0 * srcW + cx1) * 4;
      const i01 = (cy1 * srcW + cx0) * 4;
      const i11 = (cy1 * srcW + cx1) * 4;

      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      dstData[dstIdx] =
        srcData[i00] * w00 + srcData[i10] * w10 + srcData[i01] * w01 + srcData[i11] * w11;
      dstData[dstIdx + 1] =
        srcData[i00 + 1] * w00 +
        srcData[i10 + 1] * w10 +
        srcData[i01 + 1] * w01 +
        srcData[i11 + 1] * w11;
      dstData[dstIdx + 2] =
        srcData[i00 + 2] * w00 +
        srcData[i10 + 2] * w10 +
        srcData[i01 + 2] * w01 +
        srcData[i11 + 2] * w11;
      dstData[dstIdx + 3] = 255;

      dstIdx += 4;
    }
  }

  outCtx.putImageData(dstImg, 0, 0);
  return outCanvas;
}

/**
 * Estimates smooth paper background illumination via downsampled dilation + box blur.
 * Removes uneven shadows and warm lighting without creating dark halos around text.
 */
function estimateBackgroundField(
  sourceCanvas: HTMLCanvasElement
): { bgData: Uint8ClampedArray; bgW: number; bgH: number } {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  const bgW = clamp(Math.round(w / 24), 24, 96);
  const bgH = clamp(Math.round(h / 24), 24, 96);

  const small = document.createElement('canvas');
  small.width = bgW;
  small.height = bgH;
  const sCtx = small.getContext('2d', { willReadFrequently: true });
  if (!sCtx) throw new Error('Contexto 2D no disponible');
  sCtx.drawImage(sourceCanvas, 0, 0, bgW, bgH);

  let buf = new Uint8ClampedArray(sCtx.getImageData(0, 0, bgW, bgH).data);
  let next = new Uint8ClampedArray(buf.length);

  // 2 passes of 3x3 max filter (morphological dilation) to ignore dark ink
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < bgH; y++) {
      for (let x = 0; x < bgW; x++) {
        let maxR = 0;
        let maxG = 0;
        let maxB = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = clamp(y + dy, 0, bgH - 1);
          for (let dx = -1; dx <= 1; dx++) {
            const nx = clamp(x + dx, 0, bgW - 1);
            const idx = (ny * bgW + nx) * 4;
            if (buf[idx] > maxR) maxR = buf[idx];
            if (buf[idx + 1] > maxG) maxG = buf[idx + 1];
            if (buf[idx + 2] > maxB) maxB = buf[idx + 2];
          }
        }
        const out = (y * bgW + x) * 4;
        next[out] = maxR;
        next[out + 1] = maxG;
        next[out + 2] = maxB;
        next[out + 3] = 255;
      }
    }
    const tmp = buf;
    buf = next;
    next = tmp;
  }

  // 2 passes of 3x3 box blur for ultra-smooth illumination surface
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < bgH; y++) {
      for (let x = 0; x < bgW; x++) {
        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = clamp(y + dy, 0, bgH - 1);
          for (let dx = -1; dx <= 1; dx++) {
            const nx = clamp(x + dx, 0, bgW - 1);
            const idx = (ny * bgW + nx) * 4;
            sumR += buf[idx];
            sumG += buf[idx + 1];
            sumB += buf[idx + 2];
          }
        }
        const out = (y * bgW + x) * 4;
        next[out] = sumR / 9;
        next[out + 1] = sumG / 9;
        next[out + 2] = sumB / 9;
        next[out + 3] = 255;
      }
    }
    const tmp = buf;
    buf = next;
    next = tmp;
  }

  return { bgData: buf, bgW, bgH };
}

function sampleBilinearRGB(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  x: number,
  y: number
): [number, number, number] {
  const x0 = clamp(Math.floor(x), 0, w - 1);
  const y0 = clamp(Math.floor(y), 0, h - 1);
  const x1 = Math.min(x0 + 1, w - 1);
  const y1 = Math.min(y0 + 1, h - 1);
  const fx = x - x0;
  const fy = y - y0;

  const i00 = (y0 * w + x0) * 4;
  const i10 = (y0 * w + x1) * 4;
  const i01 = (y1 * w + x0) * 4;
  const i11 = (y1 * w + x1) * 4;

  const w00 = (1 - fx) * (1 - fy);
  const w10 = fx * (1 - fy);
  const w01 = (1 - fx) * fy;
  const w11 = fx * fy;

  return [
    data[i00] * w00 + data[i10] * w10 + data[i01] * w01 + data[i11] * w11,
    data[i00 + 1] * w00 + data[i10 + 1] * w10 + data[i01 + 1] * w01 + data[i11 + 1] * w11,
    data[i00 + 2] * w00 + data[i10 + 2] * w10 + data[i01 + 2] * w01 + data[i11 + 2] * w11,
  ];
}

function applyUnsharpMask(data: Uint8ClampedArray, w: number, h: number, amount = 0.35): void {
  const orig = new Uint8ClampedArray(data);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = (y * w + x) * 4;
      const up = idx - w * 4;
      const dn = idx + w * 4;
      const lt = idx - 4;
      const rt = idx + 4;
      for (let c = 0; c < 3; c++) {
        const blur =
          (orig[idx + c] * 4 + orig[up + c] + orig[dn + c] + orig[lt + c] + orig[rt + c]) * 0.125;
        const sharpened = orig[idx + c] + (orig[idx + c] - blur) * amount;
        data[idx + c] = clamp(sharpened, 0, 255);
      }
    }
  }
}

/**
 * Applies CamScanner-style scan filters + brightness/contrast adjustments to a warped canvas.
 */
export function applyScanFilter(
  sourceCanvas: HTMLCanvasElement,
  filter: FilterType,
  brightness = 0,
  contrast = 0
): HTMLCanvasElement {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const ctx = outCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Contexto 2D no disponible');
  ctx.drawImage(sourceCanvas, 0, 0);

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  // Brightness offset (-100..+100) and contrast multiplier
  const bOffset = brightness * 1.6;
  const cFactor = Math.pow((contrast + 100) / 100, 1.55);

  if (filter === 'original') {
    if (brightness !== 0 || contrast !== 0) {
      for (let i = 0; i < data.length; i += 4) {
        data[i] = clamp((data[i] - 128) * cFactor + 128 + bOffset, 0, 255);
        data[i + 1] = clamp((data[i + 1] - 128) * cFactor + 128 + bOffset, 0, 255);
        data[i + 2] = clamp((data[i + 2] - 128) * cFactor + 128 + bOffset, 0, 255);
      }
    }
    ctx.putImageData(imgData, 0, 0);
    return outCanvas;
  }

  if (filter === 'magic') {
    const { bgData, bgW, bgH } = estimateBackgroundField(sourceCanvas);
    const scaleX = (bgW - 1) / Math.max(1, w - 1);
    const scaleY = (bgH - 1) / Math.max(1, h - 1);

    // Precompute S-curve / paper-whitening LUT for Magic Color
    const lut = new Uint8ClampedArray(256);
    for (let v = 0; v < 256; v++) {
      // Stretch [22..230] -> [0..255] to whiten paper and darken ink cleanly
      const stretched = clamp(((v - 20) / 212) * 255, 0, 255);
      // Mild contrast curve
      const curved = clamp((stretched - 128) * 1.22 * cFactor + 132 + bOffset, 0, 255);
      lut[v] = curved;
    }

    for (let y = 0; y < h; y++) {
      const by = y * scaleY;
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const [bgR, bgG, bgB] = sampleBilinearRGB(bgData, bgW, bgH, x * scaleX, by);

        // Normalize against local paper illumination
        const nr = clamp((data[idx] / Math.max(bgR, 28)) * 250, 0, 255);
        const ng = clamp((data[idx + 1] / Math.max(bgG, 28)) * 250, 0, 255);
        const nb = clamp((data[idx + 2] / Math.max(bgB, 28)) * 250, 0, 255);

        let r = lut[Math.round(nr)];
        let g = lut[Math.round(ng)];
        let b = lut[Math.round(nb)];

        // Subtle saturation preservation for colored ink / stamps while keeping paper neutral white
        const avg = (r + g + b) / 3;
        if (avg < 235) {
          const sat = 1.24;
          r = clamp(avg + (r - avg) * sat, 0, 255);
          g = clamp(avg + (g - avg) * sat, 0, 255);
          b = clamp(avg + (b - avg) * sat, 0, 255);
        }

        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
      }
    }

    applyUnsharpMask(data, w, h, 0.38);
    ctx.putImageData(imgData, 0, 0);
    return outCanvas;
  }

  if (filter === 'grayscale') {
    const { bgData, bgW, bgH } = estimateBackgroundField(sourceCanvas);
    const scaleX = (bgW - 1) / Math.max(1, w - 1);
    const scaleY = (bgH - 1) / Math.max(1, h - 1);

    for (let y = 0; y < h; y++) {
      const by = y * scaleY;
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const [bgR, bgG, bgB] = sampleBilinearRGB(bgData, bgW, bgH, x * scaleX, by);
        const bgLum = Math.max(28, 0.299 * bgR + 0.587 * bgG + 0.114 * bgB);
        const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
        const normalized = clamp((lum / bgLum) * 248, 0, 255);
        const stretched = clamp(((normalized - 22) / 214) * 255, 0, 255);
        const finalVal = clamp((stretched - 128) * 1.18 * cFactor + 130 + bOffset, 0, 255);
        data[idx] = finalVal;
        data[idx + 1] = finalVal;
        data[idx + 2] = finalVal;
      }
    }

    applyUnsharpMask(data, w, h, 0.28);
    ctx.putImageData(imgData, 0, 0);
    return outCanvas;
  }

  // 'bw' — Bradley-Roth Integral-Image Adaptive Thresholding
  const gray = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const o = i * 4;
    const lum = 0.299 * data[o] + 0.587 * data[o + 1] + 0.114 * data[o + 2];
    gray[i] = clamp(Math.round(lum), 0, 255);
  }

  // Summed area table (integral image)
  const stride = w + 1;
  const integral = new Float64Array(stride * (h + 1));
  for (let y = 1; y <= h; y++) {
    let rowSum = 0;
    const gRow = (y - 1) * w;
    const iRow = y * stride;
    const iPrev = (y - 1) * stride;
    for (let x = 1; x <= w; x++) {
      rowSum += gray[gRow + x - 1];
      integral[iRow + x] = integral[iPrev + x] + rowSum;
    }
  }

  const radius = clamp(Math.round(Math.min(w, h) * 0.025), 10, 36);
  // Brightness shifts threshold (brighter = cleaner white paper, darker = captures faint text)
  // Contrast adjusts local sensitivity
  const t = clamp(0.11 + brightness * 0.0018 - contrast * 0.0012, 0.03, 0.28);
  const minDelta = clamp(11 + brightness * 0.18 - contrast * 0.12, 4, 28);

  for (let y = 0; y < h; y++) {
    const y1 = Math.max(0, y - radius);
    const y2 = Math.min(h - 1, y + radius);
    const y1Off = y1 * stride;
    const y2Off = (y2 + 1) * stride;

    for (let x = 0; x < w; x++) {
      const x1 = Math.max(0, x - radius);
      const x2 = Math.min(w - 1, x + radius);
      const count = (x2 - x1 + 1) * (y2 - y1 + 1);
      const sum =
        integral[y2Off + x2 + 1] -
        integral[y1Off + x2 + 1] -
        integral[y2Off + x1] +
        integral[y1Off + x1];
      const localMean = sum / count;
      const px = gray[y * w + x];

      const isInk = px < localMean * (1 - t) && localMean - px > minDelta;
      const v = isInk ? 0 : 255;
      const o = (y * w + x) * 4;
      data[o] = v;
      data[o + 1] = v;
      data[o + 2] = v;
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return outCanvas;
}

/**
 * Full pipeline: loads originalBlob -> rotates -> perspective warps -> applies filter -> produces blobs.
 */
export async function renderPageFromOriginal(
  originalBlob: Blob,
  settings: PageSettings,
  maxOutputDim = 2000
): Promise<{ processedBlob: Blob; thumbnailBlob: Blob; width: number; height: number }> {
  const img = await loadImageFromBlob(originalBlob);
  const rotated = createRotatedCanvas(img, settings.rotation, 2400);
  const warped = applyPerspectiveTransform(rotated, settings.corners, maxOutputDim);
  const filtered = applyScanFilter(
    warped,
    settings.filter,
    settings.brightness,
    settings.contrast
  );

  const processedBlob = await canvasToBlob(filtered, 'image/jpeg', 0.9);

  // Generate crisp lightweight thumbnail (max 420px) for fast Home & page strip rendering
  const thumbScale = Math.min(1, 420 / Math.max(filtered.width, filtered.height));
  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = Math.max(1, Math.round(filtered.width * thumbScale));
  thumbCanvas.height = Math.max(1, Math.round(filtered.height * thumbScale));
  const tCtx = thumbCanvas.getContext('2d');
  if (tCtx) {
    tCtx.drawImage(filtered, 0, 0, thumbCanvas.width, thumbCanvas.height);
  }
  const thumbnailBlob = await canvasToBlob(thumbCanvas, 'image/jpeg', 0.8);

  return {
    processedBlob,
    thumbnailBlob,
    width: filtered.width,
    height: filtered.height,
  };
}
