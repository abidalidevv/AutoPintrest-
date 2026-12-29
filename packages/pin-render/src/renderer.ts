import { EDITORIAL_LAYOUTS, EDITORIAL_FAMILIES, normalizeEditorialFamily, renderEditorial } from './editorial.js';
import { RenderPinInput, RenderResult, TemplateStyle } from './types.js';
import { PIN_TEMPLATES } from './templates.js';
import sharp from 'sharp';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

// Mitigate sporadic Windows libvips/Pango heap corruption (exit code 3221226356 / 0xC0000374)
// under parallel text-overlay renders while keeping cache bounded.
if (process.platform === 'win32' || process.env.SHARP_CONCURRENCY) {
  const configured = Number(process.env.SHARP_CONCURRENCY ?? (process.platform === 'win32' ? '1' : '0'));
  if (Number.isFinite(configured) && configured >= 1) {
    sharp.concurrency(Math.floor(configured));
  }
}
sharp.cache({ memory: 64, files: 0, items: 64 });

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
  const accentColor = /^#[0-9a-f]{6}$/i.test(input.brandColors?.[0] ?? '') ? input.brandColors![0] : template.accentColor;
  const secondaryColor = /^#[0-9a-f]{6}$/i.test(input.brandColors?.[1] ?? '') ? input.brandColors![1] : accentColor;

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
  const isEditorial = template.id === 'editorial-magazine';
  const isChecklist = template.id === 'checklist';
  const isNumbered = template.id === 'numbered-list';
  const isStepByStep = template.id === 'step-by-step';
  const isBeforeAfter = template.id === 'before-after';
  const isCollage = template.id === 'photo-collage';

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
    : isEditorial
      ? `
      <!-- Editorial Magazine Masthead Band -->
      <rect x="44" y="44" width="912" height="1412" fill="none" stroke="#fafaf9" stroke-opacity="0.7" stroke-width="3"/>
      <rect x="60" y="64" width="880" height="390" rx="8" fill="#fafaf9" fill-opacity="0.96" filter="url(#cardDropShadow)"/>
      <line x1="100" y1="115" x2="900" y2="115" stroke="${accentColor}" stroke-width="3"/>
      <text x="500" y="102" text-anchor="middle" font-family="Georgia, serif" font-size="19" font-weight="700" fill="${accentColor}" letter-spacing="4">${safeBrand}</text>
      <text font-family="Georgia, serif" font-size="45" font-weight="700" fill="#1c1917">
        ${headlineLines.map((line, i) => `<tspan x="105" y="${178 + i * 54}">${escapeXml(line)}</tspan>`).join('')}
      </text>
      ${subtitleLines.length ? `<text font-family="Georgia, serif" font-size="22" font-style="italic" fill="#57534e">${subtitleLines.map((line, i) => `<tspan x="105" y="${360 + i * 30}">${escapeXml(line)}</tspan>`).join('')}</text>` : ''}
      <rect x="60" y="1370" width="880" height="60" rx="6" fill="#1c1917" fill-opacity="0.92"/>
      <text x="500" y="1408" text-anchor="middle" font-family="Georgia, serif" font-size="21" font-weight="700" fill="#fafaf9" letter-spacing="1.5">READ THE ISSUE AT ${safeDomain.toUpperCase()}</text>`
    : isChecklist
      ? `
      <!-- Checklist Action Card -->
      <g transform="translate(60, 56)">
        <rect width="${Math.max(260, pillWidth)}" height="52" rx="10" fill="${accentColor}" filter="url(#cardDropShadow)"/>
        <text x="${Math.max(260, pillWidth) / 2}" y="33" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="18" font-weight="800" fill="#ffffff" letter-spacing="1.2">CHECKLIST • ${safeBrand}</text>
      </g>
      <rect x="60" y="790" width="880" height="645" rx="24" fill="#ffffff" fill-opacity="0.97" filter="url(#cardDropShadow)"/>
      <rect x="60" y="790" width="14" height="645" rx="7" fill="${accentColor}"/>
      <text font-family="Segoe UI, Arial, sans-serif" font-size="44" font-weight="800" fill="#1e293b">
        ${headlineLines.map((line, i) => `<tspan x="108" y="${862 + i * 52}">${escapeXml(line)}</tspan>`).join('')}
      </text>
      <g transform="translate(108, 1065)">
        <rect width="785" height="58" rx="12" fill="#f0fdf4" stroke="#bbf7d0" stroke-width="1.5"/>
        <circle cx="34" cy="29" r="15" fill="${accentColor}"/><text x="34" y="35" text-anchor="middle" font-size="18" font-weight="800" fill="#ffffff">✓</text>
        <text x="66" y="35" font-family="Segoe UI, Arial, sans-serif" font-size="22" font-weight="600" fill="#14532d">${escapeXml((subtitleLines[0] || 'Proven prep steps checked').slice(0, 48))}</text>
      </g>
      <g transform="translate(108, 1138)">
        <rect width="785" height="58" rx="12" fill="#f0fdf4" stroke="#bbf7d0" stroke-width="1.5"/>
        <circle cx="34" cy="29" r="15" fill="${accentColor}"/><text x="34" y="35" text-anchor="middle" font-size="18" font-weight="800" fill="#ffffff">✓</text>
        <text x="66" y="35" font-family="Segoe UI, Arial, sans-serif" font-size="22" font-weight="600" fill="#14532d">${escapeXml((subtitleLines[1] || 'Save this pin for quick reference').slice(0, 48))}</text>
      </g>
      <g transform="translate(108, 1342)">
        <rect width="785" height="56" rx="12" fill="#0f172a"/>
        <text x="392" y="35" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="20" font-weight="700" fill="#ffffff">FULL CHECKLIST: ${safeDomain}</text>
      </g>`
    : isNumbered
      ? `
      <!-- Numbered Listicle Callout Badge -->
      <rect x="60" y="870" width="880" height="560" rx="28" fill="#fffbeb" fill-opacity="0.97" filter="url(#cardDropShadow)" stroke="${accentColor}" stroke-width="3"/>
      <circle cx="500" cy="870" r="68" fill="${accentColor}" filter="url(#cardDropShadow)"/>
      <text x="500" y="892" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="56" font-weight="900" fill="#ffffff">${escapeXml(badgeNumber || '5')}</text>
      <text x="500" y="982" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="18" font-weight="800" fill="${accentColor}" letter-spacing="2">${safeBrand}</text>
      <text text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="45" font-weight="800" fill="#78350f">
        ${headlineLines.map((line, i) => `<tspan x="500" y="${1048 + i * 54}">${escapeXml(line)}</tspan>`).join('')}
      </text>
      ${subtitleLines.length ? `<text text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="23" font-weight="500" fill="#92400e">${subtitleLines.map((line, i) => `<tspan x="500" y="${1238 + i * 32}">${escapeXml(line)}</tspan>`).join('')}</text>` : ''}
      <rect x="140" y="1338" width="720" height="56" rx="28" fill="#78350f"/>
      <text x="500" y="1373" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="20" font-weight="700" fill="#fef3c7">${safeDomain}</text>`
    : isStepByStep
      ? `
      <!-- Step-by-Step Vertical Rail Card -->
      <rect x="60" y="820" width="880" height="610" rx="26" fill="#f0fdf4" fill-opacity="0.97" filter="url(#cardDropShadow)"/>
      <line x1="138" y1="905" x2="138" y2="1280" stroke="${accentColor}" stroke-width="5" stroke-dasharray="10,8"/>
      <circle cx="138" cy="905" r="28" fill="${accentColor}"/><text x="138" y="914" text-anchor="middle" font-size="24" font-weight="900" fill="#ffffff">1</text>
      <circle cx="138" cy="1100" r="28" fill="${accentColor}"/><text x="138" y="1109" text-anchor="middle" font-size="24" font-weight="900" fill="#ffffff">2</text>
      <circle cx="138" cy="1280" r="28" fill="${accentColor}"/><text x="138" y="1289" text-anchor="middle" font-size="24" font-weight="900" fill="#ffffff">3</text>
      <text x="195" y="882" font-family="Segoe UI, Arial, sans-serif" font-size="18" font-weight="800" fill="${accentColor}" letter-spacing="1.5">STEP-BY-STEP • ${safeBrand}</text>
      <text font-family="Segoe UI, Arial, sans-serif" font-size="44" font-weight="800" fill="#14532d">
        ${headlineLines.map((line, i) => `<tspan x="195" y="${945 + i * 52}">${escapeXml(line)}</tspan>`).join('')}
      </text>
      ${subtitleLines.length ? `<text font-family="Segoe UI, Arial, sans-serif" font-size="24" font-weight="500" fill="#166534">${subtitleLines.map((line, i) => `<tspan x="195" y="${1140 + i * 34}">${escapeXml(line)}</tspan>`).join('')}</text>` : ''}
      <rect x="195" y="1335" width="690" height="56" rx="14" fill="#14532d"/>
      <text x="540" y="1370" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="20" font-weight="700" fill="#dcfce7">FOLLOW FULL WALKTHROUGH • ${safeDomain}</text>`
    : isBeforeAfter
      ? `
      <!-- Before & After Contrast Card -->
      <g transform="translate(60, 56)">
        <rect width="190" height="48" rx="24" fill="#0f172a" fill-opacity="0.88"/>
        <text x="95" y="31" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="17" font-weight="800" fill="#fca5a5">BEFORE</text>
        <rect x="206" width="190" height="48" rx="24" fill="${accentColor}"/>
        <text x="301" y="31" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="17" font-weight="800" fill="#ffffff">AFTER FIX</text>
      </g>
      <rect x="60" y="855" width="880" height="575" rx="24" fill="#0f172a" fill-opacity="0.93" filter="url(#cardDropShadow)"/>
      <rect x="60" y="855" width="440" height="14" fill="#ef4444"/>
      <rect x="500" y="855" width="440" height="14" fill="#10b981"/>
      <text x="105" y="925" font-family="Segoe UI, Arial, sans-serif" font-size="19" font-weight="800" fill="#34d399" letter-spacing="1.4">${safeBrand}</text>
      <text font-family="Segoe UI, Arial, sans-serif" font-size="47" font-weight="800" fill="#ffffff">
        ${headlineTspans}
      </text>
      ${subtitleLines.length ? `<text font-family="Segoe UI, Arial, sans-serif" font-size="24" font-weight="400" fill="#cbd5e1">${subtitleTspans}</text>` : ''}
      <rect x="105" y="1335" width="770" height="56" rx="12" fill="${accentColor}"/>
      <text x="490" y="1370" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="20" font-weight="800" fill="#ffffff">COMPARE RESULTS ON ${safeDomain.toUpperCase()}</text>`
    : isCollage
      ? `
      <!-- Center Floating Collage Overlay Card -->
      <line x1="50" y1="500" x2="950" y2="500" stroke="#ffffff" stroke-opacity="0.55" stroke-width="6"/>
      <line x1="50" y1="1020" x2="950" y2="1020" stroke="#ffffff" stroke-opacity="0.55" stroke-width="6"/>
      <rect x="85" y="535" width="830" height="450" rx="28" fill="#ffffff" fill-opacity="0.96" filter="url(#cardDropShadow)"/>
      <rect x="330" y="513" width="340" height="44" rx="22" fill="${accentColor}"/>
      <text x="500" y="542" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="18" font-weight="800" fill="#ffffff" letter-spacing="1.2">${safeBrand}</text>
      <text text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="45" font-weight="800" fill="#18181b">
        ${headlineLines.map((line, i) => `<tspan x="500" y="${640 + i * 54}">${escapeXml(line)}</tspan>`).join('')}
      </text>
      ${subtitleLines.length ? `<text text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="23" font-weight="500" fill="#52525b">${subtitleLines.map((line, i) => `<tspan x="500" y="${828 + i * 32}">${escapeXml(line)}</tspan>`).join('')}</text>` : ''}
      <rect x="210" y="910" width="580" height="48" rx="24" fill="#18181b"/>
      <text x="500" y="941" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="19" font-weight="700" fill="#ffffff">${safeDomain}</text>`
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
const MAX_FAILED_CACHE_SIZE = 500;
const FAILED_URL_TTL_MS = 60_000;

