import { removeBackground } from '@imgly/background-removal';
import type { BackgroundSettings } from '../types/studio';

export interface AlphaMaskData {
  width: number;
  height: number;
  alpha: Uint8ClampedArray; // 0..255 per pixel
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  const num = parseInt(clean, 16);
  if (Number.isNaN(num)) return [255, 255, 255];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

/**
 * Runs neural AI subject segmentation via @imgly/background-removal in the browser.
 * Returns an 8-bit alpha mask at source image dimensions.
 */
export async function computeAiAlphaMask(
  sourceCanvas: HTMLCanvasElement,
  onProgress?: (stage: string, pct: number) => void
): Promise<AlphaMaskData> {
  // ISNet runs internally at 1024x1024; capping working copy at 1400px avoids slow PNG encoding on huge files
  const maxAiDim = 1400;
  const scale = Math.min(1, maxAiDim / Math.max(sourceCanvas.width, sourceCanvas.height));
  let aiInputCanvas = sourceCanvas;
  if (scale < 0.99) {
    aiInputCanvas = document.createElement('canvas');
    aiInputCanvas.width = Math.max(1, Math.round(sourceCanvas.width * scale));
    aiInputCanvas.height = Math.max(1, Math.round(sourceCanvas.height * scale));
    const ctx = aiInputCanvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(sourceCanvas, 0, 0, aiInputCanvas.width, aiInputCanvas.height);
  }

  const blob = await new Promise<Blob>((resolve, reject) => {
    aiInputCanvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to encode canvas for AI cutout'))),
      'image/png'
    );
  });

  const isIsolated = typeof window !== 'undefined' && Boolean(window.crossOriginIsolated);

  const resultBlob = await removeBackground(blob, {
    model: 'isnet_quint8',
    device: 'gpu',
    proxyToWorker: isIsolated,
    output: {
      format: 'image/png',
      quality: 1,
    },
    progress: (key, current, total) => {
      if (onProgress && total > 0) {
        onProgress(key, Math.min(100, Math.round((current / total) * 100)));
      }
    },
  });

