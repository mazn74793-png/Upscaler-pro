export type UpscaleFactor = 1 | 2 | 4 | 8 | 12 | 16;

export type UpscaleProfile = 'photo' | 'illustration' | 'text';

export type StudioTab = 'upscale' | 'background' | 'print';

export type BackgroundFillMode =
  | 'transparent'
  | 'white'
  | 'black'
  | 'custom'
  | 'garment_dark'
  | 'garment_light';

export type PrintDpi = 300 | 150 | 72;

export type ExportFormat = 'png' | 'jpeg' | 'pdf';

export interface UpscaleSettings {
  scale: UpscaleFactor;
  profile: UpscaleProfile;
  sharpness: number; // 0 - 100
  denoise: number; // 0 - 100
  detailBoost: number; // 0 - 100
}

export interface BackgroundSettings {
  enabled: boolean;
  mode: 'ai' | 'studio_color' | 'wand';
  tolerance: number; // 1 - 100
  edgeFeather: number; // 0 - 20
  edgeChoke: number; // -10 to +10 (negative shrinks halo for DTF/stickers)
  spillRemoval: number; // 0 - 100
  targetColor: string; // hex color for studio_color mode
  fillMode: BackgroundFillMode;
  customFillColor: string;
}

export interface PrintSettings {
  dpi: PrintDpi;
  presetId: string;
  bleedMm: 0 | 3 | 5;
  cropMarks: boolean;
  mirrorHorizontal: boolean;
  cmykSoftProof: boolean;
  gamutWarning: boolean;
  brightness: number; // -50 to 50
  contrast: number; // -50 to 50
  saturation: number; // -50 to 50
  underbasePreview: boolean;
}

export interface PrintPreset {
  id: string;
  labelAr: string;
  labelEn: string;
  widthCm: number;
  heightCm: number;
  recommendedDpi: PrintDpi;
  category: 'paper' | 'apparel' | 'large' | 'card';
}

export interface SampleAsset {
  id: string;
  titleAr: string;
  titleEn: string;
  subtitleAr: string;
  subtitleEn: string;
  src: string;
  recommendedProfile: UpscaleProfile;
}