function isBlockedImageHost(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host) return true;
  if (
    host === 'localhost' ||
    host === '::1' ||
    host === '0.0.0.0' ||
    host.startsWith('127.') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host === '169.254.169.254' ||
    host.startsWith('169.254.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    /^fe80:/i.test(host) ||
    /^f[cd][0-9a-f]{2}:/i.test(host) ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }
  return false;
}

function recordFailedImageUrl(url: string): void {
  if (FAILED_IMAGE_COOLDOWN.size >= MAX_FAILED_CACHE_SIZE) {
    const oldest = FAILED_IMAGE_COOLDOWN.keys().next().value;
    if (oldest) FAILED_IMAGE_COOLDOWN.delete(oldest);
  }
  FAILED_IMAGE_COOLDOWN.set(url, Date.now());
}

async function fetchPublicImageSafely(initialUrl: string, maxRedirects = 3): Promise<Response> {
  let currentUrl = initialUrl;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const parsed = new URL(currentUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('Blocked non-HTTP image protocol.');
    }
    if (isBlockedImageHost(parsed.hostname)) {
      throw new Error('Blocked private/loopback image host.');
    }
    const res = await fetch(currentUrl, {
      redirect: 'manual',
      headers: {
        'User-Agent': 'PinPilotAI/1.0 (+https://pinpilot.local; image-renderer)',
        Accept: 'image/webp,image/png,image/jpeg,image/*;q=0.8',
      },
      signal: AbortSignal.timeout(9000),
    });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      await res.body?.cancel().catch(() => {});
      if (!location || hop === maxRedirects) {
        throw new Error(`Exceeded image redirect limit (${res.status}).`);
      }
      currentUrl = new URL(location, currentUrl).toString();
      continue;
    }
    return res;
  }
  throw new Error('Exceeded image redirect limit.');
}

