import { describe, expect, it } from 'vitest';
import {
  renderPinToPng,
  renderPinThumbnailFromPng,
  renderPinMobilePreviewFromPng,
  EDITORIAL_LAYOUTS,
  checkContrastRatio,
  resolveEditorialFont,
  sharp,
} from '../packages/pin-render/src/index.js';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

async function makeArtwork(fillA: string, fillB: string): Promise<Buffer> {
  return sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="1100" height="1100">
        <rect width="1100" height="1100" fill="${fillA}"/>
        <circle cx="415" cy="540" r="360" fill="${fillB}"/>
      </svg>`,
    ),
  )
    .png()
    .toBuffer();
}

describe('Phase 14: Garden Editorial Prototypes, Contrast, Collage & Comparison Guards', () => {
  const base = {
    domain: 'https://gardencrafted.online/soil',
    brandName: 'Garden Crafted',
    headline: 'Growing basil',
  };

  it('renders distinct short, long and accented headlines across 1000x1500, 300x450 thumb and 160x240 narrow mobile preview', async () => {
    const imageBuffer = await makeArtwork('#345553', '#E8CC87');
    const seen = new Set<string>();
    const tempDir = await mkdtemp(path.join(os.tmpdir(), 'pp-p14-'));
    const timingsMs: Array<{ templateId: string; chars: number; ms: number }> = [];

    try {
      for (const templateId of EDITORIAL_LAYOUTS) {
        for (const headline of [
          base.headline,
          "Rosemary & basil: a cook\u2019s guide to small spaces",
          'Caf\u00e9 balcony gardens \u2014 how to choose the right plants for a very small window with afternoon sun',
        ]) {
          const started = performance.now();
          const image = await renderPinToPng({ ...base, imageBuffer, templateId, headline });
          const elapsed = Math.round(performance.now() - started);
          timingsMs.push({ templateId, chars: headline.length, ms: elapsed });

          expect(await sharp(image).metadata()).toMatchObject({ format: 'png', width: 1000, height: 1500 });

          const thumbRes = await renderPinThumbnailFromPng(image, path.join(tempDir, `${templateId}-thumb.png`));
          expect(thumbRes).toMatchObject({ width: 300, height: 450 });

          const mobileRes = await renderPinMobilePreviewFromPng(image, path.join(tempDir, `${templateId}-mobile.png`));
          expect(mobileRes).toMatchObject({ width: 160, height: 240 });

          seen.add(createHash('sha256').update(image).digest('hex'));
        }
      }
      expect(seen.size).toBe(9);
      expect(timingsMs.every((t) => t.ms >= 0 && t.ms < 15_000)).toBe(true);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  }, 45000);

  it('verifies bundled licensed fonts, deterministic fallback and WCAG contrast checks', () => {
    const fontsDir = path.resolve(process.cwd(), 'packages/pin-render/fonts');
    expect(existsSync(path.join(fontsDir, 'LICENSE.txt'))).toBe(true);
    expect(existsSync(path.join(fontsDir, 'NotoSans-Bold.ttf'))).toBe(true);
    expect(existsSync(path.join(fontsDir, 'NotoSerif-Bold.ttf'))).toBe(true);

    const serifFont = resolveEditorialFont('serif');
    expect(serifFont.family).toBe('Noto Serif');
    const fallbackFont = resolveEditorialFont('custom-unbundled-font' as any);
    expect(fallbackFont.family).toBe('Noto Sans');

    expect(checkContrastRatio('#134E4A', '#FBF5E8')).toBeGreaterThanOrEqual(4.5);
    expect(checkContrastRatio('#CCCCCC', '#FFFFFF')).toBeLessThan(3.0);
  });

  it('rejects low contrast brand colors, clipped headlines, blank backgrounds and unverified photos', async () => {
    const imageBuffer = await makeArtwork('#345553', '#E8CC87');

    for (const templateId of EDITORIAL_LAYOUTS) {
      await expect(renderPinToPng({ ...base, templateId })).rejects.toThrow(/verified image/);
      for (const size of [80, 600]) {
        const blank = await sharp({
          create: { width: size, height: size, channels: 3, background: '#fff' },
        })
          .png()
          .toBuffer();
        await expect(renderPinToPng({ ...base, templateId, imageBuffer: blank })).rejects.toThrow(
          /blank background|high-resolution/,
        );
      }
    }

    // Low contrast custom foreground/background pair must reject
    await expect(
      renderPinToPng({
        ...base,
        templateId: 'garden-cover',
        imageBuffer,
        brandColors: ['#E8E8E8', '#FFFFFF'],
      }),
    ).rejects.toThrow(/contrast/i);

    // Oversized headline (>300 chars or impossible height fit) rejects cleanly without silent clipping
    await expect(
      renderPinToPng({
        ...base,
        templateId: 'garden-gallery',
        imageBuffer,
        headline: 'Too long organic container herb garden walkthrough '.repeat(12),
      }),
    ).rejects.toThrow(/Shorten|oversized/i);
  });

  it('replaces single-photo collage and gates before-after comparisons on real evidence', async () => {
    const img1 = await makeArtwork('#345553', '#E8CC87');
    const img2 = await makeArtwork('#1E3A5F', '#D8E2CF');
    const img3 = await makeArtwork('#6E3B2B', '#FBF5E8');

    // Single-photo collage MUST fail
    await expect(
      renderPinToPng({
        ...base,
        templateId: 'photo-collage',
        imageBuffer: img1,
      }),
    ).rejects.toThrow(/collage requires/i);

    // Duplicate secondary image MUST also fail
    await expect(
      renderPinToPng({
        ...base,
        templateId: 'photo-collage',
        imageBuffer: img1,
        secondaryImageBuffers: [img1],
      }),
    ).rejects.toThrow(/distinct/i);

    // 3 distinct photos produce a real 1000x1500 collage
    const collagePng = await renderPinToPng({
      ...base,
      templateId: 'photo-collage',
      imageBuffer: img1,
      secondaryImageBuffers: [img2, img3],
    });
    expect(await sharp(collagePng).metadata()).toMatchObject({ format: 'png', width: 1000, height: 1500 });

    // Fake before-after without beforeAfterEvidence or single image MUST fail
    await expect(
      renderPinToPng({
        ...base,
        templateId: 'before-after',
        imageBuffer: img1,
      }),
    ).rejects.toThrow(/beforeAfterEvidence|comparison requires/i);

    await expect(
      renderPinToPng({
        ...base,
        templateId: 'before-after',
        imageBuffer: img1,
        secondaryImageBuffers: [img2],
        beforeAfterEvidence: false,
      }),
    ).rejects.toThrow(/beforeAfterEvidence|comparison requires/i);

    // Genuine documented before-after with 2 distinct images succeeds
    const baPng = await renderPinToPng({
      ...base,
      templateId: 'before-after',
      headline: 'Pruning overgrown basil before & after 14 days',
      imageBuffer: img1,
      secondaryImageBuffers: [img2],
      beforeAfterEvidence: true,
    });
    expect(await sharp(baPng).metadata()).toMatchObject({ format: 'png', width: 1000, height: 1500 });
  });
});
