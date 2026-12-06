import type { ExportFormat, PrintDpi, PrintPreset, PrintSettings } from '../types/studio';

export const PRINT_PRESETS: PrintPreset[] = [
  {
    id: 'original',
    labelAr: 'المقاس الحر (نسبة الصورة)',
    labelEn: 'Original Aspect Ratio',
    widthCm: 0,
    heightCm: 0,
    recommendedDpi: 300,
    category: 'paper',
  },
  {
    id: 'a4',
    labelAr: 'ورق A4 قياسي',
    labelEn: 'A4 Standard',
    widthCm: 21.0,
    heightCm: 29.7,
    recommendedDpi: 300,
    category: 'paper',
  },
  {
    id: 'a3',
    labelAr: 'بوستر A3',
    labelEn: 'A3 Poster',
    widthCm: 29.7,
    heightCm: 42.0,
    recommendedDpi: 300,
    category: 'paper',
  },
  {
    id: 'a2',
    labelAr: 'لوحة A2',
    labelEn: 'A2 Wall Print',
    widthCm: 42.0,
    heightCm: 59.4,
    recommendedDpi: 300,
    category: 'paper',
  },
  {
    id: 'a1',
    labelAr: 'بوستر كبير A1',
    labelEn: 'A1 Large Poster',
    widthCm: 59.4,
    heightCm: 84.1,
    recommendedDpi: 150,
    category: 'large',
  },
  {
    id: 'dtf_chest',
    labelAr: 'تيشيرت DTF (صدر كامل)',
    labelEn: 'DTF T-Shirt Front',
    widthCm: 28.0,
    heightCm: 35.0,
    recommendedDpi: 300,
    category: 'apparel',
  },
  {
    id: 'dtf_pocket',
    labelAr: 'لوجو تيشيرت (جيب)',
    labelEn: 'DTF Left Chest Logo',
    widthCm: 10.0,
    heightCm: 10.0,
    recommendedDpi: 300,
    category: 'apparel',
  },
  {
    id: 'mug',
    labelAr: 'طباعة مج سبليميشن',
    labelEn: 'Mug Sublimation Wrap',
    widthCm: 20.0,
    heightCm: 8.5,
    recommendedDpi: 300,
    category: 'apparel',
  },
  {
    id: 'rollup',
    labelAr: 'رول أب إعلاني',
    labelEn: 'Roll-Up Banner',
    widthCm: 85.0,
    heightCm: 200.0,
    recommendedDpi: 150,
    category: 'large',
  },
  {
    id: 'card',
    labelAr: 'كارت شخصي',
    labelEn: 'Business Card',
    widthCm: 9.0,
    heightCm: 5.0,
    recommendedDpi: 300,
    category: 'card',
  },
  {
    id: 'sticker',
    labelAr: 'استيكر داي كات',
    labelEn: 'Die-Cut Sticker',
    widthCm: 10.0,
    heightCm: 10.0,
    recommendedDpi: 300,
    category: 'card',
  },
];

export interface PrintMetrics {
  widthCm: number;
  heightCm: number;
  effectiveDpiForPreset: number;
  status: 'optimal' | 'good' | 'low';
}