async function resolveImageSourceBuffer(url: string): Promise<Buffer | null> {
  if (!url || typeof url !== 'string') return null;
  try {
    if (url.startsWith('data:image')) {
      const base64Data = url.split(',')[1];
      return base64Data ? Buffer.from(base64Data, 'base64') : null;
    }
    if (url.startsWith('http://') || url.startsWith('https://')) {
      if (process.env.NODE_ENV === 'test') {
        const seed = createHash('sha256').update(url).digest();
        const c1 = `#${seed.subarray(0, 3).toString('hex')}`;
        const c2 = `#${seed.subarray(3, 6).toString('hex')}`;
        return sharp(
          Buffer.from(
            `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1200">
              <rect width="800" height="1200" fill="${c1}"/>
              <circle cx="${260 + (seed[6]! % 280)}" cy="${420 + (seed[7]! % 360)}" r="240" fill="${c2}"/>
            </svg>`,
          ),
        )
          .jpeg()
          .toBuffer();
      }
      const cachedBuffer = IMAGE_BUFFER_CACHE.get(url);
      if (cachedBuffer) return cachedBuffer;
      const failedAt = FAILED_IMAGE_COOLDOWN.get(url);
      if (failedAt && Date.now() - failedAt < FAILED_URL_TTL_MS) return null;
      const res = await fetchPublicImageSafely(url, 3);
      if (res.ok && Number(res.headers.get('content-length') || '0') <= 10 * 1024 * 1024) {
        const arr = await res.arrayBuffer();
        if (arr.byteLength <= 10 * 1024 * 1024) {
          const buf = Buffer.from(arr);
          if (IMAGE_BUFFER_CACHE.size >= MAX_IMAGE_CACHE_SIZE) {
            const oldestKey = IMAGE_BUFFER_CACHE.keys().next().value;
            if (oldestKey) IMAGE_BUFFER_CACHE.delete(oldestKey);
          }
          IMAGE_BUFFER_CACHE.set(url, buf);
          return buf;
        }
      } else {
        await res.body?.cancel().catch(() => {});
        recordFailedImageUrl(url);
      }
      return null;
    }
    const stat = await fs.stat(url);
    return stat.isFile() ? fs.readFile(url) : null;
  } catch (err: any) {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      recordFailedImageUrl(url);
    }
    console.warn(`[renderPinToPng] Background image fetch error (${url.slice(0, 50)}): ${err.message}`);
    return null;
  }
}