  const url = URL.createObjectURL(resultBlob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('Failed to decode cutout image'));
      i.src = url;
    });

    const w = sourceCanvas.width;
    const h = sourceCanvas.height;
    const tmp = document.createElement('canvas');
    tmp.width = w;
    tmp.height = h;
    const ctx = tmp.getContext('2d')!;
    ctx.drawImage(img, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;
    const alpha = new Uint8ClampedArray(w * h);
    for (let i = 0; i < w * h; i++) {
      alpha[i] = data[i * 4 + 3];
    }
    return { width: w, height: h, alpha };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Fast border-connected flood-fill studio backdrop remover (< 30ms).
 * Samples border color (or uses targetColor) and floods inward cleanly so interior
 * white labels/details remain intact.
 */
export function computeStudioBackdropMask(
  sourceCanvas: HTMLCanvasElement,
  tolerance: number,
  targetHex?: string,
  useBorderAutoDetect = true
): AlphaMaskData {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  const ctx = sourceCanvas.getContext('2d')!;
  const imgData = ctx.getImageData(0, 0, w, h).data;
  const total = w * h;
  const alpha = new Uint8ClampedArray(total);
  alpha.fill(255);

  let refR = 255;
  let refG = 255;
  let refB = 255;

  if (useBorderAutoDetect) {
    // Median/average of the 4 corners for clean studio backdrop detection
    const corners = [
      0,
      w - 1,
      (h - 1) * w,
      (h - 1) * w + (w - 1),
    ];
    let sr = 0;
    let sg = 0;
    let sb = 0;
    for (const c of corners) {
      sr += imgData[c * 4];
      sg += imgData[c * 4 + 1];
      sb += imgData[c * 4 + 2];
    }
    refR = sr / 4;
    refG = sg / 4;
    refB = sb / 4;
  } else if (targetHex) {
    [refR, refG, refB] = hexToRgb(targetHex);
  }

  // Max Euclidean RGB distance scaled from tolerance (1..100 -> ~8..185)
  const maxDist = 8 + (tolerance / 100) * 175;
  const softBand = Math.max(10, maxDist * 0.28);
  const hardDist = Math.max(2, maxDist - softBand);

  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const pushIfMatch = (idx: number) => {
    if (visited[idx]) return;
    const p = idx * 4;
    const dr = imgData[p] - refR;
    const dg = imgData[p + 1] - refG;
    const db = imgData[p + 2] - refB;
    const dist = Math.sqrt(dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11) * 1.732;
    if (dist <= maxDist) {
      visited[idx] = 1;
      queue[tail++] = idx;
    }
  };

  // Seed all 4 outer borders
  for (let x = 0; x < w; x++) {
    pushIfMatch(x);
    pushIfMatch((h - 1) * w + x);
  }
  for (let y = 1; y < h - 1; y++) {
    pushIfMatch(y * w);
    pushIfMatch(y * w + (w - 1));
  }

  while (head < tail) {
    const idx = queue[head++];
    const p = idx * 4;
    const dr = imgData[p] - refR;
    const dg = imgData[p + 1] - refG;
    const db = imgData[p + 2] - refB;
    const dist = Math.sqrt(dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11) * 1.732;

    if (dist <= hardDist) {
      alpha[idx] = 0;
    } else {
      const t = (dist - hardDist) / softBand;
      alpha[idx] = Math.min(255, Math.max(0, Math.round(t * 255)));
    }

    const x = idx % w;
    const y = (idx - x) / w;
    if (x > 0) pushIfMatch(idx - 1);
    if (x < w - 1) pushIfMatch(idx + 1);
    if (y > 0) pushIfMatch(idx - w);
    if (y < h - 1) pushIfMatch(idx + w);
  }

  return { width: w, height: h, alpha };
}

/**
 * Magic Wand flood-fill removal starting at normalized (nx, ny) in [0..1].
 * Modifies an existing AlphaMaskData (or creates one if null) to erase an enclosed region.
 */
export function applyMagicWandErase(
  sourceCanvas: HTMLCanvasElement,
  existingMask: AlphaMaskData | null,
  nx: number,
  ny: number,
  tolerance: number
): AlphaMaskData {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  const ctx = sourceCanvas.getContext('2d')!;
  const imgData = ctx.getImageData(0, 0, w, h).data;
  const total = w * h;

  const alpha = existingMask
    ? new Uint8ClampedArray(existingMask.alpha)
    : new Uint8ClampedArray(total).fill(255);

  const sx = Math.min(w - 1, Math.max(0, Math.round(nx * (w - 1))));
  const sy = Math.min(h - 1, Math.max(0, Math.round(ny * (h - 1))));
  const seedIdx = sy * w + sx;
  const sp = seedIdx * 4;
  const refR = imgData[sp];
  const refG = imgData[sp + 1];
  const refB = imgData[sp + 2];

  const maxDist = 8 + (tolerance / 100) * 175;
  const softBand = Math.max(8, maxDist * 0.25);
  const hardDist = Math.max(2, maxDist - softBand);

  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  visited[seedIdx] = 1;
  queue[tail++] = seedIdx;

  const tryPush = (idx: number) => {
    if (visited[idx]) return;
    const p = idx * 4;
    const dr = imgData[p] - refR;
    const dg = imgData[p + 1] - refG;
    const db = imgData[p + 2] - refB;
    const dist = Math.sqrt(dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11) * 1.732;
    if (dist <= maxDist) {
      visited[idx] = 1;
      queue[tail++] = idx;
    }
  };

  while (head < tail) {
    const idx = queue[head++];
    const p = idx * 4;
    const dr = imgData[p] - refR;
    const dg = imgData[p + 1] - refG;
    const db = imgData[p + 2] - refB;
    const dist = Math.sqrt(dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11) * 1.732;

    if (dist <= hardDist) {
      alpha[idx] = 0;
    } else {
      const t = (dist - hardDist) / softBand;
      alpha[idx] = Math.min(alpha[idx], Math.round(t * 255));
    }

    const x = idx % w;
    const y = (idx - x) / w;
    if (x > 0) tryPush(idx - 1);
    if (x < w - 1) tryPush(idx + 1);
    if (y > 0) tryPush(idx - w);
    if (y < h - 1) tryPush(idx + w);
  }

  return { width: w, height: h, alpha };
}

/**
 * Paints a circular brush stroke onto the alpha mask (mode 'erase' or 'restore').
 */
export function paintMaskStroke(
  mask: AlphaMaskData,
  nx: number,
  ny: number,
  radiusPx: number,
  mode: 'erase' | 'restore'
): AlphaMaskData {
  const { width: w, height: h } = mask;
  const alpha = new Uint8ClampedArray(mask.alpha);
  const cx = nx * w;
  const cy = ny * h;
  const r = Math.max(2, radiusPx);
  const rSq = r * r;

  const minX = Math.max(0, Math.floor(cx - r));
  const maxX = Math.min(w - 1, Math.ceil(cx + r));
  const minY = Math.max(0, Math.floor(cy - r));
  const maxY = Math.min(h - 1, Math.ceil(cy + r));

  for (let y = minY; y <= maxY; y++) {
    const dy = y - cy;
    for (let x = minX; x <= maxX; x++) {
      const dx = x - cx;
      const distSq = dx * dx + dy * dy;
      if (distSq <= rSq) {
        const idx = y * w + x;
        const falloff = 1 - Math.sqrt(distSq) / r;
        const strength = Math.min(1, falloff * 2.2);
        if (mode === 'erase') {
          alpha[idx] = Math.round(alpha[idx] * (1 - strength));
        } else {
          alpha[idx] = Math.round(alpha[idx] + (255 - alpha[idx]) * strength);
        }
      }
    }
  }

  return { width: w, height: h, alpha };
}

/**
 * Applies morphological choke/dilate and box feathering to a mask, then composites
 * the mask onto a target upscaled canvas (scaling the mask smoothly via Canvas 2D),
 * plus optional spill/halo decontamination and background fill.
 */
export function applyMaskAndBackgroundToCanvas(
  upscaledCanvas: HTMLCanvasElement,
  mask: AlphaMaskData | null,
  settings: BackgroundSettings
): HTMLCanvasElement {
  const outW = upscaledCanvas.width;
  const outH = upscaledCanvas.height;

  const result = document.createElement('canvas');
  result.width = outW;
  result.height = outH;
  const ctx = result.getContext('2d')!;

  // Draw fill background first if needed (for non-transparent fill modes)
  const drawFillIfNeeded = () => {
    if (!settings.enabled || settings.fillMode === 'transparent') return;
    let fill = '#ffffff';
    if (settings.fillMode === 'black') fill = '#000000';
    else if (settings.fillMode === 'garment_dark') fill = '#18181b';
    else if (settings.fillMode === 'garment_light') fill = '#f4f4f0';
    else if (settings.fillMode === 'custom') fill = settings.customFillColor;
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, outW, outH);
  };

  if (!settings.enabled || !mask) {
    ctx.drawImage(upscaledCanvas, 0, 0);
    return result;
  }

  // Process choke & feather on the mask at mask resolution (ultra fast!)
  const mw = mask.width;
  const mh = mask.height;
  let processed = new Uint8ClampedArray(mask.alpha);

  // Choke / Dilate (-10..+10)
  if (settings.edgeChoke !== 0) {
    const steps = Math.abs(Math.round(settings.edgeChoke));
    const erode = settings.edgeChoke < 0;
    for (let s = 0; s < steps; s++) {
      const next = new Uint8ClampedArray(processed);
      for (let y = 1; y < mh - 1; y++) {
        const row = y * mw;
        for (let x = 1; x < mw - 1; x++) {
          const i = row + x;
          if (erode) {
            next[i] = Math.min(
              processed[i],
              processed[i - 1],
              processed[i + 1],
              processed[i - mw],
              processed[i + mw]
            );
          } else {
            next[i] = Math.max(
              processed[i],
              processed[i - 1],
              processed[i + 1],
              processed[i - mw],
              processed[i + mw]
            );
          }
        }
      }
      processed = next;
    }
  }

  // Build mask canvas
  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = mw;
  maskCanvas.height = mh;
  const mCtx = maskCanvas.getContext('2d')!;
  const mImg = mCtx.createImageData(mw, mh);
  for (let i = 0; i < mw * mh; i++) {
    const p = i * 4;
    mImg.data[p] = 255;
    mImg.data[p + 1] = 255;
    mImg.data[p + 2] = 255;
    mImg.data[p + 3] = processed[i];
  }
  mCtx.putImageData(mImg, 0, 0);

  // Feather mask smoothly via GPU-accelerated canvas filter if supported
  const featheredMaskCanvas = document.createElement('canvas');
  featheredMaskCanvas.width = outW;
  featheredMaskCanvas.height = outH;
  const fCtx = featheredMaskCanvas.getContext('2d')!;
  fCtx.imageSmoothingEnabled = true;
  fCtx.imageSmoothingQuality = 'high';
  if (settings.edgeFeather > 0) {
    const blurPx = (settings.edgeFeather / 20) * Math.max(1.5, outW / mw * 1.4);
    fCtx.filter = `blur(${blurPx.toFixed(2)}px)`;
  }
  fCtx.drawImage(maskCanvas, 0, 0, outW, outH);
  fCtx.filter = 'none';

  // Composite foreground + mask onto temp canvas
  const fgCanvas = document.createElement('canvas');
  fgCanvas.width = outW;
  fgCanvas.height = outH;
  const fgCtx = fgCanvas.getContext('2d')!;
  fgCtx.drawImage(upscaledCanvas, 0, 0);
  fgCtx.globalCompositeOperation = 'destination-in';
  fgCtx.drawImage(featheredMaskCanvas, 0, 0);
  fgCtx.globalCompositeOperation = 'source-over';

  // Spill decontamination on semi-transparent fringe if requested
  if (settings.spillRemoval > 0 && outW * outH <= 24_000_000) {
    const spillStrength = settings.spillRemoval / 100;
    const fgData = fgCtx.getImageData(0, 0, outW, outH);
    const d = fgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3];
      if (a > 0 && a < 235) {
        // Slightly darken/saturate semi-transparent white fringe so no bright halo appears on dark prints
        const factor = 1 - spillStrength * (1 - a / 255) * 0.45;
        d[i] = Math.round(d[i] * factor);
        d[i + 1] = Math.round(d[i + 1] * factor);
        d[i + 2] = Math.round(d[i + 2] * factor);
      }
    }
    fgCtx.putImageData(fgData, 0, 0);
  }

  drawFillIfNeeded();
  ctx.drawImage(fgCanvas, 0, 0);
  return result;
}
