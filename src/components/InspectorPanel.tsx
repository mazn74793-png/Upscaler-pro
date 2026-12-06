import React from 'react';
import {
  CheckCircle2,
  Cpu,
  FlipHorizontal2,
  Layers,
  Printer,
  RotateCcw,
  Scissors,
  SlidersHorizontal,
  Undo2,
  Wand2,
} from 'lucide-react';
import { PRINT_PRESETS, type PrintMetrics } from '../engines/printEngine';
import type {
  BackgroundFillMode,
  BackgroundSettings,
  PrintDpi,
  PrintSettings,
  StudioTab,
  UpscaleFactor,
  UpscaleProfile,
  UpscaleSettings,
} from '../types/studio';
import type { CanvasToolMode } from './CanvasStage';

interface InspectorPanelProps {
  lang: 'ar' | 'en';
  activeTab: StudioTab;
  onChangeTab: (tab: StudioTab) => void;
  upscale: UpscaleSettings;
  onChangeUpscale: (next: UpscaleSettings) => void;
  bg: BackgroundSettings;
  onChangeBg: (next: BackgroundSettings) => void;
  print: PrintSettings;
  onChangePrint: (next: PrintSettings) => void;
  printMetrics: PrintMetrics;
  targetWidth: number;
  targetHeight: number;
  effectiveScale: number;
  hasMask: boolean;
  canUndoMask: boolean;
  isProcessingAi: boolean;
  aiError: string | null;
  onRunAiCutout: () => void;
  onRunStudioCutout: () => void;
  onClearMask: () => void;
  onUndoMask: () => void;
  toolMode: CanvasToolMode;
  onChangeToolMode: (mode: CanvasToolMode) => void;
  brushSize: number;
  onChangeBrushSize: (size: number) => void;
}

