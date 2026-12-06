import React, { useEffect, useRef, useState } from 'react';
import {
  Clipboard,
  Columns2,
  Copy,
  Download,
  Eraser,
  Globe,
  Hand,
  Maximize2,
  Paintbrush,
  Scissors,
  Trash2,
  Upload,
  Wand2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { SAMPLE_ASSETS } from '../data/samples';
import type { PrintMetrics } from '../engines/printEngine';
import type { BackgroundFillMode, PrintDpi, UpscaleFactor } from '../types/studio';

export type CanvasToolMode = 'pan' | 'wand' | 'erase' | 'restore';

interface CanvasStageProps {
  lang: 'ar' | 'en';
  onToggleLang: () => void;
  originalCanvas: HTMLCanvasElement | null;
  processedCanvas: HTMLCanvasElement | null;
  activeSampleId: string | null;
  onSelectSample: (sampleId: string) => void;
  onFileUpload: (file: File) => void;
  onClearImage: () => void;
  uploadError: string | null;
  compareEnabled: boolean;
  onToggleCompare: () => void;
  toolMode: CanvasToolMode;
  onChangeToolMode: (mode: CanvasToolMode) => void;
  brushSize: number;
  onWandClick: (nx: number, ny: number) => void;
  onBrushStroke: (nx: number, ny: number, mode: 'erase' | 'restore') => void;
  onBrushStrokeEnd: () => void;
  hasMask: boolean;
  fillMode: BackgroundFillMode;
  origWidth: number;
  origHeight: number;
  targetWidth: number;
  targetHeight: number;
  scale: UpscaleFactor;
  effectiveScale: number;
  elapsedMs: number;
  dpi: PrintDpi;
  printMetrics: PrintMetrics;
  isProcessingAi: boolean;
  aiProgressLabel: string;
  onOpenExport: () => void;
  onQuickExportPng: () => void;
  onQuickCutout: () => void;
}

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|svg|avif|ico)$/i;

