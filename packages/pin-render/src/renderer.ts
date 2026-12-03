import { RenderPinInput, RenderResult, TemplateStyle } from './types.js';
import { PIN_TEMPLATES } from './templates.js';
import sharp from 'sharp';
import fs from 'node:fs/promises';
import path from 'node:path';

// O(1) template lookup cache
const templateCache = new Map<string, TemplateStyle>(
  PIN_TEMPLATES.map((t) => [t.id, t])
);

// High-speed XML escaping with pre-compiled regex
const XML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};
const XML_ESCAPE_REGEX = /[&<>"']/g;

function escapeXml(unsafe: string): string {
  return unsafe.replace(XML_ESCAPE_REGEX, (char) => XML_ESCAPE_MAP[char] || char);
}

/**
 * Generates transparent SVG overlay elements (gradient vignette + typographic card)
 * to be composited over an actual high-resolution vertical photo background.
 */
export function renderPinOverlaySvg(input: RenderPinInput, template: TemplateStyle): string {
  const width = template.width;
  const height = template.height;

  const accentColor = (input.brandColors && input.brandColors.length > 0) ? input.brandColors[0] : template.accentColor;
  const secondaryColor = (input.brandColors && input.brandColors.length > 1) ? input.brandColors[1] : accentColor;

  const safeHeadline = escapeXml(input.headline);
  const safeSubtitle = escapeXml(input.subtitle || '');
  const safeDomain = escapeXml(input.domain.replace(/^https?:\/\//, '').replace(/\/$/, ''));
  const safeBrand = escapeXml(input.brandName || safeDomain);

  return `
<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="photoVignette" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#000000" stop-opacity="0.35"/>
      <stop offset="35%" stop-color="#000000" stop-opacity="0.05"/>
      <stop offset="55%" stop-color="#000000" stop-opacity="0.4"/>
      <stop offset="100%" stop-color="#000000" stop-opacity="0.85"/>
    </linearGradient>
    <filter id="cardDropShadow" x="-10%" y="-10%" width="120%" height="120%">
      <feDropShadow dx="0" dy="16" stdDeviation="24" flood-color="#000000" flood-opacity="0.4"/>
    </filter>
  </defs>

  <!-- Vignette Gradient over Photo Background -->
  <rect width="${width}" height="${height}" fill="url(#photoVignette)"/>

  <!-- Brand Badge at Top -->
  <g transform="translate(60, 60)">
    <rect width="280" height="52" rx="26" fill="#ffffff" fill-opacity="0.95" filter="url(#cardDropShadow)"/>
    ${
      input.brandLogoUrl
        ? `<image href="${escapeXml(input.brandLogoUrl)}" x="20" y="8" width="36" height="36" preserveAspectRatio="xMidYMid meet"/>
           <text x="155" y="33" text-anchor="middle" font-family="${template.fontFamily}" font-size="18" font-weight="700" fill="#111827" letter-spacing="0.5">${safeBrand.toUpperCase()}</text>`
        : `<text x="140" y="33" text-anchor="middle" font-family="${template.fontFamily}" font-size="18" font-weight="700" fill="#111827" letter-spacing="0.5">${safeBrand.toUpperCase()}</text>`
    }
  </g>

  <!-- Central / Lower Typographic Card Overlay -->
  <g transform="translate(60, 850)">
    <rect width="880" height="520" rx="24" fill="#ffffff" fill-opacity="0.96" filter="url(#cardDropShadow)"/>
    
    <!-- Accent Color Top Bar -->
    <rect x="0" y="0" width="880" height="12" rx="6" fill="${accentColor}"/>

    <!-- Headline and Subtitle inside Card -->
    <foreignObject x="50" y="50" width="780" height="320">
      <div xmlns="http://www.w3.org/1999/xhtml" style="font-family: ${template.fontFamily}; color: ${template.textColor}; font-size: 46px; font-weight: 800; line-height: 1.25; display: flex; flex-direction: column; justify-content: center;">
        <div>${safeHeadline}</div>
        ${safeSubtitle ? `<div style="font-size: 24px; font-weight: 500; color: #4b5563; margin-top: 16px; line-height: 1.4;">${safeSubtitle}</div>` : ''}
      </div>
    </foreignObject>

    <!-- Footer URL Callout -->
    <g transform="translate(50, 420)">
      <rect width="780" height="64" rx="16" fill="${template.backgroundColor}" stroke="#e5e7eb" stroke-width="2"/>
      <text x="40" y="39" font-family="${template.fontFamily}" font-size="20" font-weight="700" fill="${secondaryColor}">
        READ GUIDE:
      </text>
      <text x="190" y="39" font-family="${template.fontFamily}" font-size="20" font-weight="600" fill="#374151">
        ${safeDomain}
      </text>
      <polygon points="730,26 742,32 730,38" fill="${secondaryColor}"/>
    </g>
  </g>
</svg>
  `.trim();
}

/**
 * Standard Standalone SVG Generation
 */
export function renderPinToSvg(input: RenderPinInput): RenderResult {
  const template = (input.templateId ? templateCache.get(input.templateId) : undefined) || PIN_TEMPLATES[0];
  const width = template.width;
  const height = template.height;

  const accentColor = (input.brandColors && input.brandColors.length > 0) ? input.brandColors[0] : template.accentColor;
  const secondaryColor = (input.brandColors && input.brandColors.length > 1) ? input.brandColors[1] : accentColor;

  const safeHeadline = escapeXml(input.headline);
  const safeSubtitle = escapeXml(input.subtitle || '');
  const safeDomain = escapeXml(input.domain.replace(/^https?:\/\//, '').replace(/\/$/, ''));
  const safeBrand = escapeXml(input.brandName || safeDomain);

  const svg = `
<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="overlayGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#000000" stop-opacity="0.2"/>
      <stop offset="60%" stop-color="#000000" stop-opacity="0.6"/>
      <stop offset="100%" stop-color="#000000" stop-opacity="0.9"/>
    </linearGradient>
    <filter id="cardShadow" x="-10%" y="-10%" width="120%" height="120%">
      <feDropShadow dx="0" dy="16" stdDeviation="24" flood-color="#000000" flood-opacity="0.35"/>
    </filter>
  </defs>

  <!-- Background Base -->
  <rect width="${width}" height="${height}" fill="${template.backgroundColor}"/>

  ${
    input.imageUrl
      ? `<image href="${escapeXml(input.imageUrl)}" width="${width}" height="${height}" preserveAspectRatio="xMidYMid slice"/>
         <rect width="${width}" height="${height}" fill="url(#overlayGrad)"/>`
      : `<rect width="${width}" height="${height}" fill="${template.backgroundColor}"/>`
  }

  <!-- Brand Badge at Top -->
  <g transform="translate(60, 60)">
    <rect width="280" height="52" rx="26" fill="#ffffff" fill-opacity="0.95" filter="url(#cardShadow)"/>
    ${
      input.brandLogoUrl
        ? `<image href="${escapeXml(input.brandLogoUrl)}" x="20" y="8" width="36" height="36" preserveAspectRatio="xMidYMid meet"/>
           <text x="155" y="33" text-anchor="middle" font-family="${template.fontFamily}" font-size="18" font-weight="700" fill="#111827" letter-spacing="0.5">${safeBrand.toUpperCase()}</text>`
        : `<text x="140" y="33" text-anchor="middle" font-family="${template.fontFamily}" font-size="18" font-weight="700" fill="#111827" letter-spacing="0.5">${safeBrand.toUpperCase()}</text>`
    }
  </g>

  <!-- Central / Lower Typographic Card -->
  <g transform="translate(60, 850)">
    <rect width="880" height="520" rx="24" fill="#ffffff" fill-opacity="0.96" filter="url(#cardShadow)"/>
    
    <!-- Accent Bar -->
    <rect x="0" y="0" width="880" height="12" rx="6" fill="${accentColor}"/>

    <!-- Headline -->
    <foreignObject x="50" y="50" width="780" height="320">
      <div xmlns="http://www.w3.org/1999/xhtml" style="font-family: ${template.fontFamily}; color: ${template.textColor}; font-size: 46px; font-weight: 800; line-height: 1.25; display: flex; flex-direction: column; justify-content: center;">
        <div>${safeHeadline}</div>
        ${safeSubtitle ? `<div style="font-size: 24px; font-weight: 500; color: #4b5563; margin-top: 16px; line-height: 1.4;">${safeSubtitle}</div>` : ''}
      </div>
    </foreignObject>

    <!-- Footer URL Callout -->
    <g transform="translate(50, 420)">
      <rect width="780" height="64" rx="16" fill="${template.backgroundColor}" stroke="#e5e7eb" stroke-width="2"/>
      <text x="40" y="39" font-family="${template.fontFamily}" font-size="20" font-weight="700" fill="${secondaryColor}">
        READ GUIDE:
      </text>
      <text x="190" y="39" font-family="${template.fontFamily}" font-size="20" font-weight="600" fill="#374151">
        ${safeDomain}
      </text>
      <polygon points="730,26 742,32 730,38" fill="${secondaryColor}"/>
    </g>
  </g>
</svg>
  `.trim();

  return {
    svg,
    width,
    height,
    mimeType: 'image/svg+xml',
  };
}

// Bounded photo buffer cache & negative failure cache for high-speed batch rendering
const IMAGE_BUFFER_CACHE = new Map<string, Buffer>();
const FAILED_IMAGE_COOLDOWN = new Map<string, number>();
const MAX_IMAGE_CACHE_SIZE = 80;
const FAILED_URL_TTL_MS = 60_000;

/**
 * Converts a styled 2:3 Pinterest Pin into an optimized 1000 x 1500 PNG binary Buffer.
 * Supports compositing over a real high-res photo background (Buffer or URL) with clean typographic cards.
 */
export async function renderPinToPng(input: RenderPinInput): Promise<Buffer> {
  const template = (input.templateId ? templateCache.get(input.templateId) : undefined) || PIN_TEMPLATES[0];
  const width = template.width;
  const height = template.height;

  let bgBuffer: Buffer | null = input.imageBuffer || null;

  // Resolve background photo if provided as URL or local file path
  if (!bgBuffer && input.imageUrl && typeof input.imageUrl === 'string') {
    try {
      if (input.imageUrl.startsWith('data:image')) {
        const base64Data = input.imageUrl.split(',')[1];
        if (base64Data) {
          bgBuffer = Buffer.from(base64Data, 'base64');
        }
      } else if (input.imageUrl.startsWith('http://') || input.imageUrl.startsWith('https://')) {
        if (process.env.NODE_ENV === 'test') {
          // Zero-latency test photo buffer during automated test runs
          bgBuffer = await sharp({
            create: {
              width: 800,
              height: 1200,
              channels: 3,
              background: { r: 70, g: 100, b: 150 },
            },
          })
            .jpeg()
            .toBuffer();
        } else {
          const cachedBuffer = IMAGE_BUFFER_CACHE.get(input.imageUrl);
          if (cachedBuffer) {
            bgBuffer = cachedBuffer;
          } else {
            const failedAt = FAILED_IMAGE_COOLDOWN.get(input.imageUrl);
            if (failedAt && Date.now() - failedAt < FAILED_URL_TTL_MS) {
              bgBuffer = null;
            } else {
              const res = await fetch(input.imageUrl, { signal: AbortSignal.timeout(4500) });
              if (res.ok) {
                const arr = await res.arrayBuffer();
                bgBuffer = Buffer.from(arr);
                if (IMAGE_BUFFER_CACHE.size >= MAX_IMAGE_CACHE_SIZE) {
                  const oldestKey = IMAGE_BUFFER_CACHE.keys().next().value;
                  if (oldestKey) IMAGE_BUFFER_CACHE.delete(oldestKey);
                }
                IMAGE_BUFFER_CACHE.set(input.imageUrl, bgBuffer);
              } else {
                FAILED_IMAGE_COOLDOWN.set(input.imageUrl, Date.now());
              }
            }
          }
        }
      } else {
        // Local file path
        try {
          const stat = await fs.stat(input.imageUrl);
          if (stat.isFile()) {
            bgBuffer = await fs.readFile(input.imageUrl);
          }
        } catch {
          bgBuffer = null;
        }
      }
    } catch (err: any) {
      if (input.imageUrl.startsWith('http://') || input.imageUrl.startsWith('https://')) {
        FAILED_IMAGE_COOLDOWN.set(input.imageUrl, Date.now());
      }
      console.warn(`[renderPinToPng] Background image fetch error (${input.imageUrl.slice(0, 50)}): ${err.message}`);
      bgBuffer = null;
    }
  }

  // If a background photo was successfully resolved, composite overlay on top of it
  if (bgBuffer && bgBuffer.length > 0) {
    try {
      const resizedBg = await sharp(bgBuffer)
        .resize(width, height, { fit: 'cover', position: 'center' })
        .toBuffer();

      const overlaySvg = renderPinOverlaySvg(input, template);

      return await sharp(resizedBg)
        .composite([{ input: Buffer.from(overlaySvg), top: 0, left: 0 }])
        .png({ quality: input.quality || 90, compressionLevel: 6 })
        .toBuffer();
    } catch (err: any) {
      console.warn(`[renderPinToPng] Photo compositing error: ${err.message}. Falling back to SVG renderer.`);
    }
  }

  // Default fallback: pure SVG vector rendering
  const { svg } = renderPinToSvg(input);
  return await sharp(Buffer.from(svg))
    .resize(width, height)
    .png({ quality: input.quality || 90, compressionLevel: 6 })
    .toBuffer();
}

/**
 * Renders a 1000 x 1500 PNG file directly to local storage / public assets directory.
 */
export async function renderPinToFile(
  input: RenderPinInput,
  outputPath: string,
): Promise<{ filePath: string; width: number; height: number; fileSize: number }> {
  const pngBuffer = await renderPinToPng(input);
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await fs.writeFile(outputPath, pngBuffer);
  return {
    filePath: outputPath,
    width: 1000,
    height: 1500,
    fileSize: pngBuffer.byteLength,
  };
}
