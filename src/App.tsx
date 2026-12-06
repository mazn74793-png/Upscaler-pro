import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { CanvasStage, type CanvasToolMode } from './components/CanvasStage';
import { ExportModal } from './components/ExportModal';
import { InspectorPanel } from './components/InspectorPanel';
import { SAMPLE_ASSETS } from './data/samples';
import {
  applyMagicWandErase,
  applyMaskAndBackgroundToCanvas,
  computeAiAlphaMask,
  computeStudioBackdropMask,
  paintMaskStroke,
  type AlphaMaskData,
} from './engines/backgroundEngine';
import { computePrintMetrics, exportPrintFile, renderPrePressCanvas } from './engines/printEngine';
import { computeTargetDimensions, runGpuUpscale } from './engines/upscaleEngine';
import type {
  BackgroundSettings,
  ExportFormat,
  PrintDpi,
  PrintSettings,
  StudioTab,
  UpscaleSettings,
} from './types/studio';

const DEFAULT_UPSCALE: UpscaleSettings = {
  scale: 4,
  profile: 'photo',
  sharpness: 55,
  denoise: 25,
  detailBoost: 40,
};

const DEFAULT_BG: BackgroundSettings = {
  enabled: false,
  mode: 'studio_color',
  tolerance: 26,
  edgeFeather: 2,
  edgeChoke: -1,
  spillRemoval: 55,
  targetColor: '#ffffff',
  fillMode: 'transparent',
  customFillColor: '#0ea5e9',
};

const DEFAULT_PRINT: PrintSettings = {
  dpi: 300,
  presetId: 'original',
  bleedMm: 0,
  cropMarks: false,
  mirrorHorizontal: false,
  cmykSoftProof: false,
  gamutWarning: false,
  brightness: 0,
  contrast: 0,
  saturation: 0,
  underbasePreview: false,
};