const SCALE_OPTIONS: UpscaleFactor[] = [1, 2, 4, 8, 12, 16];

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  lang,
  activeTab,
  onChangeTab,
  upscale,
  onChangeUpscale,
  bg,
  onChangeBg,
  print,
  onChangePrint,
  printMetrics,
  targetWidth,
  targetHeight,
  effectiveScale,
  hasMask,
  canUndoMask,
  isProcessingAi,
  aiError,
  onRunAiCutout,
  onRunStudioCutout,
  onClearMask,
  onUndoMask,
  toolMode,
  onChangeToolMode,
  brushSize,
  onChangeBrushSize,
}) => {
  const isAr = lang === 'ar';

  const tabs: { id: StudioTab; label: string; icon: React.ReactNode }[] = [
    {
      id: 'upscale',
      label: isAr ? 'التكبير 16x' : '16x Upscale',
      icon: <Cpu className="w-4 h-4" />,
    },
    {
      id: 'background',
      label: isAr ? 'إزالة الخلفية' : 'Cutout',
      icon: <Scissors className="w-4 h-4" />,
    },
    {
      id: 'print',
      label: isAr ? 'تجهيز الطباعة' : 'Print Prep',
      icon: <Printer className="w-4 h-4" />,
    },
  ];

  const fillModes: { id: BackgroundFillMode; labelAr: string; labelEn: string; swatch: string }[] = [
    { id: 'transparent', labelAr: 'شفاف', labelEn: 'Alpha', swatch: 'alpha-checkerboard' },
    { id: 'white', labelAr: 'أبيض', labelEn: 'White', swatch: 'bg-white' },
    { id: 'black', labelAr: 'أسود', labelEn: 'Black', swatch: 'bg-black' },
    { id: 'garment_dark', labelAr: 'تيشيرت غامق', labelEn: 'Dark Tee', swatch: 'bg-zinc-900' },
    { id: 'garment_light', labelAr: 'تيشيرت فاتح', labelEn: 'Light Tee', swatch: 'bg-stone-100' },
    { id: 'custom', labelAr: 'لون مخصص', labelEn: 'Custom', swatch: '' },
  ];

  return (
    <aside className="w-full lg:w-[360px] shrink-0 bg-[#13161C] border-t lg:border-t-0 lg:border-s border-white/8 flex flex-col max-h-[55vh] lg:max-h-none overflow-hidden">
      {/* Studio Tab Bar */}
      <div className="grid grid-cols-3 border-b border-white/8 bg-[#0F1217]">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => onChangeTab(t.id)}
            className={`flex items-center justify-center gap-1.5 py-3 px-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === t.id
                ? 'border-sky-400 text-white bg-[#13161C]'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* Scrollable Inspector Controls */}
      <div className="flex-1 overflow-y-auto studio-scroll p-5 space-y-6">
        {activeTab === 'upscale' && (
          <>
            {/* Scale factor */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-200">
                  {isAr ? 'معامل رفع الجودة (حتى 16 ضعف)' : 'Upscale Multiplier (Up to 16x)'}
                </label>
                <span className="text-xs font-mono text-sky-400 tabular-nums">
                  {effectiveScale}x
                </span>
              </div>
              <div className="grid grid-cols-6 gap-1.5" dir="ltr">
                {SCALE_OPTIONS.map((factor) => (
                  <button
                    key={factor}
                    type="button"
                    onClick={() => onChangeUpscale({ ...upscale, scale: factor })}
                    className={`py-2 rounded-lg text-xs font-mono font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                      upscale.scale === factor
                        ? 'bg-sky-500/20 border-sky-400 text-sky-300'
                        : 'bg-[#181C24] border-white/8 text-slate-300 hover:border-white/20'
                    }`}
                  >
                    {factor}x
                  </button>
                ))}
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                {isAr
                  ? 'يعالج عبر معالج الرسوميات GPU بتمرير متعدد المراحل للحصول على حواف حادة بدون تكسير وبسرعة فائقة.'
                  : 'Multi-octave GPU Catmull-Rom + CAS sharpening delivers crisp print edges in milliseconds.'}
              </p>
            </div>

            <div className="h-px bg-white/8" />

            {/* Print Content Profile */}
            <div className="space-y-2.5">
              <label className="block text-xs font-semibold text-slate-200">
                {isAr ? 'نوع التصميم (تحسين المعالجة)' : 'Content Optimization Profile'}
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'photo', ar: 'فوتوغرافيا', en: 'Photo' },
                    { id: 'illustration', ar: 'رسوم ولوجو', en: 'Artwork' },
                    { id: 'text', ar: 'نصوص حادة', en: 'Line Art' },
                  ] as { id: UpscaleProfile; ar: string; en: string }[]
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onChangeUpscale({ ...upscale, profile: p.id })}
                    className={`py-2 px-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                      upscale.profile === p.id
                        ? 'bg-sky-500/15 border-sky-400 text-sky-300'
                        : 'bg-[#181C24] border-white/8 text-slate-300 hover:border-white/20'
                    }`}
                  >
                    {isAr ? p.ar : p.en}
                  </button>
                ))}
              </div>
            </div>

            <div className="h-px bg-white/8" />

            {/* Precision tuning sliders */}
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300 font-medium">
                    {isAr ? 'حدة الحواف للطباعة' : 'Edge Sharpness (CAS)'}
                  </span>
                  <span className="font-mono text-slate-400 tabular-nums">{upscale.sharpness}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={upscale.sharpness}
                  onChange={(e) =>
                    onChangeUpscale({ ...upscale, sharpness: Number(e.target.value) })
                  }
                  className="studio-slider"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300 font-medium">
                    {isAr ? 'تنعيم التشويش وضغط JPEG' : 'De-Noise & De-Block'}
                  </span>
                  <span className="font-mono text-slate-400 tabular-nums">{upscale.denoise}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={upscale.denoise}
                  onChange={(e) =>
                    onChangeUpscale({ ...upscale, denoise: Number(e.target.value) })
                  }
                  className="studio-slider"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300 font-medium">
                    {isAr ? 'إبراز التفاصيل الدقيقة' : 'Micro-Detail Recovery'}
                  </span>
                  <span className="font-mono text-slate-400 tabular-nums">
                    {upscale.detailBoost}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={upscale.detailBoost}
                  onChange={(e) =>
                    onChangeUpscale({ ...upscale, detailBoost: Number(e.target.value) })
                  }
                  className="studio-slider"
                />
              </div>
            </div>

            <div className="h-px bg-white/8" />

            {/* Target resolution summary */}
            <div className="bg-[#0B0D10] border border-white/8 rounded-lg p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between text-slate-400">
                <span>{isAr ? 'دقة المخرج المستهدفة' : 'Target Output Pixels'}</span>
                <span className="font-mono text-slate-100 tabular-nums" dir="ltr">
                  {targetWidth} × {targetHeight} px
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-400">
                <span>{isAr ? 'أكبر مقاس طباعة @ 300 DPI' : 'Max Print @ 300 DPI'}</span>
                <span className="font-mono text-sky-400 tabular-nums" dir="ltr">
                  {((targetWidth / 300) * 2.54).toFixed(1)} ×{' '}
                  {((targetHeight / 300) * 2.54).toFixed(1)} cm
                </span>
              </div>
            </div>
          </>
        )}

        {activeTab === 'background' && (
          <>
            {/* One-click cutout actions */}
            <div className="space-y-2.5">
              <label className="block text-xs font-semibold text-slate-200">
                {isAr ? 'أدوات إزالة الخلفية' : 'Background Removal Engines'}
              </label>

              <button
                type="button"
                disabled={isProcessingAi}
                onClick={onRunAiCutout}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <Scissors className="w-4 h-4" />
                <span>
                  {isAr
                    ? 'عزل ذكي بالذكاء الاصطناعي (للأشخاص والمنتجات)'
                    : 'AI Smart Subject Cutout'}
                </span>
              </button>

              <button
                type="button"
                onClick={onRunStudioCutout}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#1C212B] hover:bg-[#252B37] border border-white/10 text-slate-100 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <Wand2 className="w-4 h-4 text-sky-400" />
                <span>
                  {isAr
                    ? 'إزالة فورية لخلفية موحدة / بيضاء (<30ms)'
                    : 'Instant Solid/Studio Backdrop Cutout'}
                </span>
              </button>

              {aiError && (
                <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-lg px-3 py-2 leading-relaxed">
                  {aiError}
                </p>
              )}

              {hasMask && (
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={!canUndoMask}
                    onClick={onUndoMask}
                    className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#181C24] border border-white/8 text-xs text-slate-200 hover:border-white/20 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                    <span>{isAr ? 'تراجع' : 'Undo'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onClearMask}
                    className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#181C24] border border-white/8 text-xs text-rose-300 hover:border-rose-400/40 cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{isAr ? 'إرجاع الخلفية' : 'Restore Original'}</span>
                  </button>
                </div>
              )}
            </div>

            <div className="h-px bg-white/8" />

            {/* Interactive Magic Wand & Brush Settings */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-200">
                  {isAr ? 'أدوات التنظيف اليدوي على الصورة' : 'Manual Canvas Refinement'}
                </label>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => onChangeToolMode(toolMode === 'wand' ? 'pan' : 'wand')}
                  className={`py-2 px-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                    toolMode === 'wand'
                      ? 'bg-sky-500/20 border-sky-400 text-sky-300'
                      : 'bg-[#181C24] border-white/8 text-slate-300 hover:border-white/20'
                  }`}
                >
                  {isAr ? 'عصا سحرية' : 'Magic Wand'}
                </button>
                <button
                  type="button"
                  disabled={!hasMask}
                  onClick={() => onChangeToolMode(toolMode === 'erase' ? 'pan' : 'erase')}
                  className={`py-2 px-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap disabled:opacity-40 ${
                    toolMode === 'erase'
                      ? 'bg-rose-500/20 border-rose-400 text-rose-300'
                      : 'bg-[#181C24] border-white/8 text-slate-300 hover:border-white/20'
                  }`}
                >
                  {isAr ? 'فرشاة مسح' : 'Erase Brush'}
                </button>
                <button
                  type="button"
                  disabled={!hasMask}
                  onClick={() => onChangeToolMode(toolMode === 'restore' ? 'pan' : 'restore')}
                  className={`py-2 px-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap disabled:opacity-40 ${
                    toolMode === 'restore'
                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                      : 'bg-[#181C24] border-white/8 text-slate-300 hover:border-white/20'
                  }`}
                >
                  {isAr ? 'فرشاة استرجاع' : 'Restore Brush'}
                </button>
              </div>
              <p className="text-xs text-slate-400">
                {isAr
                  ? 'اختر العصا السحرية واضغط على أي فراغ أبيض داخل الحروف أو الرسمة لتفريغه فوراً.'
                  : 'Use Magic Wand to click enclosed white gaps inside letters or artwork.'}
              </p>

              {(toolMode === 'erase' || toolMode === 'restore') && (
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300">{isAr ? 'حجم الفرشاة' : 'Brush Size'}</span>
                    <span className="font-mono text-slate-400 tabular-nums">{brushSize} px</span>
                  </div>
                  <input
                    type="range"
                    min={6}
                    max={120}
                    value={brushSize}
                    onChange={(e) => onChangeBrushSize(Number(e.target.value))}
                    className="studio-slider"
                  />
                </div>
              )}
            </div>

            <div className="h-px bg-white/8" />

            {/* Edge Matting Sliders */}
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300 font-medium">
                    {isAr ? 'حساسية اللون (للخلفية والعصا)' : 'Color Tolerance'}
                  </span>
                  <span className="font-mono text-slate-400 tabular-nums">{bg.tolerance}%</span>
                </div>
                <input
                  type="range"
                  min={2}
                  max={95}
                  value={bg.tolerance}
                  onChange={(e) => onChangeBg({ ...bg, tolerance: Number(e.target.value) })}
                  className="studio-slider"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300 font-medium">
                    {isAr ? 'تقليص الحواف لإزالة الهالة (DTF Choke)' : 'Edge Choke / Shrink'}
                  </span>
                  <span className="font-mono text-slate-400 tabular-nums" dir="ltr">
                    {bg.edgeChoke > 0 ? `+${bg.edgeChoke}` : bg.edgeChoke} px
                  </span>
                </div>
                <input
                  type="range"
                  min={-6}
                  max={6}
                  step={1}
                  value={bg.edgeChoke}
                  onChange={(e) => onChangeBg({ ...bg, edgeChoke: Number(e.target.value) })}
                  className="studio-slider"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300 font-medium">
                    {isAr ? 'تنعيم الحواف' : 'Edge Feather'}
                  </span>
                  <span className="font-mono text-slate-400 tabular-nums">{bg.edgeFeather}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={16}
                  value={bg.edgeFeather}
                  onChange={(e) => onChangeBg({ ...bg, edgeFeather: Number(e.target.value) })}
                  className="studio-slider"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300 font-medium">
                    {isAr ? 'تنظيف لون الحواف (Spill Removal)' : 'Halo Spill Removal'}
                  </span>
                  <span className="font-mono text-slate-400 tabular-nums">{bg.spillRemoval}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={bg.spillRemoval}
                  onChange={(e) => onChangeBg({ ...bg, spillRemoval: Number(e.target.value) })}
                  className="studio-slider"
                />
              </div>
            </div>

            <div className="h-px bg-white/8" />

            {/* Fill / Garment Mockup Backdrop */}
            <div className="space-y-2.5">
              <label className="block text-xs font-semibold text-slate-200">
                {isAr ? 'معاينة وتعبئة الخلفية' : 'Background Fill / Garment Preview'}
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {fillModes.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onChangeBg({ ...bg, fillMode: m.id })}
                    className={`flex items-center gap-2 py-2 px-2.5 rounded-lg border text-xs transition-colors cursor-pointer whitespace-nowrap ${
                      bg.fillMode === m.id
                        ? 'bg-sky-500/15 border-sky-400 text-sky-200'
                        : 'bg-[#181C24] border-white/8 text-slate-300 hover:border-white/20'
                    }`}
                  >
                    {m.id === 'custom' ? (
                      <span
                        className="w-3.5 h-3.5 rounded-sm border border-white/20 shrink-0"
                        style={{ backgroundColor: bg.customFillColor }}
                      />
                    ) : (
                      <span
                        className={`w-3.5 h-3.5 rounded-sm border border-white/20 shrink-0 ${m.swatch}`}
                      />
                    )}
                    <span className="truncate">{isAr ? m.labelAr : m.labelEn}</span>
                  </button>
                ))}
              </div>
              {bg.fillMode === 'custom' && (
                <div className="flex items-center justify-between pt-1">
                  <span className="text-xs text-slate-400">
                    {isAr ? 'اختر لون الخلفية' : 'Pick Custom Color'}
                  </span>
                  <input
                    type="color"
                    value={bg.customFillColor}
                    onChange={(e) => onChangeBg({ ...bg, customFillColor: e.target.value })}
                    className="w-10 h-7 bg-transparent border border-white/15 rounded cursor-pointer"
                  />
                </div>
              )}
            </div>
          </>
        )}

        {activeTab === 'print' && (
          <>
            {/* Print Size Preset & DPI */}
            <div className="space-y-3">
              <label className="block text-xs font-semibold text-slate-200">
                {isAr ? 'مقاس الطباعة المستهدف وحساب الـ DPI' : 'Target Print Size & DPI Check'}
              </label>

              <select
                value={print.presetId}
                onChange={(e) => onChangePrint({ ...print, presetId: e.target.value })}
                className="w-full bg-[#181C24] border border-white/10 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-sky-400"
              >
                {PRINT_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {isAr ? p.labelAr : p.labelEn}
                    {p.widthCm > 0 ? ` (${p.widthCm} × ${p.heightCm} cm)` : ''}
                  </option>
                ))}
              </select>

              <div className="grid grid-cols-3 gap-1.5" dir="ltr">
                {([300, 150, 72] as PrintDpi[]).map((dpiVal) => (
                  <button
                    key={dpiVal}
                    type="button"
                    onClick={() => onChangePrint({ ...print, dpi: dpiVal })}
                    className={`py-2 rounded-lg text-xs font-mono font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                      print.dpi === dpiVal
                        ? 'bg-sky-500/20 border-sky-400 text-sky-300'
                        : 'bg-[#181C24] border-white/8 text-slate-300 hover:border-white/20'
                    }`}
                  >
                    {dpiVal} DPI
                  </button>
                ))}
              </div>

              {/* Readiness card */}
              <div className="bg-[#0B0D10] border border-white/8 rounded-lg p-3.5 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">
                    {isAr ? 'الدقة الفعلية على المقاس' : 'Effective Print DPI'}
                  </span>
                  <span
                    className={`font-mono font-semibold tabular-nums ${
                      printMetrics.status === 'optimal'
                        ? 'text-emerald-400'
                        : printMetrics.status === 'good'
                          ? 'text-amber-400'
                          : 'text-rose-400'
                    }`}
                  >
                    {printMetrics.effectiveDpiForPreset} DPI
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-400">
                  <span>{isAr ? 'الأبعاد بالسنتيمتر' : 'Physical Size'}</span>
                  <span className="font-mono text-slate-100 tabular-nums" dir="ltr">
                    {printMetrics.widthCm.toFixed(1)} × {printMetrics.heightCm.toFixed(1)} cm
                  </span>
                </div>
              </div>
            </div>

            <div className="h-px bg-white/8" />

            {/* Pre-Press Proofing & DTF Tools */}
            <div className="space-y-2.5">
              <label className="block text-xs font-semibold text-slate-200">
                {isAr ? 'فحص الألوان والطباعة (Pre-Press)' : 'Pre-Press Proofing & Transfer'}
              </label>

              <button
                type="button"
                onClick={() => onChangePrint({ ...print, cmykSoftProof: !print.cmykSoftProof })}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                  print.cmykSoftProof
                    ? 'bg-sky-500/15 border-sky-400/70 text-sky-200'
                    : 'bg-[#181C24] border-white/8 text-slate-300 hover:border-white/20'
                }`}
              >
                <span className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-sky-400" />
                  <span>{isAr ? 'محاكاة ألوان المطبعة (CMYK Proof)' : 'CMYK Soft-Proof'}</span>
                </span>
                <CheckCircle2
                  className={`w-4 h-4 ${print.cmykSoftProof ? 'text-sky-400' : 'text-slate-600'}`}
                />
              </button>

              <button
                type="button"
                onClick={() => onChangePrint({ ...print, gamutWarning: !print.gamutWarning })}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                  print.gamutWarning
                    ? 'bg-fuchsia-500/15 border-fuchsia-400/70 text-fuchsia-200'
                    : 'bg-[#181C24] border-white/8 text-slate-300 hover:border-white/20'
                }`}
              >
                <span className="flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-fuchsia-400" />
                  <span>
                    {isAr ? 'كشف الألوان الخارجة عن نطاق CMYK' : 'Out-of-Gamut Warning'}
                  </span>
                </span>
                <CheckCircle2
                  className={`w-4 h-4 ${print.gamutWarning ? 'text-fuchsia-400' : 'text-slate-600'}`}
                />
              </button>

              <button
                type="button"
                onClick={() =>
                  onChangePrint({ ...print, underbasePreview: !print.underbasePreview })
                }
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                  print.underbasePreview
                    ? 'bg-cyan-500/15 border-cyan-400/70 text-cyan-200'
                    : 'bg-[#181C24] border-white/8 text-slate-300 hover:border-white/20'
                }`}
              >
                <span className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-cyan-400" />
                  <span>
                    {isAr ? 'معاينة طبقة الحبر الأبيض (DTF Underbase)' : 'DTF White Ink Mask'}
                  </span>
                </span>
                <CheckCircle2
                  className={`w-4 h-4 ${print.underbasePreview ? 'text-cyan-400' : 'text-slate-600'}`}
                />
              </button>

              <button
                type="button"
                onClick={() =>
                  onChangePrint({ ...print, mirrorHorizontal: !print.mirrorHorizontal })
                }
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                  print.mirrorHorizontal
                    ? 'bg-sky-500/15 border-sky-400/70 text-sky-200'
                    : 'bg-[#181C24] border-white/8 text-slate-300 hover:border-white/20'
                }`}
              >
                <span className="flex items-center gap-2">
                  <FlipHorizontal2 className="w-4 h-4 text-sky-400" />
                  <span>
                    {isAr ? 'عكس أفقي (للكبس الحراري والسبليميشن)' : 'Mirror Flip (Sublimation)'}
                  </span>
                </span>
                <CheckCircle2
                  className={`w-4 h-4 ${print.mirrorHorizontal ? 'text-sky-400' : 'text-slate-600'}`}
                />
              </button>
            </div>

            <div className="h-px bg-white/8" />

            {/* Bleed & Crop Marks */}
            <div className="space-y-3">
              <label className="block text-xs font-semibold text-slate-200">
                {isAr ? 'هامش القص والـ Bleed للمطبعة' : 'Print Bleed & Trim Crop Marks'}
              </label>
              <div className="grid grid-cols-3 gap-1.5" dir="ltr">
                {([0, 3, 5] as const).map((mm) => (
                  <button
                    key={mm}
                    type="button"
                    onClick={() => onChangePrint({ ...print, bleedMm: mm })}
                    className={`py-2 rounded-lg text-xs font-mono font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                      print.bleedMm === mm
                        ? 'bg-sky-500/20 border-sky-400 text-sky-300'
                        : 'bg-[#181C24] border-white/8 text-slate-300 hover:border-white/20'
                    }`}
                  >
                    {mm === 0 ? (isAr ? 'بدون' : 'No Bleed') : `+${mm} mm`}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => onChangePrint({ ...print, cropMarks: !print.cropMarks })}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                  print.cropMarks
                    ? 'bg-sky-500/15 border-sky-400/70 text-sky-200'
                    : 'bg-[#181C24] border-white/8 text-slate-300 hover:border-white/20'
                }`}
              >
                <span>{isAr ? 'إضافة علامات القص (Crop Marks)' : 'Include Trim Crop Marks'}</span>
                <CheckCircle2
                  className={`w-4 h-4 ${print.cropMarks ? 'text-sky-400' : 'text-slate-600'}`}
                />
              </button>
            </div>

            <div className="h-px bg-white/8" />

            {/* Print Tone Adjustments */}
            <div className="space-y-3.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-200">
                  {isAr ? 'معايرة الإضاءة والألوان للطباعة' : 'Print Tone Calibration'}
                </label>
                <button
                  type="button"
                  onClick={() =>
                    onChangePrint({ ...print, brightness: 0, contrast: 0, saturation: 0 })
                  }
                  className="text-xs text-slate-400 hover:text-white cursor-pointer"
                >
                  {isAr ? 'إعادة ضبط' : 'Reset'}
                </button>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-300">{isAr ? 'الإضاءة' : 'Brightness'}</span>
                  <span className="font-mono text-slate-400 tabular-nums" dir="ltr">
                    {print.brightness > 0 ? `+${print.brightness}` : print.brightness}
                  </span>
                </div>
                <input
                  type="range"
                  min={-40}
                  max={40}
                  value={print.brightness}
                  onChange={(e) =>
                    onChangePrint({ ...print, brightness: Number(e.target.value) })
                  }
                  className="studio-slider"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-300">{isAr ? 'التباين' : 'Contrast'}</span>
                  <span className="font-mono text-slate-400 tabular-nums" dir="ltr">
                    {print.contrast > 0 ? `+${print.contrast}` : print.contrast}
                  </span>
                </div>
                <input
                  type="range"
                  min={-40}
                  max={40}
                  value={print.contrast}
                  onChange={(e) => onChangePrint({ ...print, contrast: Number(e.target.value) })}
                  className="studio-slider"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-300">{isAr ? 'تشبع الألوان' : 'Saturation'}</span>
                  <span className="font-mono text-slate-400 tabular-nums" dir="ltr">
                    {print.saturation > 0 ? `+${print.saturation}` : print.saturation}
                  </span>
                </div>
                <input
                  type="range"
                  min={-50}
                  max={50}
                  value={print.saturation}
                  onChange={(e) =>
                    onChangePrint({ ...print, saturation: Number(e.target.value) })
                  }
                  className="studio-slider"
                />
              </div>
            </div>
          </>
        )}
      </div>
    </aside>
  );
};
