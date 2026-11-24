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

  // SVG representation with responsive text card overlay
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

    <!-- Headline (Wrapped simulation via foreignObject or styled text) -->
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

/**
 * Converts a styled 2:3 Pinterest Pin into an optimized 1000 x 1500 PNG binary Buffer.
 */
export async function renderPinToPng(input: RenderPinInput): Promise<Buffer> {
  const { svg, width, height } = renderPinToSvg(input);
  return await sharp(Buffer.from(svg))
    .resize(width, height)
    .png({ quality: input.quality || 90, compressionLevel: 8 })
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
