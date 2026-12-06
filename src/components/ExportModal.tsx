import React, { useState } from 'react';
import { Download, FileImage, FileText, X } from 'lucide-react';
import type { ExportFormat, PrintDpi, PrintSettings } from '../types/studio';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  lang: 'ar' | 'en';
  targetWidth: number;
  targetHeight: number;
  effectiveScale: number;
  clampedToLimit: boolean;
  printSettings: PrintSettings;
  hasTransparency: boolean;
  isExporting: boolean;
  onExport: (format: ExportFormat, dpi: PrintDpi) => Promise<void>;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  onClose,
  lang,
  targetWidth,
  targetHeight,
  effectiveScale,
  clampedToLimit,
  printSettings,
  hasTransparency,
  isExporting,
  onExport,
}) => {
  const [format, setFormat] = useState<ExportFormat>(hasTransparency ? 'png' : 'png');
  const [dpi, setDpi] = useState<PrintDpi>(printSettings.dpi);

  if (!open) return null;

  const isAr = lang === 'ar';
  const widthCm = ((targetWidth / dpi) * 2.54).toFixed(1);
  const heightCm = ((targetHeight / dpi) * 2.54).toFixed(1);

  const formats: { id: ExportFormat; title: string; desc: string; icon: React.ReactNode }[] = [
    {
      id: 'png',
      title: isAr ? 'PNG شفاف بدون فقدان جودة' : 'Lossless PNG (Alpha)',
      desc: isAr
        ? 'الأفضل لطباعة الـ DTF والاستيكر والخلفيات الشفافة مع حقن دقة الطباعة pHYs'
        : 'Best for DTF, stickers, and transparent cutouts with embedded DPI metadata',
      icon: <FileImage className="w-5 h-5 text-sky-400" />,
    },
    {
      id: 'jpeg',
      title: isAr ? 'JPEG فائق الجودة (300 DPI)' : 'High-Quality Print JPEG',
      desc: isAr
        ? 'حجم أصغر للبوسترات والصور الفوتوغرافية مع بيانات أبعاد الطباعة JFIF'
        : 'Compact photographic print file with embedded JFIF physical DPI header',
      icon: <FileImage className="w-5 h-5 text-amber-400" />,
    },
    {
      id: 'pdf',
      title: isAr ? 'PDF جاهز للمطبعة (Trim + Bleed)' : 'Print-Ready PDF',
      desc: isAr
        ? 'ملف PDF بمقاس فيزيائي حقيقي بالسنتيمتر وعلامات القص والـ Bleed'
        : 'Vector-framed PDF with exact physical MediaBox/TrimBox and bleed marks',
      icon: <FileText className="w-5 h-5 text-emerald-400" />,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg bg-[#13161C] border border-white/10 rounded-xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/8">
          <h2 className="text-base font-semibold text-slate-100">
            {isAr ? 'تصدير الملف النهائي للطباعة' : 'Export Print-Ready File'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-white/5 transition-colors cursor-pointer"
            aria-label={isAr ? 'إغلاق' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Summary Dimensions */}
          <div className="grid grid-cols-3 gap-3 bg-[#0B0D10] border border-white/8 rounded-lg p-3.5 text-center">
            <div>
              <div className="text-xs text-slate-400 mb-1">
                {isAr ? 'الدقة النهائية' : 'Final Pixels'}
              </div>
              <div className="text-sm font-mono font-semibold text-slate-100 tabular-nums" dir="ltr">
                {targetWidth} × {targetHeight}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-400 mb-1">
                {isAr ? 'مقاس الطباعة' : 'Print Size'}
              </div>
              <div className="text-sm font-mono font-semibold text-sky-400 tabular-nums" dir="ltr">
                {widthCm} × {heightCm} cm
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-400 mb-1">
                {isAr ? 'التكبير الفعلي' : 'Upscale'}
              </div>
              <div className="text-sm font-mono font-semibold text-emerald-400 tabular-nums" dir="ltr">
                {effectiveScale}x
              </div>
            </div>
          </div>

          {clampedToLimit && (
            <p className="text-xs text-amber-400 bg-amber-500/10 border border-amber-500/20 rounded-lg px-3 py-2">
              {isAr
                ? 'تم ضبط الحد الأقصى للأبعاد تلقائياً ليتوافق مع ذاكرة المتصفح دون فقدان السرعة.'
                : 'Output dimensions clamped safely to browser GPU memory limit.'}
            </p>
          )}

          {/* DPI selector */}
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-2">
              {isAr ? 'دقة الطباعة المضمّنة في الملف (DPI)' : 'Embedded Print DPI'}
            </label>
            <div className="grid grid-cols-3 gap-2">
              {([300, 150, 72] as PrintDpi[]).map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setDpi(val)}
                  className={`py-2 px-3 rounded-lg border text-xs font-mono font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    dpi === val
                      ? 'bg-sky-500/15 border-sky-400 text-sky-300'
                      : 'bg-[#181C24] border-white/8 text-slate-300 hover:border-white/20'
                  }`}
                >
                  {val} DPI
                </button>
              ))}
            </div>
          </div>

          {/* Format options */}
          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-300 mb-1">
              {isAr ? 'صيغة التصدير' : 'Output Format'}
            </label>
            {formats.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFormat(f.id)}
                className={`w-full flex items-start gap-3 p-3 rounded-lg border text-start transition-colors cursor-pointer ${
                  format === f.id
                    ? 'bg-sky-500/10 border-sky-400/70'
                    : 'bg-[#181C24] border-white/8 hover:border-white/20'
                }`}
              >
                <div className="mt-0.5 shrink-0">{f.icon}</div>
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-100">{f.title}</div>
                  <div className="text-xs text-slate-400 mt-0.5 leading-relaxed">{f.desc}</div>
                </div>
              </button>
            ))}
          </div>

          {format !== 'png' && hasTransparency && (
            <p className="text-xs text-slate-400">
              {isAr
                ? 'ملاحظة: صيغ JPEG و PDF تدمج الخلفية الشفافة على ورق أبيض. اختر PNG للحفاظ على الشفافية للـ DTF.'
                : 'Note: JPEG and PDF flatten transparency onto white paper. Use PNG to preserve alpha.'}
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 px-6 py-4 bg-[#0F1217] border-t border-white/8">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-300 hover:text-white rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            {isAr ? 'إلغاء' : 'Cancel'}
          </button>
          <button
            type="button"
            disabled={isExporting}
            onClick={() => onExport(format, dpi)}
            className="flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-500 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            {isExporting
              ? isAr
                ? 'جاري المعالجة بدقة كاملة...'
                : 'Rendering full resolution...'
              : isAr
                ? 'تحميل ملف الطباعة الآن'
                : 'Download Print File'}
          </button>
        </div>
      </div>
    </div>
  );
};
