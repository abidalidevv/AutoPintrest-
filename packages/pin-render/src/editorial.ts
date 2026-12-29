import path from 'node:path';
import { existsSync } from 'node:fs';
import sharp from 'sharp';
import type { RenderPinInput } from './types.js';

export const EDITORIAL_LAYOUTS = ['garden-cover', 'garden-arch', 'garden-gallery'] as const;

export const EDITORIAL_FAMILIES = [
  'editorial-cover',
  'arch-frame',
  'gallery-print',
  'frosted-panel',
  'three-photo-mosaic',
  'editorial-cheat-sheet',
  'two-photo-comparison',
  'photo-strip',
] as const;

export type EditorialFamily = (typeof EDITORIAL_FAMILIES)[number];
export type LegacyEditorialLayout = (typeof EDITORIAL_LAYOUTS)[number];
export type AnyEditorialTemplate = EditorialFamily | LegacyEditorialLayout;

export const GARDEN_CRAFTED_BRAND_KIT = {
  primaryColor: '#345553',
  secondaryColor: '#134E4A',
  surfaceColor: '#FBF5E8',
  sageColor: '#D8E2CF',
  accentColor: '#AF5035',
  fontSans: 'Noto Sans',
  fontSerif: 'Noto Serif',
} as const;

const LEGACY_TO_FAMILY: Record<LegacyEditorialLayout, EditorialFamily> = {
  'garden-cover': 'editorial-cover',
  'garden-arch': 'arch-frame',
  'garden-gallery': 'gallery-print',
};

const W = 1000,
  H = 1500;
const cream = '#FBF5E8',
  green = '#134E4A',
  sage = '#D8E2CF',
  terracotta = '#AF5035';