export const CanvasStage: React.FC<CanvasStageProps> = ({
  lang,
  onToggleLang,
  originalCanvas,
  processedCanvas,
  activeSampleId,
  onSelectSample,
  onFileUpload,
  onClearImage,
  uploadError,
  compareEnabled,
  onToggleCompare,
  toolMode,
  onChangeToolMode,
  brushSize,
  onWandClick,
  onBrushStroke,
  onBrushStrokeEnd,
  hasMask,
  fillMode,
  origWidth,
  origHeight,
  targetWidth,
  targetHeight,
  scale,
  effectiveScale,
  elapsedMs,
  dpi,
  printMetrics,
  isProcessingAi,
  aiProgressLabel,
  onOpenExport,
  onQuickExportPng,
  onQuickCutout,
}) => {
  const isAr = lang === 'ar';
  const fileInputRef = useRef<HTMLInputElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const beforeCanvasRef = useRef<HTMLCanvasElement>(null);
  const afterCanvasRef = useRef<HTMLCanvasElement>(null);

  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [splitPct, setSplitPct] = useState<number>(50);
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [isPainting, setIsPainting] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number } | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const panStartRef = useRef<{ x: number; y: number; px: number; py: number }>({
    x: 0,
    y: 0,
    px: 0,
    py: 0,
  });

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 2400);
  };

  // Paint canvases onto visible display canvases whenever source updates
  useEffect(() => {
    if (!processedCanvas || !afterCanvasRef.current) return;
    const dst = afterCanvasRef.current;
    dst.width = processedCanvas.width;
    dst.height = processedCanvas.height;
    const ctx = dst.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, dst.width, dst.height);
      ctx.drawImage(processedCanvas, 0, 0);
    }
  }, [processedCanvas]);

  useEffect(() => {
    if (!originalCanvas || !beforeCanvasRef.current) return;
    const dst = beforeCanvasRef.current;
    dst.width = originalCanvas.width;
    dst.height = originalCanvas.height;
    const ctx = dst.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, dst.width, dst.height);
      ctx.drawImage(originalCanvas, 0, 0);
    }
  }, [originalCanvas]);

  // Reset pan/zoom when image changes
  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [origWidth, origHeight, activeSampleId]);

  // Close context menu on any outside click or Escape
  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('click', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [contextMenu]);

  const getNormalizedCoords = (clientX: number, clientY: number) => {
    if (!frameRef.current) return null;
    const rect = frameRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const nx = (clientX - rect.left) / rect.width;
    const ny = (clientY - rect.top) / rect.height;
    if (nx < 0 || nx > 1 || ny < 0 || ny > 1) return null;
    return { nx, ny };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Only handle primary left click; never hijack right-click (button === 2)
    if (e.button !== 0) return;
    setContextMenu(null);
    if (isDraggingSplit || !processedCanvas) return;

    if (toolMode === 'wand') {
      const coords = getNormalizedCoords(e.clientX, e.clientY);
      if (coords) onWandClick(coords.nx, coords.ny);
      return;
    }

    if (toolMode === 'erase' || toolMode === 'restore') {
      const coords = getNormalizedCoords(e.clientX, e.clientY);
      if (coords) {
        setIsPainting(true);
        e.currentTarget.setPointerCapture(e.pointerId);
        onBrushStroke(coords.nx, coords.ny, toolMode);
      }
      return;
    }

    setIsPanning(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    panStartRef.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stageRef.current) {
      const sr = stageRef.current.getBoundingClientRect();
      setCursorPos({ x: e.clientX - sr.left, y: e.clientY - sr.top });
    }

    if (isDraggingSplit && frameRef.current) {
      const rect = frameRef.current.getBoundingClientRect();
      const pct = Math.min(98, Math.max(2, ((e.clientX - rect.left) / rect.width) * 100));
      setSplitPct(pct);
      return;
    }

    if (isPainting && (toolMode === 'erase' || toolMode === 'restore')) {
      const coords = getNormalizedCoords(e.clientX, e.clientY);
      if (coords) onBrushStroke(coords.nx, coords.ny, toolMode);
      return;
    }

    if (isPanning) {
      const dx = e.clientX - panStartRef.current.x;
      const dy = e.clientY - panStartRef.current.y;
      setPan({ x: panStartRef.current.px + dx, y: panStartRef.current.py + dy });
    }
  };

  const handlePointerUp = () => {
    if (isPainting) {
      setIsPainting(false);
      onBrushStrokeEnd();
    }
    setIsPanning(false);
    setIsDraggingSplit(false);
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!processedCanvas) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 1.15 : 0.87;
    setZoom((z) => Math.min(8, Math.max(0.25, Number((z * delta).toFixed(2)))));
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file && (file.type.startsWith('image/') || IMAGE_EXT_RE.test(file.name))) {
      onFileUpload(file);
    } else if (file) {
      showToast(
        isAr ? 'الملف المسحوب ليس صورة صالحة (PNG / JPG / WebP)' : 'Please drop a valid image file'
      );
    }
  };

  const handleContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const menuW = 220;
    const menuH = 290;
    const rawX = e.clientX - rect.left;
    const rawY = e.clientY - rect.top;
    const clampedX = Math.min(Math.max(8, rawX), Math.max(8, rect.width - menuW - 8));
    const clampedY = Math.min(Math.max(8, rawY), Math.max(8, rect.height - menuH - 8));
    setContextMenu({ x: clampedX, y: clampedY });
  };

  const handleCopyProcessedImage = async () => {
    if (!processedCanvas) return;
    try {
      const blob = await new Promise<Blob | null>((resolve) =>
        processedCanvas.toBlob(resolve, 'image/png')
      );
      if (blob && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        showToast(isAr ? 'تم نسخ الصورة المعالجة إلى الحافظة' : 'Copied enhanced image');
      }
    } catch {
      showToast(
        isAr ? 'تعذر النسخ التلقائي — استخدم حفظ PNG' : 'Clipboard copy blocked — use Save PNG'
      );
    }
  };

  const handlePasteFromClipboard = async () => {
    try {
      if (!navigator.clipboard?.read) {
        showToast(isAr ? 'اضغط Ctrl+V للصق الصورة مباشرة' : 'Press Ctrl+V to paste an image');
        return;
      }
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const imgType = item.types.find((t) => t.startsWith('image/'));
        if (imgType) {
          const blob = await item.getType(imgType);
          const file = new File([blob], 'pasted-image.png', { type: imgType });
          onFileUpload(file);
          return;
        }
      }
      showToast(isAr ? 'لا توجد صورة منسوخة في الحافظة حالياً' : 'No image found in clipboard');
    } catch {
      showToast(isAr ? 'اضغط Ctrl+V للصق الصورة مباشرة' : 'Press Ctrl+V to paste an image');
    }
  };

  const checkerboardClass =
    fillMode === 'garment_light' ? 'alpha-checkerboard-light' : 'alpha-checkerboard';

  const statusColor =
    printMetrics.status === 'optimal'
      ? 'text-emerald-400'
      : printMetrics.status === 'good'
        ? 'text-amber-400'
        : 'text-rose-400';

  const statusLabel =
    printMetrics.status === 'optimal'
      ? isAr
        ? 'جاهز للطباعة بدقة عالية'
        : 'Print Ready'
      : printMetrics.status === 'good'
        ? isAr
          ? 'مناسب للمقاسات الكبيرة'
          : 'Large Format OK'
        : isAr
          ? 'ارفع التكبير للطباعة الحادة'
          : 'Increase Upscale';

  return (
    <section className="flex-1 flex flex-col min-w-0 bg-[#0B0D10] relative">
      {/* Hidden accessible file input associated with native <label> */}
      <input
        id="studio-upload-input"
        ref={fileInputRef}
        type="file"
        accept="image/*,.png,.jpg,.jpeg,.webp,.gif,.bmp,.svg"
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFileUpload(f);
          e.target.value = '';
        }}
      />

      {/* Workspace Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-[#111419] border-b border-white/8">
        <div className="flex items-center gap-2 flex-wrap">
          <label
            htmlFor="studio-upload-input"
            className="flex items-center gap-2 px-3.5 py-2 text-xs font-semibold bg-sky-600/20 hover:bg-sky-600/30 text-sky-200 border border-sky-400/40 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5 text-sky-400" />
            <span>{isAr ? 'رفع صورة من جهازك' : 'Upload Image'}</span>
          </label>

          {processedCanvas && (
            <button
              type="button"
              onClick={onClearImage}
              title={isAr ? 'إزالة الصورة الحالية وفتح مساحة رفع فارغة' : 'Clear current image'}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#181C24] hover:bg-rose-500/15 text-slate-300 hover:text-rose-300 border border-white/10 hover:border-rose-400/40 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{isAr ? 'إغلاق الصورة' : 'Clear'}</span>
            </button>
          )}

          <div className="h-5 w-px bg-white/10 mx-1 hidden sm:block" />

          {/* Sample quick switcher */}
          <div className="flex items-center gap-1 bg-[#0B0D10] p-1 rounded-lg border border-white/6">
            {SAMPLE_ASSETS.map((sample) => (
              <button
                key={sample.id}
                type="button"
                onClick={() => onSelectSample(sample.id)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  activeSampleId === sample.id
                    ? 'bg-[#1D222B] text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {isAr ? sample.titleAr : sample.titleEn}
              </button>
            ))}
          </div>
        </div>

        {/* Canvas interaction tools & zoom */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1 bg-[#0B0D10] p-1 rounded-lg border border-white/6">
            <button
              type="button"
              onClick={() => onChangeToolMode('pan')}
              title={isAr ? 'تحريك العرض' : 'Pan View'}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                toolMode === 'pan' ? 'bg-[#1D222B] text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Hand className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">{isAr ? 'تحريك' : 'Pan'}</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeToolMode('wand')}
              title={isAr ? 'العصا السحرية لإزالة لون بالنقر' : 'Magic Wand Click Cutout'}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                toolMode === 'wand' ? 'bg-sky-500/20 text-sky-300' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">{isAr ? 'عصا سحرية' : 'Wand'}</span>
            </button>
            {hasMask && (
              <>
                <button
                  type="button"
                  onClick={() => onChangeToolMode('erase')}
                  title={isAr ? 'مسح يدوي' : 'Manual Erase'}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    toolMode === 'erase' ? 'bg-rose-500/20 text-rose-300' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Eraser className="w-3.5 h-3.5" />
                  <span className="hidden xl:inline">{isAr ? 'مسح' : 'Erase'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeToolMode('restore')}
                  title={isAr ? 'استرجاع يدوي' : 'Manual Restore'}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    toolMode === 'restore'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Paintbrush className="w-3.5 h-3.5" />
                  <span className="hidden xl:inline">{isAr ? 'استرجاع' : 'Restore'}</span>
                </button>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={onToggleCompare}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
              compareEnabled
                ? 'bg-sky-500/15 border-sky-400/60 text-sky-300'
                : 'bg-[#0B0D10] border-white/10 text-slate-300 hover:border-white/20'
            }`}
          >
            <Columns2 className="w-3.5 h-3.5" />
            <span>{isAr ? 'مقارنة قبل/بعد' : 'Before / After'}</span>
          </button>

          {/* Zoom controls */}
          <div className="flex items-center gap-1 bg-[#0B0D10] px-1.5 py-1 rounded-lg border border-white/6" dir="ltr">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.25, Number((z - 0.25).toFixed(2))))}
              className="p-1 text-slate-400 hover:text-white cursor-pointer"
              aria-label="Zoom out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="text-xs font-mono text-slate-200 w-12 text-center tabular-nums">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(8, Number((z + 0.25).toFixed(2))))}
              className="p-1 text-slate-400 hover:text-white cursor-pointer"
              aria-label="Zoom in"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
              className="p-1 text-slate-400 hover:text-white cursor-pointer"
              title={isAr ? 'ملاءمة الشاشة' : 'Fit View'}
              aria-label="Fit view"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleLang}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-[#0B0D10] border border-white/10 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Globe className="w-3.5 h-3.5 text-slate-400" />
            <span>{isAr ? 'EN' : 'عربي'}</span>
          </button>
        </div>
      </div>

      {/* Upload error alert */}
      {uploadError && (
        <div className="px-4 py-2 bg-rose-500/15 border-b border-rose-500/30 text-xs text-rose-200 text-center">
          {uploadError}
        </div>
      )}

      {/* Interactive Darkroom Canvas Stage */}
      <div
        ref={stageRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          setCursorPos(null);
          handlePointerUp();
        }}
        onWheel={handleWheel}
        onContextMenu={handleContextMenu}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={handleDrop}
        className={`flex-1 relative overflow-hidden flex items-center justify-center select-none ${
          !processedCanvas
            ? 'cursor-default'
            : toolMode === 'pan'
              ? isPanning
                ? 'cursor-grabbing'
                : 'cursor-grab'
              : toolMode === 'wand'
                ? 'cursor-crosshair'
                : 'cursor-none'
        }`}
      >
        {/* Subtle calibration grid behind artwork */}
        <div
          className="absolute inset-0 pointer-events-none opacity-25"
          style={{
            backgroundImage:
              'radial-gradient(rgba(148, 163, 184, 0.25) 1px, transparent 1px)',
            backgroundSize: '24px 24px',
          }}
        />

        {/* Transformable artwork frame or clean Upload Dropzone */}
        {processedCanvas ? (
          <div
            ref={frameRef}
            dir="ltr"
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: 'center center',
            }}
            className={`relative max-w-[82%] max-h-[82%] shadow-2xl border border-white/12 ${checkerboardClass} transition-transform duration-75`}
          >
            {/* Processed output canvas (After) */}
            <canvas
              ref={afterCanvasRef}
              className="block max-w-full max-h-[68vh] w-auto h-auto object-contain"
              style={{ imageRendering: zoom > 2.5 ? 'pixelated' : 'auto' }}
            />

            {/* Original canvas (Before) clipped by split slider */}
            {compareEnabled && originalCanvas && (
              <div
                className="absolute inset-0 overflow-hidden pointer-events-none"
                style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
              >
                <canvas
                  ref={beforeCanvasRef}
                  className="block w-full h-full object-contain"
                  style={{ imageRendering: 'pixelated' }}
                />
              </div>
            )}

            {/* Split handle */}
            {compareEnabled && (
              <div
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  e.stopPropagation();
                  setIsDraggingSplit(true);
                }}
                style={{ left: `${splitPct}%` }}
                className="absolute top-0 bottom-0 w-0.5 bg-sky-400 cursor-ew-resize z-20"
              >
                <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-[#0B0D10] border-2 border-sky-400 flex items-center justify-center shadow-lg">
                  <Columns2 className="w-3.5 h-3.5 text-sky-400" />
                </div>
                <div className="absolute top-3 right-3 px-2 py-0.5 text-[11px] font-medium bg-black/75 text-slate-200 rounded whitespace-nowrap pointer-events-none">
                  {isAr ? 'الأصل' : 'Original'}
                </div>
                <div className="absolute top-3 left-3 px-2 py-0.5 text-[11px] font-medium bg-sky-600/90 text-white rounded whitespace-nowrap pointer-events-none">
                  {isAr ? `معالج ${scale}x` : `Enhanced ${scale}x`}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="relative z-10 w-full max-w-lg mx-4">
            <label
              htmlFor="studio-upload-input"
              className="block text-center p-10 bg-[#13161C] hover:bg-[#171B22] border-2 border-dashed border-white/20 hover:border-sky-400/70 rounded-2xl transition-colors cursor-pointer"
            >
              <Upload className="w-10 h-10 text-sky-400 mx-auto mb-3" />
              <p className="text-base font-semibold text-slate-100">
                {isAr
                  ? 'اضغط هنا لاختيار صورة أو اسحبها وأفلتها'
                  : 'Click to choose an image or drag & drop'}
              </p>
              <p className="text-xs text-slate-400 mt-2 leading-relaxed">
                {isAr
                  ? 'يمكنك أيضاً الضغط على Ctrl+V للصق صورة مباشرة من الحافظة · يدعم PNG / JPG / WebP'
                  : 'You can also press Ctrl+V to paste directly from clipboard · PNG / JPG / WebP'}
              </p>
            </label>
          </div>
        )}

        {/* Drag-over overlay */}
        {isDragOver && (
          <div className="absolute inset-4 z-30 rounded-xl border-2 border-dashed border-sky-400 bg-sky-500/10 flex items-center justify-center pointer-events-none">
            <span className="text-base font-semibold text-sky-200">
              {isAr ? 'أفلت الصورة لبدء المعالجة فوراً' : 'Drop image to process immediately'}
            </span>
          </div>
        )}

        {/* AI Processing Overlay */}
        {isProcessingAi && (
          <div className="absolute inset-0 z-30 bg-black/65 flex items-center justify-center p-4">
            <div className="bg-[#13161C] border border-white/12 rounded-xl px-6 py-5 max-w-sm w-full text-center space-y-2.5">
              <div className="w-6 h-6 border-2 border-sky-400 border-t-transparent rounded-full animate-spin mx-auto" />
              <div className="text-sm font-semibold text-slate-100">
                {isAr ? 'جاري العزل الذكي للخلفية...' : 'Running AI Subject Cutout...'}
              </div>
              <div className="text-xs font-mono text-slate-400">{aiProgressLabel}</div>
            </div>
          </div>
        )}

        {/* Right-Click Studio Context Menu */}
        {contextMenu && (
          <div
            onClick={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
            style={{ left: contextMenu.x, top: contextMenu.y }}
            className="absolute z-40 w-56 bg-[#151921] border border-white/15 rounded-xl shadow-2xl py-1.5 text-xs text-slate-200"
          >
            {processedCanvas && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setContextMenu(null);
                    handleCopyProcessedImage();
                  }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2 hover:bg-white/8 text-start transition-colors cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5 text-sky-400" />
                  <span>{isAr ? 'نسخ الصورة المعالجة' : 'Copy Enhanced Image'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setContextMenu(null);
                    onQuickExportPng();
                  }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2 hover:bg-white/8 text-start transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{isAr ? 'حفظ سريع PNG (300 DPI)' : 'Quick Save PNG'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setContextMenu(null);
                    onOpenExport();
                  }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2 hover:bg-white/8 text-start transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-amber-400" />
                  <span>{isAr ? 'خيارات التصدير للطباعة...' : 'Print Export Options...'}</span>
                </button>
                <div className="my-1 h-px bg-white/8" />
                <button
                  type="button"
                  onClick={() => {
                    setContextMenu(null);
                    onQuickCutout();
                  }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2 hover:bg-white/8 text-start transition-colors cursor-pointer"
                >
                  <Scissors className="w-3.5 h-3.5 text-sky-400" />
                  <span>{isAr ? 'إزالة الخلفية الموحدة فوراً' : 'Quick Remove Background'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setContextMenu(null);
                    setZoom(1);
                    setPan({ x: 0, y: 0 });
                  }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2 hover:bg-white/8 text-start transition-colors cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5 text-slate-400" />
                  <span>{isAr ? 'إعادة ضبط التكبير والموقع' : 'Reset Zoom & Position'}</span>
                </button>
                <div className="my-1 h-px bg-white/8" />
              </>
            )}

            <label
              htmlFor="studio-upload-input"
              onClick={() => setContextMenu(null)}
              className="w-full flex items-center gap-2.5 px-3.5 py-2 hover:bg-white/8 text-start transition-colors cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-sky-400" />
              <span>{isAr ? 'رفع صورة من الجهاز' : 'Upload New Image'}</span>
            </label>
            <button
              type="button"
              onClick={() => {
                setContextMenu(null);
                handlePasteFromClipboard();
              }}
              className="w-full flex items-center gap-2.5 px-3.5 py-2 hover:bg-white/8 text-start transition-colors cursor-pointer"
            >
              <Clipboard className="w-3.5 h-3.5 text-slate-400" />
              <span>{isAr ? 'لصق صورة (Ctrl+V)' : 'Paste Image (Ctrl+V)'}</span>
            </button>

            {processedCanvas && (
              <>
                <div className="my-1 h-px bg-white/8" />
                <button
                  type="button"
                  onClick={() => {
                    setContextMenu(null);
                    onClearImage();
                  }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2 hover:bg-rose-500/15 text-rose-300 text-start transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isAr ? 'إغلاق الصورة الحالية' : 'Close Current Image'}</span>
                </button>
              </>
            )}
          </div>
        )}

        {/* Action Toast */}
        {toastMsg && (
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-lg bg-[#181D26] border border-white/15 text-xs font-medium text-slate-100 shadow-xl pointer-events-none">
            {toastMsg}
          </div>
        )}

        {/* Brush preview cursor */}
        {cursorPos && processedCanvas && (toolMode === 'erase' || toolMode === 'restore') && (
          <div
            className={`pointer-events-none absolute rounded-full border-2 z-30 -translate-x-1/2 -translate-y-1/2 ${
              toolMode === 'erase' ? 'border-rose-400 bg-rose-500/15' : 'border-emerald-400 bg-emerald-500/15'
            }`}
            style={{
              left: cursorPos.x,
              top: cursorPos.y,
              width: Math.max(12, brushSize * zoom * 0.75),
              height: Math.max(12, brushSize * zoom * 0.75),
            }}
          />
        )}
      </div>

      {/* Bottom Clean Metadata Strip */}
      <div className="px-4 py-2.5 bg-[#111419] border-t border-white/8 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-400">
        {processedCanvas ? (
          <>
            <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums" dir="ltr">
              <span>
                {origWidth} × {origHeight} px
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-slate-100 font-medium">
                {targetWidth} × {targetHeight} px ({effectiveScale}x)
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {printMetrics.widthCm.toFixed(1)} × {printMetrics.heightCm.toFixed(1)} cm @ {dpi} DPI
              </span>
              <span aria-hidden="true">·</span>
              <span>{elapsedMs} ms</span>
            </div>

            <div className={`text-xs font-medium ${statusColor} whitespace-nowrap`}>
              {statusLabel} ({printMetrics.effectiveDpiForPreset} DPI)
            </div>
          </>
        ) : (
          <div className="text-xs text-slate-400">
            {isAr
              ? 'ارفع صورة من جهازك أو الصقها بـ Ctrl+V أو اختر إحدى العينات من الأعلى للبدء.'
              : 'Upload an image, paste with Ctrl+V, or pick a sample above to start.'}
          </div>
        )}
      </div>
    </section>
  );
};