export function computePrintMetrics(
  pixelW: number,
  pixelH: number,
  dpi: PrintDpi,
  presetId: string
): PrintMetrics {
  const widthCm = (pixelW / dpi) * 2.54;
  const heightCm = (pixelH / dpi) * 2.54;

  const preset = PRINT_PRESETS.find((p) => p.id === presetId);
  if (!preset || preset.id === 'original') {
    const status = dpi >= 300 ? 'optimal' : dpi >= 150 ? 'good' : 'low';
    return { widthCm, heightCm, effectiveDpiForPreset: dpi, status };
  }

  // Fit orientation intelligently
  const sameOrient =
    (pixelW >= pixelH && preset.widthCm >= preset.heightCm) ||
    (pixelH >= pixelW && preset.heightCm >= preset.widthCm);
  const targetWcm = sameOrient ? preset.widthCm : preset.heightCm;
  const targetHcm = sameOrient ? preset.heightCm : preset.widthCm;

  const dpiW = pixelW / (targetWcm / 2.54);
  const dpiH = pixelH / (targetHcm / 2.54);
  const effectiveDpi = Math.round(Math.min(dpiW, dpiH));

  let status: 'optimal' | 'good' | 'low' = 'low';
  if (effectiveDpi >= 270) status = 'optimal';
  else if (effectiveDpi >= 140) status = 'good';

  return {
    widthCm: targetWcm,
    heightCm: targetHcm,
    effectiveDpiForPreset: effectiveDpi,
    status,
  };
}

/**
 * Applies Pre-Press adjustments (brightness, contrast, saturation, mirror, CMYK soft-proof,
 * out-of-gamut highlight, white underbase preview, bleed, and crop marks).
 */