export default function App() {
  const [lang, setLang] = useState<'ar' | 'en'>('ar');
  const [activeTab, setActiveTab] = useState<StudioTab>('upscale');
  const [activeSampleId, setActiveSampleId] = useState<string | null>('tiger');
  const [fileName, setFileName] = useState<string>('stylized-tiger');

  const [sourceCanvas, setSourceCanvas] = useState<HTMLCanvasElement | null>(null);
  const [origDims, setOrigDims] = useState<{ w: number; h: number }>({ w: 0, h: 0 });

  const [upscaleSettings, setUpscaleSettings] = useState<UpscaleSettings>({
    ...DEFAULT_UPSCALE,
    scale: 8,
    profile: 'illustration',
  });
  const [bgSettings, setBgSettings] = useState<BackgroundSettings>(DEFAULT_BG);
  const [printSettings, setPrintSettings] = useState<PrintSettings>(DEFAULT_PRINT);

  const [alphaMask, setAlphaMask] = useState<AlphaMaskData | null>(null);
  const undoStackRef = useRef<(AlphaMaskData | null)[]>([]);
  const [undoCount, setUndoCount] = useState<number>(0);
  const preStrokeMaskRef = useRef<AlphaMaskData | null>(null);

  const [compareEnabled, setCompareEnabled] = useState<boolean>(true);
  const [toolMode, setToolMode] = useState<CanvasToolMode>('pan');
  const [brushSize, setBrushSize] = useState<number>(36);

  const [isProcessingAi, setIsProcessingAi] = useState<boolean>(false);
  const [aiProgressLabel, setAiProgressLabel] = useState<string>('');
  const [aiError, setAiError] = useState<string | null>(null);

  const [exportOpen, setExportOpen] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const isAr = lang === 'ar';

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = isAr ? 'rtl' : 'ltr';
  }, [lang, isAr]);

  const pushUndoState = useCallback((prevMask: AlphaMaskData | null) => {
    undoStackRef.current = [...undoStackRef.current.slice(-14), prevMask];
    setUndoCount(undoStackRef.current.length);
  }, []);

  const loadImageUrl = useCallback(
    (
      url: string,
      name: string,
      profileOverride?: UpscaleSettings['profile'],
      revokeAfterLoad = false
    ) => {
      setUploadError(null);
      const img = new Image();
      if (!url.startsWith('blob:') && !url.startsWith('data:')) {
        img.crossOrigin = 'anonymous';
      }
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth || img.width;
        c.height = img.naturalHeight || img.height;
        const ctx = c.getContext('2d');
        if (!ctx || c.width === 0 || c.height === 0) {
          setUploadError(
            lang === 'ar'
              ? 'تعذر قراءة أبعاد هذه الصورة. جرب صيغة PNG أو JPG أو WebP.'
              : 'Could not decode image dimensions. Try PNG, JPG, or WebP.'
          );
          if (revokeAfterLoad) URL.revokeObjectURL(url);
          return;
        }
        ctx.drawImage(img, 0, 0);
        if (revokeAfterLoad) URL.revokeObjectURL(url);

        setSourceCanvas(c);
        setOrigDims({ w: c.width, h: c.height });
        setFileName(name);
        setAlphaMask(null);
        undoStackRef.current = [];
        setUndoCount(0);
        setAiError(null);
        setToolMode('pan');
        setBgSettings((prev) => ({ ...prev, enabled: false }));
        if (profileOverride) {
          setUpscaleSettings((prev) => ({ ...prev, profile: profileOverride }));
        }
      };
      img.onerror = () => {
        if (revokeAfterLoad) URL.revokeObjectURL(url);
        setUploadError(
          lang === 'ar'
            ? 'صيغة الملف غير مدعومة في المتصفح. يرجى استخدام PNG أو JPG أو WebP.'
            : 'Unsupported image format. Please use PNG, JPG, or WebP.'
        );
      };
      img.src = url;
    },
    [lang]
  );

  // Load initial sample on mount so studio is immediately interactive
  useEffect(() => {
    const initial = SAMPLE_ASSETS.find((s) => s.id === 'tiger') ?? SAMPLE_ASSETS[0];
    loadImageUrl(initial.src, initial.id, initial.recommendedProfile);
  }, [loadImageUrl]);

  const handleSelectSample = (sampleId: string) => {
    const found = SAMPLE_ASSETS.find((s) => s.id === sampleId);
    if (!found) return;
    setActiveSampleId(sampleId);
    loadImageUrl(found.src, found.id, found.recommendedProfile);
  };

  const handleFileUpload = useCallback(
    (file: File) => {
      setActiveSampleId(null);
      const blobUrl = URL.createObjectURL(file);
      loadImageUrl(blobUrl, file.name, undefined, true);
    },
    [loadImageUrl]
  );

  const handleClearImage = useCallback(() => {
    setSourceCanvas(null);
    setOrigDims({ w: 0, h: 0 });
    setActiveSampleId(null);
    setAlphaMask(null);
    undoStackRef.current = [];
    setUndoCount(0);
    setAiError(null);
    setUploadError(null);
    setToolMode('pan');
    setBgSettings((prev) => ({ ...prev, enabled: false }));
  }, []);

  // Support Ctrl+V / Cmd+V image paste anywhere in the studio
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith('image/')) {
          const blob = items[i].getAsFile();
          if (blob) {
            e.preventDefault();
            handleFileUpload(blob);
            return;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleFileUpload]);

  // Compute full target dimensions (up to 16x within safe GPU limits)
  const fullTargetInfo = useMemo(() => {
    if (!origDims.w || !origDims.h) {
      return { width: 0, height: 0, effectiveScale: upscaleSettings.scale, clamped: false };
    }
    return computeTargetDimensions(origDims.w, origDims.h, upscaleSettings.scale);
  }, [origDims, upscaleSettings.scale]);

  // Step A: Ultra-fast WebGL2 Upscale Preview (capped at 3072px longest side for instant 60fps interaction)
  const upscaledPreview = useMemo(() => {
    if (!sourceCanvas || !origDims.w || !origDims.h) return null;
    return runGpuUpscale(sourceCanvas, origDims.w, origDims.h, upscaleSettings, 3072);
  }, [sourceCanvas, origDims, upscaleSettings]);

  // Step B: Recompute studio backdrop mask live if mode is 'studio_color' and tolerance changes
  useEffect(() => {
    if (!sourceCanvas || !bgSettings.enabled || bgSettings.mode !== 'studio_color') return;
    const mask = computeStudioBackdropMask(sourceCanvas, bgSettings.tolerance);
    setAlphaMask(mask);
  }, [sourceCanvas, bgSettings.enabled, bgSettings.mode, bgSettings.tolerance]);

  // Step C: Apply Alpha Mask & Background Fill
  const maskedCanvas = useMemo(() => {
    if (!upscaledPreview) return null;
    return applyMaskAndBackgroundToCanvas(upscaledPreview.canvas, alphaMask, bgSettings);
  }, [upscaledPreview, alphaMask, bgSettings]);

  // Step D: Apply Pre-Press Tone, CMYK Soft-Proof, Bleed & Crop Marks
  const finalPreviewCanvas = useMemo(() => {
    if (!maskedCanvas) return null;
    return renderPrePressCanvas(maskedCanvas, printSettings, true);
  }, [maskedCanvas, printSettings]);

  const printMetrics = useMemo(() => {
    return computePrintMetrics(
      fullTargetInfo.width || 1,
      fullTargetInfo.height || 1,
      printSettings.dpi,
      printSettings.presetId
    );
  }, [fullTargetInfo, printSettings.dpi, printSettings.presetId]);

  // Cutout handlers
  const handleRunAiCutout = async () => {
    if (!sourceCanvas) return;
    setAiError(null);
    setIsProcessingAi(true);
    setAiProgressLabel(isAr ? 'جاري تحميل نموذج العزل الذكي...' : 'Loading segmentation model...');
    pushUndoState(alphaMask);

    try {
      const mask = await computeAiAlphaMask(sourceCanvas, (stage, pct) => {
        setAiProgressLabel(`${stage} · ${pct}%`);
      });
      setAlphaMask(mask);
      setBgSettings((prev) => ({ ...prev, enabled: true, mode: 'ai' }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI cutout unavailable';
      setAiError(
        isAr
          ? `تعذر تشغيل العزل السحابي/AI (${msg}). يمكنك استخدام "إزالة فورية لخلفية موحدة" أو "العصا السحرية" فوراً بدون إنترنت.`
          : `AI cutout failed (${msg}). Use Instant Studio Backdrop Cutout or Magic Wand offline.`
      );
    } finally {
      setIsProcessingAi(false);
    }
  };

  const handleRunStudioCutout = () => {
    if (!sourceCanvas) return;
    setAiError(null);
    pushUndoState(alphaMask);
    const mask = computeStudioBackdropMask(sourceCanvas, bgSettings.tolerance);
    setAlphaMask(mask);
    setBgSettings((prev) => ({ ...prev, enabled: true, mode: 'studio_color' }));
  };

  const handleWandClick = (nx: number, ny: number) => {
    if (!sourceCanvas) return;
    pushUndoState(alphaMask);
    const next = applyMagicWandErase(sourceCanvas, alphaMask, nx, ny, bgSettings.tolerance);
    setAlphaMask(next);
    setBgSettings((prev) => ({ ...prev, enabled: true, mode: 'wand' }));
  };

  const handleBrushStroke = (nx: number, ny: number, mode: 'erase' | 'restore') => {
    if (!alphaMask) return;
    if (!preStrokeMaskRef.current) {
      preStrokeMaskRef.current = alphaMask;
    }
    const radiusAtSource = Math.max(
      2,
      Math.round((brushSize / 800) * Math.max(alphaMask.width, alphaMask.height))
    );
    setAlphaMask((prev) => (prev ? paintMaskStroke(prev, nx, ny, radiusAtSource, mode) : prev));
    setBgSettings((prev) => ({ ...prev, enabled: true, mode: 'wand' }));
  };

  const handleBrushStrokeEnd = () => {
    if (preStrokeMaskRef.current) {
      pushUndoState(preStrokeMaskRef.current);
      preStrokeMaskRef.current = null;
    }
  };

  const handleUndoMask = () => {
    if (undoStackRef.current.length === 0) return;
    const prev = undoStackRef.current[undoStackRef.current.length - 1];
    undoStackRef.current = undoStackRef.current.slice(0, -1);
    setUndoCount(undoStackRef.current.length);
    setAlphaMask(prev);
    if (!prev) {
      setBgSettings((b) => ({ ...b, enabled: false }));
      setToolMode('pan');
    }
  };

  const handleClearMask = () => {
    pushUndoState(alphaMask);
    setAlphaMask(null);
    setBgSettings((prev) => ({ ...prev, enabled: false }));
    setToolMode('pan');
  };

  // Full-resolution export pipeline (renders up to full 16x target resolution on GPU)
  const handleExport = async (format: ExportFormat, dpi: PrintDpi) => {
    if (!sourceCanvas) return;
    setIsExporting(true);
    // Let UI paint exporting state before heavy GPU dispatch
    await new Promise((r) => setTimeout(r, 40));

    try {
      const fullUpscaled = runGpuUpscale(
        sourceCanvas,
        origDims.w,
        origDims.h,
        upscaleSettings
      );
      const fullMasked = applyMaskAndBackgroundToCanvas(
        fullUpscaled.canvas,
        alphaMask,
        bgSettings
      );
      const fullPrint = renderPrePressCanvas(
        fullMasked,
        { ...printSettings, dpi },
        true
      );
      const { blob, filename } = await exportPrintFile(fullPrint, format, dpi, fileName);

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setExportOpen(false);
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-[#0B0D10] text-slate-100 overflow-x-hidden">
      {/* Top Bar Contract: Strictly 3 zones separated by gap-8 */}
      <header className="h-14 shrink-0 px-6 bg-[#111419] border-b border-white/8 flex items-center justify-between gap-8">
        {/* Zone 1: Single text wordmark */}
        <a
          href="#top"
          onClick={(e) => e.preventDefault()}
          className="text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
        >
          PixelPress
        </a>

        {/* Zone 2: 4 concise single-line nav links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400">
          <button
            type="button"
            onClick={() => setActiveTab('upscale')}
            className={`py-1 border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'upscale'
                ? 'border-sky-400 text-white'
                : 'border-transparent hover:text-slate-100'
            }`}
          >
            {isAr ? 'المكبّر 16x' : '16x Upscaler'}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('background')}
            className={`py-1 border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'background'
                ? 'border-sky-400 text-white'
                : 'border-transparent hover:text-slate-100'
            }`}
          >
            {isAr ? 'إزالة الخلفية' : 'Background Remover'}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('print')}
            className={`py-1 border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'print'
                ? 'border-sky-400 text-white'
                : 'border-transparent hover:text-slate-100'
            }`}
          >
            {isAr ? 'مقاسات الـ DPI' : 'Print Sizing'}
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('print');
              setPrintSettings((p) => ({ ...p, cmykSoftProof: true }));
            }}
            className="py-1 border-b-2 border-transparent hover:text-slate-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {isAr ? 'معاينة CMYK' : 'CMYK Proof'}
          </button>
        </nav>

        {/* Zone 3: 1 Primary Action */}
        <div className="shrink-0">
          <button
            type="button"
            disabled={!sourceCanvas}
            onClick={() => setExportOpen(true)}
            className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-500 disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isAr ? 'تصدير للطباعة' : 'Export Print'}</span>
          </button>
        </div>
      </header>

      {/* Main Pre-Press Studio Workspace */}
      <main className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        <CanvasStage
          lang={lang}
          onToggleLang={() => setLang((l) => (l === 'ar' ? 'en' : 'ar'))}
          originalCanvas={sourceCanvas}
          processedCanvas={finalPreviewCanvas}
          activeSampleId={activeSampleId}
          onSelectSample={handleSelectSample}
          onFileUpload={handleFileUpload}
          onClearImage={handleClearImage}
          uploadError={uploadError}
          compareEnabled={compareEnabled}
          onToggleCompare={() => setCompareEnabled((c) => !c)}
          toolMode={toolMode}
          onChangeToolMode={setToolMode}
          brushSize={brushSize}
          onWandClick={handleWandClick}
          onBrushStroke={handleBrushStroke}
          onBrushStrokeEnd={handleBrushStrokeEnd}
          hasMask={Boolean(alphaMask && bgSettings.enabled)}
          fillMode={bgSettings.fillMode}
          origWidth={origDims.w}
          origHeight={origDims.h}
          targetWidth={fullTargetInfo.width}
          targetHeight={fullTargetInfo.height}
          scale={upscaleSettings.scale}
          effectiveScale={fullTargetInfo.effectiveScale}
          elapsedMs={upscaledPreview?.elapsedMs ?? 0}
          dpi={printSettings.dpi}
          printMetrics={printMetrics}
          isProcessingAi={isProcessingAi}
          aiProgressLabel={aiProgressLabel}
          onOpenExport={() => setExportOpen(true)}
          onQuickExportPng={() => handleExport('png', printSettings.dpi)}
          onQuickCutout={handleRunStudioCutout}
        />

        <InspectorPanel
          lang={lang}
          activeTab={activeTab}
          onChangeTab={setActiveTab}
          upscale={upscaleSettings}
          onChangeUpscale={setUpscaleSettings}
          bg={bgSettings}
          onChangeBg={setBgSettings}
          print={printSettings}
          onChangePrint={setPrintSettings}
          printMetrics={printMetrics}
          targetWidth={fullTargetInfo.width}
          targetHeight={fullTargetInfo.height}
          effectiveScale={fullTargetInfo.effectiveScale}
          hasMask={Boolean(alphaMask && bgSettings.enabled)}
          canUndoMask={undoCount > 0}
          isProcessingAi={isProcessingAi}
          aiError={aiError}
          onRunAiCutout={handleRunAiCutout}
          onRunStudioCutout={handleRunStudioCutout}
          onClearMask={handleClearMask}
          onUndoMask={handleUndoMask}
          toolMode={toolMode}
          onChangeToolMode={setToolMode}
          brushSize={brushSize}
          onChangeBrushSize={setBrushSize}
        />
      </main>

      <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        lang={lang}
        targetWidth={fullTargetInfo.width}
        targetHeight={fullTargetInfo.height}
        effectiveScale={fullTargetInfo.effectiveScale}
        clampedToLimit={fullTargetInfo.clamped}
        printSettings={printSettings}
        hasTransparency={Boolean(alphaMask && bgSettings.enabled && bgSettings.fillMode === 'transparent')}
        isExporting={isExporting}
        onExport={handleExport}
      />
    </div>
  );
}
