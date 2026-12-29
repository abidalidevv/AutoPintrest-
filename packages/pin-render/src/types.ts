export interface TemplateStyle {
  id: string;
  name: string;
  family: string;
  description: string;
  aspectRatio: '2:3';
  width: 1000;
  height: 1500;
  backgroundColor: string;
  textColor: string;
  accentColor: string;
  fontFamily: string;
}

export interface RenderPinInput {
  templateId?: string;
  headline: string;
  subtitle?: string;
  domain: string;
  imageUrl?: string;
  imageBuffer?: Buffer;
  secondaryImageUrls?: string[];
  secondaryImageBuffers?: Buffer[];
  beforeAfterEvidence?: boolean;
  comparisonLabels?: [string, string];
  steps?: string[];
  stripCaptions?: string[];
  cropPosition?: 'attention' | 'entropy' | 'center' | 'top';
  brandName?: string;
  brandColors?: string[];
  brandAccentColor?: string;
  brandFontSans?: string;
  brandFontSerif?: string;
  brandLogoUrl?: string;
  format?: 'png' | 'jpeg' | 'svg';
  quality?: number;
}

export interface RenderResult {
  svg: string;
  pngBuffer?: Buffer;
  width: number;
  height: number;
  mimeType: 'image/svg+xml' | 'image/png' | 'image/jpeg';
}