export function renderPrePressCanvas(
  sourceCanvas: HTMLCanvasElement,
  settings: PrintSettings,
  includePrintGuides: boolean
): HTMLCanvasElement {
  const srcW = sourceCanvas.width;
  const srcH = sourceCanvas.height;

  const bleedPx =
    includePrintGuides && settings.bleedMm > 0
      ? Math.max(8, Math.round((settings.bleedMm / 25.4) * settings.dpi * (srcW > 2000 ? 1 : 0.5)))
      : 0;
  const markMarginPx = includePrintGuides && settings.cropMarks ? Math.max(28, Math.round(srcW * 0.035)) : 0;

  const totalW = srcW + (bleedPx + markMarginPx) * 2;
  const totalH = srcH + (bleedPx + markMarginPx) * 2;

  const out = document.createElement('canvas');
  out.width = totalW;
  out.height = totalH;
  const ctx = out.getContext('2d')!;

  // White paper background in margin area if crop marks exist
  if (markMarginPx > 0) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, totalW, totalH);
  }

  // First create toned/mirrored/CMYK-proofed foreground at srcW x srcH
  const work = document.createElement('canvas');
  work.width = srcW;
  work.height = srcH;
  const wCtx = work.getContext('2d')!;

  wCtx.save();
  if (settings.mirrorHorizontal) {
    wCtx.translate(srcW, 0);
    wCtx.scale(-1, 1);
  }

  const b = 100 + settings.brightness;
  const c = 100 + settings.contrast;
  const s = 100 + settings.saturation;
  if (settings.brightness !== 0 || settings.contrast !== 0 || settings.saturation !== 0) {
    wCtx.filter = `brightness(${b}%) contrast(${c}%) saturate(${s}%)`;
  }
  wCtx.drawImage(sourceCanvas, 0, 0);
  wCtx.filter = 'none';
  wCtx.restore();

  // Pixel-level CMYK Soft-Proof / Gamut Warning / Underbase Preview
  if (
    (settings.cmykSoftProof || settings.gamutWarning || settings.underbasePreview) &&
    srcW * srcH <= 32_000_000
  ) {
    const imgData = wCtx.getImageData(0, 0, srcW, srcH);
    const d = imgData.data;

    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3];
      if (a === 0) continue;

      let r = d[i] / 255;
      let g = d[i + 1] / 255;
      let bl = d[i + 2] / 255;

      if (settings.underbasePreview) {
        // Visualize DTF white underbase mask (solid light cyan/white tint where opaque)
        const inkCov = Math.round((a / 255) * 235);
        d[i] = inkCov;
        d[i + 1] = Math.min(255, inkCov + 12);
        d[i + 2] = 255;
        continue;
      }

      // Check out-of-gamut saturation (bright neon cyan/green/blue/magenta unreachable in CMYK coated)
      const maxC = Math.max(r, g, bl);
      const minC = Math.min(r, g, bl);
      const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
      const isOutOfGamut =
        (sat > 0.78 && maxC > 0.72) ||
        (bl > 0.85 && r < 0.25) ||
        (g > 0.86 && r < 0.3 && bl < 0.35);

      if (settings.gamutWarning && isOutOfGamut) {
        d[i] = 236;
        d[i + 1] = 72;
        d[i + 2] = 153;
        continue;
      }

      if (settings.cmykSoftProof) {
        // Coated CMYK perceptual conversion & ink-gamut compression
        const k = 1 - maxC;
        const invK = k < 0.999 ? 1 / (1 - k) : 0;
        let cy = (1 - r - k) * invK;
        let mg = (1 - g - k) * invK;
        let yw = (1 - bl - k) * invK;

        // Realistic offset dot gain & vibrant ink gamut ceiling
        cy = Math.pow(Math.min(1, Math.max(0, cy)), 0.94);
        mg = Math.pow(Math.min(1, Math.max(0, mg)), 0.95);
        yw = Math.pow(Math.min(1, Math.max(0, yw)), 0.93);
        const kProof = Math.min(0.95, Math.pow(k, 1.05));

        // Convert back to slightly warmer/lower-black-point paper-white sRGB
        r = (1 - cy) * (1 - kProof) * 0.965 + 0.025;
        g = (1 - mg) * (1 - kProof) * 0.96 + 0.025;
        bl = (1 - yw) * (1 - kProof) * 0.94 + 0.022;

        // Slight desaturation of extreme blues/greens in CMYK
        const lum = 0.299 * r + 0.587 * g + 0.114 * bl;
        r = lum + (r - lum) * 0.88;
        g = lum + (g - lum) * 0.88;
        bl = lum + (bl - lum) * 0.84;

        d[i] = Math.min(255, Math.max(0, Math.round(r * 255)));
        d[i + 1] = Math.min(255, Math.max(0, Math.round(g * 255)));
        d[i + 2] = Math.min(255, Math.max(0, Math.round(bl * 255)));
      }
    }
    wCtx.putImageData(imgData, 0, 0);
  }

  const artX = markMarginPx + bleedPx;
  const artY = markMarginPx + bleedPx;

  // Draw bleed extension (clamp/mirror edge strips)
  if (bleedPx > 0) {
    // Top strip
    ctx.drawImage(work, 0, 0, srcW, 1, artX, artY - bleedPx, srcW, bleedPx);
    // Bottom strip
    ctx.drawImage(work, 0, srcH - 1, srcW, 1, artX, artY + srcH, srcW, bleedPx);
    // Left strip
    ctx.drawImage(work, 0, 0, 1, srcH, artX - bleedPx, artY, bleedPx, srcH);
    // Right strip
    ctx.drawImage(work, srcW - 1, 0, 1, srcH, artX + srcW, artY, bleedPx, srcH);
    // 4 corners
    ctx.drawImage(work, 0, 0, 1, 1, artX - bleedPx, artY - bleedPx, bleedPx, bleedPx);
    ctx.drawImage(work, srcW - 1, 0, 1, 1, artX + srcW, artY - bleedPx, bleedPx, bleedPx);
    ctx.drawImage(work, 0, srcH - 1, 1, 1, artX - bleedPx, artY + srcH, bleedPx, bleedPx);
    ctx.drawImage(work, srcW - 1, srcH - 1, 1, 1, artX + srcW, artY + srcH, bleedPx, bleedPx);
  }

  // Draw artwork
  ctx.drawImage(work, artX, artY);

  // Draw registration / trim crop marks in margin
  if (markMarginPx > 0) {
    const strokeW = Math.max(1.5, Math.round(totalW / 900));
    const offset = Math.max(4, Math.round(markMarginPx * 0.2));
    const len = Math.max(12, markMarginPx - offset * 1.4);

    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = strokeW;
    ctx.beginPath();

    // Top-Left trim mark
    ctx.moveTo(artX, artY - bleedPx - offset);
    ctx.lineTo(artX, artY - bleedPx - offset - len);
    ctx.moveTo(artX - bleedPx - offset, artY);
    ctx.lineTo(artX - bleedPx - offset - len, artY);

    // Top-Right trim mark
    ctx.moveTo(artX + srcW, artY - bleedPx - offset);
    ctx.lineTo(artX + srcW, artY - bleedPx - offset - len);
    ctx.moveTo(artX + srcW + bleedPx + offset, artY);
    ctx.lineTo(artX + srcW + bleedPx + offset + len, artY);

    // Bottom-Left trim mark
    ctx.moveTo(artX, artY + srcH + bleedPx + offset);
    ctx.lineTo(artX, artY + srcH + bleedPx + offset + len);
    ctx.moveTo(artX - bleedPx - offset, artY + srcH);
    ctx.lineTo(artX - bleedPx - offset - len, artY + srcH);

    // Bottom-Right trim mark
    ctx.moveTo(artX + srcW, artY + srcH + bleedPx + offset);
    ctx.lineTo(artX + srcW, artY + srcH + bleedPx + offset + len);
    ctx.moveTo(artX + srcW + bleedPx + offset, artY + srcH);
    ctx.lineTo(artX + srcW + bleedPx + offset + len, artY + srcH);

    ctx.stroke();
  }

  return out;
}

