import type { SampleAsset } from '../types/studio';

export const SAMPLE_ASSETS: SampleAsset[] = [
  {
    id: 'perfume',
    titleAr: 'منتج تجاري',
    titleEn: 'Product Shot',
    subtitleAr: 'زجاجة عطر — مثالية لعزل الخلفية والتكبير',
    subtitleEn: 'Perfume bottle — ideal for cutout & upscale',
    src: '/src/assets/images/sample_perfume_product_1796566484742.jpg',
    recommendedProfile: 'photo',
  },
  {
    id: 'tiger',
    titleAr: 'جرافيك DTF',
    titleEn: 'DTF Artwork',
    subtitleAr: 'رسم تيشيرت — مثالي للطباعة 16x وإزالة الخلفية',
    subtitleEn: 'Apparel print — sharp ink lines & cutout',
    src: '/src/assets/images/sample_streetwear_tiger_1796566485251.jpg',
    recommendedProfile: 'illustration',
  },
  {
    id: 'portrait',
    titleAr: 'بورتريه استوديو',
    titleEn: 'Studio Portrait',
    subtitleAr: 'صورة فوتوغرافية — لمعايرة الـ CMYK والعزل الذكي',
    subtitleEn: 'Editorial portrait — AI cutout & CMYK proof',
    src: '/src/assets/images/sample_editorial_portrait_1796566485681.jpg',
    recommendedProfile: 'photo',
  },
];
