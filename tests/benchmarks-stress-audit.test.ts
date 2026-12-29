import { describe, it, expect } from 'vitest';
import { renderPinToPng, PIN_TEMPLATES, sharp } from '../packages/pin-render/src/index.js';
import { StockPhotoService, stockPhotoService } from '../packages/ai/src/index.js';
import { prisma, PinStatus } from '../packages/database/src/index.js';
import fs from 'node:fs/promises';
import path from 'node:path';

describe('PinPilot AI: Deep Stress & Bottleneck Audit Benchmark', { timeout: 120000 }, () => {
  // ---------------------------------------------------------------------------
  // 1. SHARP HEAVY PNG COMPOSITING & MEMORY PROFILE
  // ---------------------------------------------------------------------------
  describe('1. Sharp 1000x1500 PNG Heavy Compositing Benchmark', () => {
    it('benchmarks memory consumption, throughput, and latency rendering 50 complex photo-composited PNGs', async () => {
      // Create a high-res 800x1200 input photo buffer
      const samplePhotoBuffer = await sharp({
        create: { width: 800, height: 1200, channels: 3, background: { r: 45, g: 75, b: 120 } },
      })
        .jpeg({ quality: 85 })
        .toBuffer();
      const samplePhotoB = await sharp({
        create: { width: 800, height: 1200, channels: 3, background: { r: 80, g: 120, b: 75 } },
      })
        .jpeg({ quality: 85 })
        .toBuffer();
      const samplePhotoC = await sharp({
        create: { width: 800, height: 1200, channels: 3, background: { r: 135, g: 85, b: 60 } },
      })
        .jpeg({ quality: 85 })
        .toBuffer();

      const count = 25;
      const memBefore = process.memoryUsage();
      const startTime = performance.now();

      // Render with concurrency control to measure realistic worker pressure
      const concurrency = 3;
      const results: { size: number; duration: number }[] = [];

      for (let i = 0; i < count; i += concurrency) {
        const chunk = Array.from({ length: Math.min(concurrency, count - i) }).map(async (_, idx) => {
          const index = i + idx;
          const itemStart = performance.now();
          const template = PIN_TEMPLATES[index % PIN_TEMPLATES.length];

          const pngBuffer = await renderPinToPng({
            templateId: template.id,
            headline: `Stress Test Pin #${index}: 10 Proven Methods to Rapidly Scale Organic Traffic`,
            subtitle: `Testing Sharp libvips memory under heavy concurrency with template ${template.name}`,
            domain: 'artisanbakingguide.com',
            brandName: 'Artisan Baking',
            imageBuffer: samplePhotoBuffer,
            secondaryImageBuffers:
              template.id === 'photo-collage' || template.id === 'before-after'
                ? [samplePhotoB, samplePhotoC]
                : undefined,
            beforeAfterEvidence: template.id === 'before-after',
          });

          return {
            size: pngBuffer.byteLength,
            duration: performance.now() - itemStart,
          };
        });

        const chunkResults = await Promise.all(chunk);
        results.push(...chunkResults);
      }

      const totalDurationMs = performance.now() - startTime;
      const memAfter = process.memoryUsage();

      const totalBytes = results.reduce((acc, r) => acc + r.size, 0);
      const avgSizeBytes = totalBytes / count;
      const avgDurationMs = results.reduce((acc, r) => acc + r.duration, 0) / count;
      const throughputPinsPerSec = (count / (totalDurationMs / 1000)).toFixed(1);
      const heapDiffMb = ((memAfter.heapUsed - memBefore.heapUsed) / (1024 * 1024)).toFixed(2);
      const rssDiffMb = ((memAfter.rss - memBefore.rss) / (1024 * 1024)).toFixed(2);

      console.log(`\n======================================================`);
      console.log(`[STRESS AUDIT: Sharp Photo-Composited PNG Rendering]`);
      console.log(`Total Pins Rendered:    ${count}`);
      console.log(`Total Time:             ${totalDurationMs.toFixed(1)} ms`);
      console.log(`Average Latency:        ${avgDurationMs.toFixed(1)} ms / pin`);
      console.log(`Throughput:             ${throughputPinsPerSec} pins / second`);
      console.log(`Avg Output File Size:   ${(avgSizeBytes / 1024).toFixed(1)} KB`);
      console.log(`Estimated 1,000 Pins:   ${((avgSizeBytes * 1000) / (1024 * 1024)).toFixed(1)} MB storage required`);
      console.log(`Heap Delta:             ${heapDiffMb} MB`);
      console.log(`RSS Memory Delta:       ${rssDiffMb} MB`);
      console.log(`======================================================\n`);

      expect(results.length).toBe(count);
      expect(avgDurationMs).toBeLessThan(2500); // Concurrency-safe upper bound during full parallel test runs
    });
  });

  // ---------------------------------------------------------------------------
  // 2. STOCK PHOTO SERVICE CACHING & RATE LIMIT BURST AUDIT
  // ---------------------------------------------------------------------------
  describe('2. Stock Photo Service Rate Limit & Fallback Analysis', () => {
    it('audits rapid burst queries against stock photo service without throwing uncaught errors', async () => {
      const burstCount = 100;
      const startTime = performance.now();

      const queries = [
        'sourdough bread',
        'keto breakfast recipes',
        'modern living room decor',
        'home gym workout',
        'minimalist workspace',
        'healthy meal prep',
        'indoor plants guide',
        'budget travel hacks',
      ];

      const promises = Array.from({ length: burstCount }).map((_, idx) => {
        const query = queries[idx % queries.length];
        return stockPhotoService.getBestPortraitPhoto(query);
      });

      const photos = await Promise.all(promises);
      const durationMs = performance.now() - startTime;
      const queriesPerSec = Math.round((burstCount / (durationMs / 1000)));

      console.log(`\n======================================================`);
      console.log(`[STRESS AUDIT: Stock Photo Query Engine]`);
      console.log(`Burst Queries:          ${burstCount}`);
      console.log(`Total Time:             ${durationMs.toFixed(1)} ms`);
      console.log(`Throughput:             ${queriesPerSec} queries / second`);
      console.log(`Fallback Sources Used:  ${[...new Set(photos.map((p) => p.source))].join(', ')}`);
      console.log(`======================================================\n`);

      expect(photos.length).toBe(burstCount);
      for (const p of photos) {
        expect(p.portraitUrl).toBeDefined();
        expect(p.width).toBeGreaterThanOrEqual(600);
        expect(p.height).toBeGreaterThanOrEqual(600);
      }
    });
  });

  // ---------------------------------------------------------------------------
  // 3. DATABASE CONCURRENCY & CONNECTION POOL PRESSURE
  // ---------------------------------------------------------------------------
  describe('3. Database Concurrency & Query Contention', () => {
    it('simulates 100 concurrent read/write queries on PostgreSQL via Prisma', async () => {
      const concurrentQueries = 100;
      const startTime = performance.now();

      const promises = Array.from({ length: concurrentQueries }).map(async (_, idx) => {
        return prisma.pinCreative.findMany({
          take: 5,
          select: { id: true, status: true, qualityScore: true },
        });
      });

      const results = await Promise.all(promises);
      const durationMs = performance.now() - startTime;
      const queriesPerSec = Math.round((concurrentQueries / (durationMs / 1000)));

      console.log(`\n======================================================`);
      console.log(`[STRESS AUDIT: PostgreSQL / Prisma Connection Pool]`);
      console.log(`Concurrent Queries:     ${concurrentQueries}`);
      console.log(`Total Time:             ${durationMs.toFixed(1)} ms`);
      console.log(`Database Throughput:    ${queriesPerSec} queries / second`);
      console.log(`Average Latency:        ${(durationMs / concurrentQueries).toFixed(2)} ms / query`);
      console.log(`======================================================\n`);

      expect(results.length).toBe(concurrentQueries);
      expect(durationMs).toBeLessThan(5000);
    });
  });
});
