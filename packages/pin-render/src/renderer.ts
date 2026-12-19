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
 * Wraps text into clean whole-word lines for native SVG <text> rendering (librsvg-safe, zero foreignObject).
 */
function wrapSvgLines(raw: string, maxCharsPerLine: number, maxLines: number): string[] {
  const clean = raw.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxCharsPerLine) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
        current = word;
      } else {
        lines.push(word.slice(0, maxCharsPerLine - 1) + '…');
        current = '';
      }
      if (lines.length >= maxLines) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  // Add clean ellipsis only if words were truncated beyond maxLines
  const consumedWords = lines.join(' ').split(/\s+/).filter(Boolean).length;
  if (consumedWords < words.length && lines.length > 0) {
    const lastIdx = lines.length - 1;
    lines[lastIdx] = lines[lastIdx].replace(/[.,:;!?-]*$/, '') + '…';
  }
  return lines;
}

function buildPinSvgMarkup(input: RenderPinInput, template: TemplateStyle, hasBgPhoto: boolean): string {
  const width = template.width;
  const height = template.height;
  const accentColor = (input.brandColors && input.brandColors.length > 0) ? input.brandColors[0] : template.accentColor;
  const secondaryColor = (input.brandColors && input.brandColors.length > 1) ? input.brandColors[1] : accentColor;

  const cleanDomain = input.domain.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  const brandLabel = (input.brandName || cleanDomain || 'GUIDE').trim().toUpperCase().slice(0, 28);
  const safeBrand = escapeXml(brandLabel);
  const safeDomain = escapeXml(cleanDomain.toLowerCase());

  const headlineLines = wrapSvgLines(input.headline || 'Practical Step-by-Step Guide', 25, 3);
  const subtitleLines = wrapSvgLines(input.subtitle || '', 42, 2);

  // Dynamic pill width so site name always fits cleanly without clipping
  const pillWidth = Math.min(540, Math.max(220, brandLabel.length * 14 + 64));

  const headlineStartY = template.id === 'minimalist-typography' ? 185 : 985;
  const lineGap = 54;
  const subtitleStartY = headlineStartY + headlineLines.length * lineGap + 16;

  const headlineTspans = headlineLines
    .map((line, i) => `<tspan x="105" y="${headlineStartY + i * lineGap}">${escapeXml(line)}</tspan>`)
    .join('');

  const subtitleTspans = subtitleLines
    .map((line, i) => `<tspan x="105" y="${subtitleStartY + i * 34}">${escapeXml(line)}</tspan>`)
    .join('');

  const numberMatch = input.headline.match(/\b(\d{1,2})\b/);
  const badgeNumber = numberMatch ? numberMatch[1] : '';

  const isTopBanner = template.id === 'minimalist-typography';
  const isDarkScrim = template.id === 'headline-hero' || template.id === 'bold-contrast';

  const cardBlock = isTopBanner
    ? `
      <!-- Top Editorial Card (photo showcase below) -->
      <rect x="60" y="70" width="880" height="430" rx="28" fill="#ffffff" fill-opacity="0.97" filter="url(#cardDropShadow)"/>
      <rect x="60" y="70" width="880" height="12" rx="6" fill="${accentColor}"/>
      <text x="105" y="128" font-family="Segoe UI, Arial, sans-serif" font-size="20" font-weight="800" fill="${accentColor}" letter-spacing="1.5">${safeBrand}</text>
      <text font-family="Segoe UI, Arial, sans-serif" font-size="46" font-weight="800" fill="#0f172a">
        ${headlineTspans}
      </text>
      ${subtitleLines.length ? `<text font-family="Segoe UI, Arial, sans-serif" font-size="24" font-weight="500" fill="#475569">${subtitleTspans}</text>` : ''}
      <g transform="translate(60, 1370)">
        <rect width="${Math.min(620, Math.max(260, safeDomain.length * 14 + 70))}" height="56" rx="28" fill="#0f172a" fill-opacity="0.88"/>
        <text x="30" y="35" font-family="Segoe UI, Arial, sans-serif" font-size="20" font-weight="700" fill="#ffffff">${safeDomain}</text>
      </g>`
    : isDarkScrim
      ? `
      <!-- Top Brand Pill -->
      <g transform="translate(60, 56)">
        <rect width="${pillWidth}" height="52" rx="26" fill="#0f172a" fill-opacity="0.82" stroke="#ffffff" stroke-opacity="0.25" stroke-width="1.5"/>
        <text x="${pillWidth / 2}" y="33" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="18" font-weight="700" fill="#ffffff" letter-spacing="1">${safeBrand}</text>
      </g>
      <!-- Rich Dark Scrim Typography at Bottom -->
      <rect x="60" y="845" width="880" height="585" rx="28" fill="#0f172a" fill-opacity="0.86" filter="url(#cardDropShadow)"/>
      <rect x="105" y="892" width="90" height="7" rx="3.5" fill="${accentColor}"/>
      ${badgeNumber ? `<rect x="815" y="882" width="80" height="44" rx="22" fill="${accentColor}"/><text x="855" y="911" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="24" font-weight="800" fill="#ffffff">${escapeXml(badgeNumber)}</text>` : ''}
      <text font-family="Segoe UI, Arial, sans-serif" font-size="48" font-weight="800" fill="#ffffff">
        ${headlineTspans}
      </text>
      ${subtitleLines.length ? `<text font-family="Segoe UI, Arial, sans-serif" font-size="25" font-weight="400" fill="#cbd5e1">${subtitleTspans}</text>` : ''}
      <g transform="translate(105, 1335)">
        <rect width="770" height="58" rx="14" fill="#ffffff" fill-opacity="0.12" stroke="#ffffff" stroke-opacity="0.2" stroke-width="1.5"/>
        <text x="24" y="36" font-family="Segoe UI, Arial, sans-serif" font-size="20" font-weight="700" fill="#34d399">READ FULL GUIDE</text>
        <text x="235" y="36" font-family="Segoe UI, Arial, sans-serif" font-size="20" font-weight="600" fill="#f8fafc">${safeDomain}</text>
      </g>`
      : `
      <!-- Top Brand Pill -->
      <g transform="translate(60, 56)">
        <rect width="${pillWidth}" height="52" rx="26" fill="#ffffff" fill-opacity="0.95" filter="url(#cardDropShadow)"/>
        <text x="${pillWidth / 2}" y="33" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="18" font-weight="800" fill="#0f172a" letter-spacing="0.8">${safeBrand}</text>
      </g>
      <!-- Clean Editorial White Lower Card -->
      <rect x="60" y="845" width="880" height="585" rx="28" fill="#ffffff" fill-opacity="0.96" filter="url(#cardDropShadow)"/>
      <rect x="60" y="845" width="880" height="12" rx="6" fill="${accentColor}"/>
      ${badgeNumber ? `<rect x="820" y="880" width="76" height="44" rx="22" fill="${accentColor}"/><text x="858" y="909" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="24" font-weight="800" fill="#ffffff">${escapeXml(badgeNumber)}</text>` : ''}
      <text font-family="Segoe UI, Arial, sans-serif" font-size="47" font-weight="800" fill="#0f172a">
        ${headlineTspans}
      </text>
      ${subtitleLines.length ? `<text font-family="Segoe UI, Arial, sans-serif" font-size="24" font-weight="500" fill="#475569">${subtitleTspans}</text>` : ''}
      <g transform="translate(105, 1335)">
        <rect width="770" height="58" rx="14" fill="#f1f5f9" stroke="#e2e8f0" stroke-width="2"/>
        <text x="24" y="36" font-family="Segoe UI, Arial, sans-serif" font-size="20" font-weight="800" fill="${secondaryColor}">READ GUIDE:</text>
        <text x="180" y="36" font-family="Segoe UI, Arial, sans-serif" font-size="20" font-weight="600" fill="#334155">${safeDomain}</text>
      </g>`;

  return `
<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
  <title>${escapeXml(input.headline || '')}</title>
  <defs>
    <linearGradient id="photoVignette" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#000000" stop-opacity="0.28"/>
      <stop offset="45%" stop-color="#000000" stop-opacity="0.04"/>
      <stop offset="100%" stop-color="#000000" stop-opacity="0.72"/>
    </linearGradient>
    <filter id="cardDropShadow" x="-10%" y="-10%" width="120%" height="120%">
      <feDropShadow dx="0" dy="14" stdDeviation="20" flood-color="#000000" flood-opacity="0.35"/>
    </filter>
  </defs>
  ${
    hasBgPhoto
      ? `<rect width="${width}" height="${height}" fill="url(#photoVignette)"/>`
      : `<rect width="${width}" height="${height}" fill="${template.backgroundColor}"/>
         ${input.imageUrl ? `<image href="${escapeXml(input.imageUrl)}" width="${width}" height="${height}" preserveAspectRatio="xMidYMid slice"/><rect width="${width}" height="${height}" fill="url(#photoVignette)"/>` : ''}`
  }
  ${cardBlock}
</svg>`.trim();
}

export function renderPinOverlaySvg(input: RenderPinInput, template: TemplateStyle): string {
  return buildPinSvgMarkup(input, template, true);
}

/**
 * Standard Standalone SVG Generation
 */
export function renderPinToSvg(input: RenderPinInput): RenderResult {
  const template = (input.templateId ? templateCache.get(input.templateId) : undefined) || PIN_TEMPLATES[0];
  return {
    svg: buildPinSvgMarkup(input, template, false),
    width: template.width,
    height: template.height,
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