// CRC32 table for valid PNG pHYs chunk injection
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Injects real physical DPI metadata (pHYs chunk) into a PNG Uint8Array so print RIPs
 * and Photoshop open the file at the exact DPI (e.g., 300 DPI).
 */
function injectPngDpi(pngBytes: Uint8Array, dpi: number): Uint8Array {
  // PNG signature (8 bytes) + IHDR chunk (4 len + 4 'IHDR' + 13 data + 4 crc = 25 bytes) = 33 bytes
  const ihdrEnd = 33;
  if (pngBytes.length < ihdrEnd) return pngBytes;

  const ppm = Math.round(dpi / 0.0254); // pixels per meter
  // Build pHYs chunk: 4 length (9) + 4 type ('pHYs') + 9 data + 4 crc = 21 bytes
  const phys = new Uint8Array(21);
  const view = new DataView(phys.buffer);
  view.setUint32(0, 9, false);
  phys[4] = 0x70; // p
  phys[5] = 0x48; // H
  phys[6] = 0x59; // Y
  phys[7] = 0x73; // s
  view.setUint32(8, ppm, false);
  view.setUint32(12, ppm, false);
  phys[16] = 1; // unit = meter

  const crc = crc32(phys.subarray(4, 17));
  view.setUint32(17, crc, false);

  const out = new Uint8Array(pngBytes.length + 21);
  out.set(pngBytes.subarray(0, ihdrEnd), 0);
  out.set(phys, ihdrEnd);
  out.set(pngBytes.subarray(ihdrEnd), ihdrEnd + 21);
  return out;
}

/**
 * Patches JFIF APP0 header bytes inside a JPEG to embed real DPI.
 */
function injectJpegDpi(jpegBytes: Uint8Array, dpi: number): Uint8Array {
  const out = new Uint8Array(jpegBytes);
  // Standard browser JPEG starts with FF D8 FF E0 [len] 'J' 'F' 'I' 'F' 00 [ver] [units] [Xdensity] [Ydensity]
  if (
    out.length > 18 &&
    out[0] === 0xff &&
    out[1] === 0xd8 &&
    out[2] === 0xff &&
    out[3] === 0xe0 &&
    out[6] === 0x4a &&
    out[7] === 0x46 &&
    out[8] === 0x49 &&
    out[9] === 0x46
  ) {
    out[13] = 1; // units = dots per inch
    out[14] = (dpi >> 8) & 0xff;
    out[15] = dpi & 0xff;
    out[16] = (dpi >> 8) & 0xff;
    out[17] = dpi & 0xff;
  }
  return out;
}

