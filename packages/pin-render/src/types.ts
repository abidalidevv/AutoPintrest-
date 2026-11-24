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
  brandName?: string;
  brandColors?: string[];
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