const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const svg = (contents: string, w = W, h = H) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${contents}</svg>`);

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, '');
  const full = clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean;
  if (!/^[0-9a-f]{6}$/i.test(full)) {
    throw new Error(`Invalid hex color: ${hex}`);
  }
  return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)];
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const norm = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * norm[0]! + 0.7152 * norm[1]! + 0.0722 * norm[2]!;
}

/**
 * Computes WCAG 2.1 contrast ratio between two hex colors (1..21).
 */
export function checkContrastRatio(foregroundHex: string, backgroundHex: string): number {
  const l1 = relativeLuminance(parseHexRgb(foregroundHex));
  const l2 = relativeLuminance(parseHexRgb(backgroundHex));
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

/**
 * Resolves a bundled licensed font deterministically with clean Noto Sans fallback.
 */
export function resolveEditorialFont(preference: 'sans' | 'serif' | string = 'sans'): {
  family: string;
  fontfile: string;
  fallbackUsed: boolean;
} {
  const fontsDir = path.resolve(__dirname, '../fonts');
  const wantsSerif = preference === 'serif' || /serif|playfair|georgia|merriweather/i.test(String(preference));
  const primary = wantsSerif
    ? { family: 'Noto Serif', file: path.join(fontsDir, 'NotoSerif-Bold.ttf'), fallbackUsed: false }
    : {
        family: 'Noto Sans',
        file: path.join(fontsDir, 'NotoSans-Bold.ttf'),
        fallbackUsed: preference !== 'sans' && preference !== '' && !/noto\s*sans/i.test(String(preference)),
      };

  if (existsSync(primary.file)) {
    return { family: primary.family, fontfile: primary.file, fallbackUsed: primary.fallbackUsed };
  }
  const sansFallback = path.join(fontsDir, 'NotoSans-Bold.ttf');
  if (existsSync(sansFallback)) {
    return { family: 'Noto Sans', fontfile: sansFallback, fallbackUsed: true };
  }
  throw new Error('Bundled editorial font missing. Check the installation.');
}

function resolveCropStrategy(cropPosition?: RenderPinInput['cropPosition']): number | string {
  switch (cropPosition) {
    case 'entropy':
      return sharp.strategy.entropy;
    case 'center':
      return 'centre';
    case 'top':
      return 'north';
    case 'attention':
    default:
      return sharp.strategy.attention;
  }
}

export function normalizeEditorialFamily(templateId?: string): EditorialFamily | null {
  if (!templateId) return null;
  if ((EDITORIAL_FAMILIES as readonly string[]).includes(templateId)) {
    return templateId as EditorialFamily;
  }
  if (templateId in LEGACY_TO_FAMILY) {
    return LEGACY_TO_FAMILY[templateId as LegacyEditorialLayout];
  }
  return null;
}

/**
 * Selects a compatible layout when required inputs for the requested family are missing,
 * marking `requiresReview: true` so creative review is prompted instead of rendering broken claims.
 */
export function selectCompatibleEditorialLayout(
  requestedLayout: EditorialFamily | LegacyEditorialLayout | string,
  inputs: {
    photoCount: number;
    stepCount?: number;
    beforeAfterEvidence?: boolean;
    preferredLayouts?: string[];
  },
): { layout: EditorialFamily; requiresReview: boolean; reason?: string } {
  const normalized = normalizeEditorialFamily(requestedLayout) ?? 'editorial-cover';
  const stepCount = inputs.stepCount ?? 0;
  const preferredSingle =
    (inputs.preferredLayouts ?? [])
      .map((l) => normalizeEditorialFamily(l))
      .find((l): l is EditorialFamily =>
        Boolean(l && ['editorial-cover', 'arch-frame', 'gallery-print', 'frosted-panel'].includes(l)),
      ) ?? 'editorial-cover';

  if (normalized === 'three-photo-mosaic' && inputs.photoCount < 3) {
    return {
      layout: preferredSingle,
      requiresReview: true,
      reason: `three-photo-mosaic requires 3 distinct photos (found ${inputs.photoCount}); fell back to ${preferredSingle}.`,
    };
  }
  if (normalized === 'two-photo-comparison' && (!inputs.beforeAfterEvidence || inputs.photoCount < 2)) {
    return {
      layout: preferredSingle,
      requiresReview: true,
      reason: 'two-photo-comparison requires documented before/after evidence and 2 distinct photos.',
    };
  }
  if (normalized === 'editorial-cheat-sheet' && (stepCount < 3 || stepCount > 4 || inputs.photoCount < 1)) {
    return {
      layout: preferredSingle,
      requiresReview: true,
      reason: `editorial-cheat-sheet requires 3 to 4 verified article steps (found ${stepCount}).`,
    };
  }
  if (normalized === 'photo-strip' && (inputs.photoCount < 2 || stepCount < 2)) {
    return {
      layout: preferredSingle,
      requiresReview: true,
      reason: 'photo-strip requires at least 2 ordered process photos with captions.',
    };
  }
  return { layout: normalized, requiresReview: false };
}

// Measure actual glyph bounds with the same text engine used to rasterize.
async function label(
  raw: string,
  width: number,
  maxHeight: number,
  maxSize: number,
  minSize: number,
  color: string,
  serif: boolean,
  center: boolean,
  fontPreference?: string,
) {
  const text = raw.normalize('NFC').replace(/\s+/gu, ' ').trim();
  if (!text || text.length > 300 || /[\u0000-\u001f]/u.test(text)) {
    throw Error('Review blank or oversized overlay text.');
  }
  const resolved = resolveEditorialFont(fontPreference || (serif ? 'serif' : 'sans'));
  let low = minSize,
    high = maxSize;
  let best: { input: Buffer; width: number; height: number } | undefined;
  while (low <= high) {
    const size = Math.floor((low + high) / 2);
    const layer = await sharp({
      text: {
        text: '<span foreground="' + color + '">' + xml(text) + '</span>',
        font: resolved.family + ' Bold ' + size,
        fontfile: resolved.fontfile,
        width: width - 6,
        rgba: true,
        align: center ? 'centre' : 'left',
        wrap: 'word-char',
        spacing: Math.round(size * 0.04),
      },
    })
      .png()
      .toBuffer({ resolveWithObject: true });
    if (layer.info.height <= maxHeight && layer.info.width <= width) {
      best = { input: layer.data, width: layer.info.width, height: layer.info.height };
      low = size + 1;
    } else high = size - 1;
  }
  if (!best) throw Error('Shorten the headline to fit the selected design.');
  return best;
}

async function prepareVerifiedCrop(
  source: Buffer,
  w: number,
  h: number,
  bg: string,
  cropStrategy: number | string,
): Promise<Buffer> {
  const sourceImage = sharp(source, { limitInputPixels: 40000000, failOn: 'error' }).rotate();
  const meta = await sourceImage.metadata();
  if (
    !['png', 'jpeg', 'webp', 'avif', 'heif'].includes(meta.format || '') ||
    !meta.width ||
    !meta.height ||
    meta.width < 400 ||
    meta.height < 400 ||
    (meta.pages ?? 1) !== 1
  ) {
    throw Error('Choose a high-resolution still image.');
  }
  const resized = await sourceImage
    .resize(w, h, { fit: 'cover', position: cropStrategy })
    .flatten({ background: bg })
    .png()
    .toBuffer();
  const stats = await sharp(resized).resize(90, 90, { fit: 'fill' }).stats();
  if (stats.channels.every((c) => c.stdev < 6)) {
    throw Error('A blank background cannot be used as the subject.');
  }
  return resized;
}

export async function renderEditorial(
  input: RenderPinInput,
  layoutInput: AnyEditorialTemplate,
  source: Buffer,
  extraPhotos: Buffer[] = [],
  logoBuffer?: Buffer | null,
) {
  const family = normalizeEditorialFamily(layoutInput) ?? 'editorial-cover';
  const domain = new URL(/^https?:\/\//i.test(input.domain) ? input.domain : 'https://' + input.domain).hostname.replace(
    /^www\./i,
    '',
  );
  const brand = input.brandName?.trim() || domain;
  const cropStrategy = resolveCropStrategy(input.cropPosition);

  const customInk = /^#[0-9a-f]{6}$/i.test(input.brandColors?.[0] ?? '') ? input.brandColors![0]! : undefined;
  const customBg = /^#[0-9a-f]{6}$/i.test(input.brandColors?.[1] ?? '') ? input.brandColors![1]! : undefined;
  const customAccent = /^#[0-9a-f]{6}$/i.test(input.brandAccentColor ?? '') ? input.brandAccentColor! : undefined;

  const isDarkSurface = family === 'arch-frame' || family === 'frosted-panel';
  const surfaceBg = customBg ?? (isDarkSurface ? green : cream);
  const ink = customInk ?? (isDarkSurface ? cream : green);
  const accent = customAccent ?? (isDarkSurface ? sage : terracotta);

  const contrast = checkContrastRatio(ink, surfaceBg);
  if (contrast < 4.5) {
    throw Error(`Insufficient text contrast ratio (${contrast}:1 < 4.5:1) between ${ink} and ${surfaceBg}.`);
  }

  const allPhotos = [source, ...extraPhotos].filter((b) => b && b.length > 0);
  const layers: sharp.OverlayOptions[] = [];

  async function place(
    s: string,
    x: number,
    y: number,
    w: number,
    h: number,
    max: number,
    min: number,
    color: string,
    serif: boolean,
    center: boolean,
  ) {
    const fontPref = serif ? (input.brandFontSerif || 'serif') : (input.brandFontSans || 'sans');
    const t = await label(s, w, h, max, min, color, serif, center, fontPref);
    layers.push({ input: t.input, left: Math.round(x + (center ? (w - t.width) / 2 : 0)), top: Math.round(y + (h - t.height) / 2) });
  }

  if (family === 'editorial-cover') {
    const img = await prepareVerifiedCrop(source, 1000, 941, surfaceBg, cropStrategy);
    layers.push({ input: img, left: 0, top: 0 });
    const ornaments = `<defs><linearGradient id="shade" x2="0" y2="1"><stop offset="0" stop-color="#001F1A" stop-opacity="0"/><stop offset="1" stop-color="#001F1A" stop-opacity=".25"/></linearGradient></defs>
      <rect width="1000" y="600" height="340" fill="url(#shade)"/>
      <rect x="52" y="65" width="478" height="78" rx="39" fill="${surfaceBg}"/>
      <path d="M0 916Q500 815 1000 916V1500H0Z" fill="${surfaceBg}"/>
      <path d="M72 1360H928" stroke="${ink}" stroke-width="2"/>
      <circle cx="891" cy="1422" r="30" fill="${accent}"/>
      <path d="M876 1422h29m-12-12 12 12-12 12" stroke="${surfaceBg}" stroke-width="4" fill="none"/>`;
    layers.push({ input: svg(ornaments), left: 0, top: 0 });
    await place(brand.toUpperCase(), 78, 77, 426, 54, 30, 17, ink, false, true);
    await place(input.headline, 72, 926, 856, 388, 94, 36, ink, true, false);
    await place(domain, 72, 1390, 710, 60, 34, 18, ink, false, false);
  } else if (family === 'arch-frame') {
    let img = await prepareVerifiedCrop(source, 828, 826, surfaceBg, cropStrategy);
    const mask = svg('<path fill="white" d="M0 826V414a414 414 0 0 1 828 0v412Z"/>', 828, 826);
    img = await sharp(img).ensureAlpha().composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer();
    layers.push({ input: img, left: 86, top: 132 });
    const ornaments = `<path d="M68 976V546a432 432 0 0 1 864 0v430Z" stroke="${accent}" stroke-width="2" fill="none"/>
      <path d="M86 1370H454M546 1370H914" stroke="${accent}" stroke-width="2"/>
      <path d="M500 1384q-35-3-35-31 30 0 35 31M503 1384q35-4 33-38-30 2-33 38" fill="${accent}"/>`;
    layers.push({ input: svg(ornaments), left: 0, top: 0 });
    await place(brand.toUpperCase(), 115, 32, 770, 56, 30, 17, ink, false, true);
    await place(input.headline, 69, 1000, 862, 332, 86, 34, ink, true, true);
    await place(domain, 90, 1400, 820, 54, 31, 17, accent, false, true);
  } else if (family === 'gallery-print') {
    const img = await prepareVerifiedCrop(source, 876, 933, surfaceBg, cropStrategy);
    layers.push({ input: img, left: 62, top: 405 });
    const ornaments = `<path d="M62 128H938M62 1364H938" stroke="${ink}" stroke-width="2"/>
      <path d="M902 58v44m-22-22h44m-38-16 32 32m0-32-32 32" stroke="${accent}" stroke-width="4"/>
      <rect x="54" y="397" width="892" height="949" stroke="${ink}" stroke-width="2" fill="none"/>`;
    layers.push({ input: svg(ornaments), left: 0, top: 0 });
    await place(brand.toUpperCase(), 62, 49, 755, 58, 30, 17, accent, false, false);
    await place(input.headline, 62, 149, 876, 217, 88, 32, ink, false, false);
    await place(domain, 62, 1388, 876, 64, 32, 18, ink, true, true);
  } else if (family === 'frosted-panel') {
    const fullImg = await prepareVerifiedCrop(source, W, H, surfaceBg, cropStrategy);
    const panelBox = { x: 66, y: 780, w: 868, h: 644 };
    const blurredRegion = await sharp(fullImg)
      .extract({ left: panelBox.x, top: panelBox.y, width: panelBox.w, height: panelBox.h })
      .blur(18)
      .png()
      .toBuffer();
    const tint = svg(
      `<rect width="${panelBox.w}" height="${panelBox.h}" rx="34" fill="${surfaceBg}" fill-opacity="0.82"/>
       <rect x="2" y="2" width="${panelBox.w - 4}" height="${panelBox.h - 4}" rx="32" fill="none" stroke="${ink}" stroke-opacity="0.35" stroke-width="2"/>`,
      panelBox.w,
      panelBox.h,
    );
    const frostedCard = await sharp(blurredRegion)
      .composite([{ input: tint, left: 0, top: 0 }])
      .png()
      .toBuffer();
    layers.push({ input: fullImg, left: 0, top: 0 });
    layers.push({ input: frostedCard, left: panelBox.x, top: panelBox.y });
    await place(brand.toUpperCase(), 110, 818, 780, 48, 28, 16, accent, false, true);
    await place(input.headline, 108, 886, 784, 340, 84, 32, ink, true, true);
    if (input.subtitle?.trim()) {
      await place(input.subtitle, 120, 1236, 760, 72, 32, 18, ink, false, true);
    }
    await place(domain, 120, 1344, 760, 52, 28, 16, accent, false, true);
  } else if (family === 'three-photo-mosaic') {
    if (allPhotos.length < 3) {
      throw Error('three-photo-mosaic requires 3 distinct verified images.');
    }
    const p1 = await prepareVerifiedCrop(allPhotos[0]!, 920, 620, surfaceBg, cropStrategy);
    const p2 = await prepareVerifiedCrop(allPhotos[1]!, 452, 410, surfaceBg, cropStrategy);
    const p3 = await prepareVerifiedCrop(allPhotos[2]!, 452, 410, surfaceBg, cropStrategy);
    layers.push({ input: p1, left: 40, top: 40 });
    layers.push({ input: p2, left: 40, top: 676 });
    layers.push({ input: p3, left: 508, top: 676 });
    layers.push({
      input: svg(`<rect x="40" y="1108" width="920" height="352" rx="18" fill="${surfaceBg}" stroke="${ink}" stroke-width="2"/>`),
      left: 0,
      top: 0,
    });
    await place(brand.toUpperCase(), 76, 1134, 848, 44, 26, 16, accent, false, true);
    await place(input.headline, 76, 1188, 848, 194, 74, 30, ink, true, true);
    await place(domain, 76, 1396, 848, 46, 28, 16, ink, false, true);
  } else if (family === 'editorial-cheat-sheet') {
    const steps = (input.steps ?? []).map((s) => s.trim()).filter(Boolean);
    if (steps.length < 3 || steps.length > 4) {
      throw Error('editorial-cheat-sheet requires 3 to 4 verified article steps.');
    }
    const img = await prepareVerifiedCrop(source, 880, 480, surfaceBg, cropStrategy);
    layers.push({ input: img, left: 60, top: 280 });
    const rowBoxes = steps
      .map(
        (_, i) =>
          `<rect x="60" y="${800 + i * 145}" width="880" height="122" rx="16" fill="#FFFFFF" stroke="${accent}" stroke-width="2"/>
           <circle cx="116" cy="${861 + i * 145}" r="26" fill="${ink}"/>`,
      )
      .join('');
    layers.push({ input: svg(rowBoxes), left: 0, top: 0 });
    await place(brand.toUpperCase(), 60, 42, 880, 44, 28, 16, accent, false, false);
    await place(input.headline, 60, 96, 880, 164, 70, 28, ink, true, false);
    for (let i = 0; i < steps.length; i++) {
      await place(String(i + 1), 90, 835 + i * 145, 52, 52, 28, 20, surfaceBg, false, true);
      await place(steps[i]!, 162, 816 + i * 145, 754, 90, 34, 18, ink, false, false);
    }
    await place(domain, 60, 1412, 880, 48, 28, 16, ink, false, true);
  } else if (family === 'two-photo-comparison') {
    if (!input.beforeAfterEvidence || allPhotos.length < 2) {
      throw Error('two-photo-comparison requires documented beforeAfterEvidence and 2 distinct photos.');
    }
    const leftLabel = input.comparisonLabels?.[0]?.trim() || 'BEFORE';
    const rightLabel = input.comparisonLabels?.[1]?.trim() || 'AFTER';
    const pBefore = await prepareVerifiedCrop(allPhotos[0]!, 452, 790, surfaceBg, cropStrategy);
    const pAfter = await prepareVerifiedCrop(allPhotos[1]!, 452, 790, surfaceBg, cropStrategy);
    layers.push({ input: pBefore, left: 40, top: 150 });
    layers.push({ input: pAfter, left: 508, top: 150 });
    const chrome = `<rect x="40" y="72" width="452" height="58" rx="12" fill="${ink}"/>
      <rect x="508" y="72" width="452" height="58" rx="12" fill="${accent}"/>
      <rect x="40" y="968" width="920" height="492" rx="22" fill="${surfaceBg}" stroke="${ink}" stroke-width="2"/>`;
    layers.push({ input: svg(chrome), left: 0, top: 0 });
    await place(leftLabel.toUpperCase(), 40, 76, 452, 50, 28, 16, surfaceBg, false, true);
    await place(rightLabel.toUpperCase(), 508, 76, 452, 50, 28, 16, surfaceBg, false, true);
    await place(brand.toUpperCase(), 76, 996, 848, 44, 26, 16, accent, false, true);
    await place(input.headline, 76, 1054, 848, 290, 80, 30, ink, true, true);
    await place(domain, 76, 1384, 848, 52, 30, 16, ink, false, true);
  } else {
    // photo-strip
    if (allPhotos.length < 2) {
      throw Error('photo-strip requires at least 2 ordered process photos.');
    }
    const count = Math.min(allPhotos.length, 3);
    const rawCaptions = (input.stripCaptions ?? input.steps ?? []).map((s) => s.trim()).filter(Boolean);
    const rowH = Math.floor(940 / count) - 18;
    for (let idx = 0; idx < count; idx++) {
      const top = 260 + idx * (rowH + 18);
      const crop = await prepareVerifiedCrop(allPhotos[idx]!, 430, rowH, surfaceBg, cropStrategy);
      layers.push({ input: crop, left: 54, top });
      layers.push({
        input: svg(`<rect x="506" y="${top}" width="440" height="${rowH}" rx="16" fill="#FFFFFF" stroke="${ink}" stroke-width="2"/>`),
        left: 0,
        top: 0,
      });
      const caption = rawCaptions[idx] || `Step ${idx + 1}`;
      await place(`${idx + 1}. ${caption}`, 532, top + 24, 388, rowH - 48, 36, 18, ink, false, false);
    }
    await place(brand.toUpperCase(), 54, 46, 892, 42, 26, 16, accent, false, false);
    await place(input.headline, 54, 96, 892, 146, 68, 28, ink, true, false);
    await place(domain, 54, 1410, 892, 50, 28, 16, ink, false, true);
  }

  // Composite an optional verified logo badge cleanly when supplied & decodable.
  if (logoBuffer && logoBuffer.length > 0) {
    try {
      const logoImg = await sharp(logoBuffer, { limitInputPixels: 16000000, failOn: 'error' })
        .resize(64, 48, { fit: 'inside', withoutEnlargement: true })
        .png()
        .toBuffer({ resolveWithObject: true });
      const badgeW = logoImg.info.width + 20;
      const badgeH = logoImg.info.height + 16;
      const badgeLeft = W - badgeW - 44;
      const badgeTop = 44;
      layers.push({
        input: svg(
          `<rect x="0" y="0" width="${badgeW}" height="${badgeH}" rx="14" fill="${surfaceBg}" fill-opacity="0.92" stroke="${accent}" stroke-width="2"/>`,
          badgeW,
          badgeH,
        ),
        left: badgeLeft,
        top: badgeTop,
      });
      layers.push({
        input: logoImg.data,
        left: badgeLeft + 10,
        top: badgeTop + 8,
      });
    } catch {
      // Gracefully fall back to text-only brand header if logo bytes cannot decode.
    }
  }

  return sharp({ create: { width: W, height: H, channels: 3, background: surfaceBg } }).composite(layers).png().toBuffer();
}