/**
 * Generates a print-ready binary PDF 1.4 wrapping a high-quality JPEG stream
 * with exact physical dimensions in PDF points (72 pt = 1 inch) at the chosen DPI.
 */
function buildPrintPdfFromJpeg(jpegBytes: Uint8Array, widthPx: number, heightPx: number, dpi: number): Uint8Array {
  const widthPt = ((widthPx / dpi) * 72).toFixed(2);
  const heightPt = ((heightPx / dpi) * 72).toFixed(2);

  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0];
  let byteLen = 0;

  const pushStr = (s: string) => {
    const b = encoder.encode(s);
    chunks.push(b);
    byteLen += b.length;
  };
  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    byteLen += b.length;
  };

  pushStr('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

  // 1: Catalog
  offsets.push(byteLen);
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // 2: Pages
  offsets.push(byteLen);
  pushStr('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

  // 3: Page
  offsets.push(byteLen);
  pushStr(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${widthPt} ${heightPt}] /TrimBox [0 0 ${widthPt} ${heightPt}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`
  );

  // 4: Image XObject (DCTDecode)
  offsets.push(byteLen);
  pushStr(
    `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${widthPx} /Height ${heightPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`
  );
  pushBytes(jpegBytes);
  pushStr('\nendstream\nendobj\n');

  // 5: Page content stream drawing Im0 full-bleed
  const contentStream = `q\n${widthPt} 0 0 ${heightPt} 0 0 cm\n/Im0 Do\nQ\n`;
  offsets.push(byteLen);
  pushStr(`5 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream\nendobj\n`);

  const xrefStart = byteLen;
  pushStr(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  for (let i = 1; i < offsets.length; i++) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`);

  const out = new Uint8Array(byteLen);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

export async function exportPrintFile(
  canvas: HTMLCanvasElement,
  format: ExportFormat,
  dpi: PrintDpi,
  filenameBase: string
): Promise<{ blob: Blob; filename: string }> {
  const safeName = filenameBase.replace(/\.[^/.]+$/, '') || 'pixelpress-print';

  if (format === 'png') {
    const rawBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG export failed'))), 'image/png');
    });
    const rawBytes = new Uint8Array(await rawBlob.arrayBuffer());
    const withDpi = injectPngDpi(rawBytes, dpi);
    return {
      blob: new Blob([withDpi.buffer as ArrayBuffer], { type: 'image/png' }),
      filename: `${safeName}-${dpi}dpi.png`,
    };
  }

  // Flatten alpha onto white paper for JPEG / PDF
  const flatCanvas = document.createElement('canvas');
  flatCanvas.width = canvas.width;
  flatCanvas.height = canvas.height;
  const fCtx = flatCanvas.getContext('2d')!;
  fCtx.fillStyle = '#ffffff';
  fCtx.fillRect(0, 0, flatCanvas.width, flatCanvas.height);
  fCtx.drawImage(canvas, 0, 0);

  const rawJpgBlob = await new Promise<Blob>((resolve, reject) => {
    flatCanvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('JPEG export failed'))),
      'image/jpeg',
      0.96
    );
  });
  const jpgBytes = injectJpegDpi(new Uint8Array(await rawJpgBlob.arrayBuffer()), dpi);

  if (format === 'jpeg') {
    return {
      blob: new Blob([jpgBytes.buffer as ArrayBuffer], { type: 'image/jpeg' }),
      filename: `${safeName}-${dpi}dpi.jpg`,
    };
  }

  const pdfBytes = buildPrintPdfFromJpeg(jpgBytes, flatCanvas.width, flatCanvas.height, dpi);
  return {
    blob: new Blob([pdfBytes.buffer as ArrayBuffer], { type: 'application/pdf' }),
    filename: `${safeName}-${dpi}dpi-print.pdf`,
  };
}