async function resolveDistinctImageSet(input: RenderPinInput): Promise<Buffer[]> {
  const raw: Buffer[] = [];
  if (input.imageBuffer?.length) raw.push(input.imageBuffer);
  else if (input.imageUrl) {
    const b = await resolveImageSourceBuffer(input.imageUrl);
    if (b?.length) raw.push(b);
  }
  for (const buf of input.secondaryImageBuffers ?? []) {
    if (buf?.length) raw.push(buf);
  }
  for (const u of input.secondaryImageUrls ?? []) {
    const b = await resolveImageSourceBuffer(u);
    if (b?.length) raw.push(b);
  }
  const seen = new Set<string>();
  const distinct: Buffer[] = [];
  for (const buf of raw) {
    const hash = createHash('sha256').update(buf).digest('hex');
    if (!seen.has(hash)) {
      seen.add(hash);
      distinct.push(buf);
    }
  }
  return distinct;
}

/**
 * Converts a styled 2:3 Pinterest Pin into an optimized 1000 x 1500 PNG binary Buffer.
 * Supports compositing over a real high-res photo background (Buffer or URL) with clean typographic cards.
 */
export async function renderPinToPng(input: RenderPinInput): Promise<Buffer> {
  const template = (input.templateId ? templateCache.get(input.templateId) : undefined) || PIN_TEMPLATES[0];
  const width = template.width;
  const height = template.height;

  const bgBuffer: Buffer | null =
    input.imageBuffer || (input.imageUrl ? await resolveImageSourceBuffer(input.imageUrl) : null);

  const editorialFamily = normalizeEditorialFamily(input.templateId);
  if (editorialFamily) {
    const distinctPhotos = await resolveDistinctImageSet(input);
    if (!distinctPhotos.length) throw Error('This layout needs a verified image.');
    const logoBuffer = input.brandLogoUrl ? await resolveImageSourceBuffer(input.brandLogoUrl).catch(() => null) : null;
    return renderEditorial(input, editorialFamily, distinctPhotos[0]!, distinctPhotos.slice(1), logoBuffer);
  }

  if (template.id === 'photo-collage') {
    const photos = await resolveDistinctImageSet(input);
    if (photos.length < 2) {
      throw new Error('Multi-photo collage requires at least 2 distinct verified images.');
    }
    const panes =
      photos.length >= 3
        ? [
            { buf: photos[0]!, x: 0, y: 0, w: 1000, h: 744 },
            { buf: photos[1]!, x: 0, y: 756, w: 494, h: 744 },
            { buf: photos[2]!, x: 506, y: 756, w: 494, h: 744 },
          ]
        : [
            { buf: photos[0]!, x: 0, y: 0, w: 1000, h: 744 },
            { buf: photos[1]!, x: 0, y: 756, w: 1000, h: 744 },
          ];
    const tileLayers: sharp.OverlayOptions[] = await Promise.all(
      panes.map(async (pane) => ({
        input: await sharp(pane.buf).resize(pane.w, pane.h, { fit: 'cover', position: sharp.strategy.attention }).png().toBuffer(),
        left: pane.x,
        top: pane.y,
      })),
    );
    tileLayers.push({ input: Buffer.from(renderPinOverlaySvg(input, template)), left: 0, top: 0 });
    return sharp({ create: { width, height, channels: 3, background: '#ffffff' } })
      .composite(tileLayers)
      .png({ quality: input.quality || 90, compressionLevel: 6 })
      .toBuffer();
  }

  if (template.id === 'before-after') {
    const photos = await resolveDistinctImageSet(input);
    if (!input.beforeAfterEvidence || photos.length < 2) {
      throw new Error('Before & After comparison requires documented beforeAfterEvidence and 2 distinct images.');
    }
    const leftPane = await sharp(photos[0]!).resize(494, 860, { fit: 'cover', position: sharp.strategy.attention }).png().toBuffer();
    const rightPane = await sharp(photos[1]!).resize(494, 860, { fit: 'cover', position: sharp.strategy.attention }).png().toBuffer();
    const overlaySvg = renderPinOverlaySvg(input, template);
    return sharp({ create: { width, height, channels: 3, background: '#0f172a' } })
      .composite([
        { input: leftPane, left: 0, top: 0 },
        { input: rightPane, left: 506, top: 0 },
        { input: Buffer.from(overlaySvg), left: 0, top: 0 },
      ])
      .png({ quality: input.quality || 90, compressionLevel: 6 })
      .toBuffer();
  }

  // If a background photo was successfully resolved, composite overlay on top of it
  if (bgBuffer && bgBuffer.length > 0) {
    try {
      const resizedBg = await sharp(bgBuffer)
        .resize(width, height, { fit: 'cover', position: sharp.strategy.attention })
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

/**
 * Generates a lightweight 300x450 grid thumbnail PNG from an already rendered 1000x1500 Pin buffer.
 */
export async function renderPinThumbnailFromPng(
  pngBuffer: Buffer,
  outputPath: string,
  width = 300,
  height = 450,
): Promise<{ filePath: string; width: number; height: number; fileSize: number }> {
  const thumb = await sharp(pngBuffer).resize(width, height, { fit: 'cover' }).png({ quality: 82 }).toBuffer();
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await fs.writeFile(outputPath, thumb);
  return {
    filePath: outputPath,
    width,
    height,
    fileSize: thumb.byteLength,
  };
}

/**
 * Generates a narrow mobile feed preview PNG (160x240) from an already rendered 1000x1500 Pin buffer.
 */
export async function renderPinMobilePreviewFromPng(
  pngBuffer: Buffer,
  outputPath: string,
  width = 160,
  height = 240,
): Promise<{ filePath: string; width: number; height: number; fileSize: number }> {
  const mobile = await sharp(pngBuffer).resize(width, height, { fit: 'cover' }).png({ quality: 80 }).toBuffer();
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await fs.writeFile(outputPath, mobile);
  return {
    filePath: outputPath,
    width,
    height,
    fileSize: mobile.byteLength,
  };
}

/**
 * Computes a 64-bit difference hash (dHash) visual similarity signature for near-duplicate PNG detection.
 */
export async function computePerceptualHash(buffer: Buffer): Promise<string> {
  const { data } = await sharp(buffer)
    .resize(9, 8, { fit: 'fill' })
    .grayscale()
    .raw()
    .toBuffer({ resolveWithObject: true });

  let bits = 0n;
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const left = data[row * 9 + col] ?? 0;
      const right = data[row * 9 + col + 1] ?? 0;
      bits = (bits << 1n) | (left > right ? 1n : 0n);
    }
  }
  return bits.toString(16).padStart(16, '0');
}
