import { describe, it, expect } from 'vitest';
import { evaluateQualityGate } from '../packages/ai/src/quality-gate.js';

describe('Milestone M5: Automated Quality Gate (0–100 Scoring)', () => {
  const mockHealthyArticle = `
    How to Get an Open Crumb in Sourdough Bread.
    Dough hydration, autolyse timing, gluten development, and steam baking techniques.
    Learn the exact fermentation window and fold timing for that custardy, open-crumb sourdough bread.
  `;

  it('awards high score (>= 88) to compliant creative with good keyword placement', () => {
    const result = evaluateQualityGate({
      title: 'Sourdough Open Crumb Secrets: The 5-Step Guide',
      description: 'Discover the exact hydration percentages and coil fold schedule to achieve an airy, custardy open crumb in your sourdough bread at home.',
      destinationUrl: 'https://artisanhearthbakery.com/recipes/open-crumb',
      articleText: mockHealthyArticle,
      primaryKeyword: 'Sourdough Open Crumb',
      imageDimensions: { width: 1000, height: 1500 }, // 2:3 ratio
      isDestinationHealthy: true,
      isDuplicateImage: false,
    });

    expect(result.totalScore).toBeGreaterThanOrEqual(88);
    expect(result.hardFails).toHaveLength(0);
    expect(result.isAutoApprovable).toBe(true);
    expect(result.technicalScore).toBe(5);
    expect(result.originalityScore).toBe(10);
  });

  it('triggers hard-fail and blocks auto-approval when destination URL is broken', () => {
    const result = evaluateQualityGate({
      title: 'Sourdough Open Crumb Secrets: The 5-Step Guide',
      description: 'Airy bread formula.',
      destinationUrl: 'https://artisanhearthbakery.com/broken-page',
      articleText: mockHealthyArticle,
      imageDimensions: { width: 1000, height: 1500 },
      isDestinationHealthy: false, // 404 or noindex
    });

    expect(result.hardFails.length).toBeGreaterThan(0);
    expect(result.hardFails[0]).toContain('Destination URL failed health pre-flight check');
    expect(result.isAutoApprovable).toBe(false);
  });

  it('triggers hard-fail when title exceeds 100 characters', () => {
    const longTitle = 'This is an excessively long title for a Pinterest Pin that definitely exceeds one hundred characters in total length for testing';
    expect(longTitle.length).toBeGreaterThan(100);

    const result = evaluateQualityGate({
      title: longTitle,
      description: 'Normal description.',
      destinationUrl: 'https://artisanhearthbakery.com/recipes/open-crumb',
      articleText: mockHealthyArticle,
      imageDimensions: { width: 1000, height: 1500 },
      isDestinationHealthy: true,
    });

    expect(result.hardFails.some((hf) => hf.includes('Title exceeds Pinterest limit'))).toBe(true);
    expect(result.isAutoApprovable).toBe(false);
  });

  it('triggers hard-fail when duplicate image perceptual hash is flagged', () => {
    const result = evaluateQualityGate({
      title: 'Sourdough Bread Scoring Ideas',
      description: 'Classic scoring ideas.',
      destinationUrl: 'https://artisanhearthbakery.com/recipes/open-crumb',
      articleText: mockHealthyArticle,
      imageDimensions: { width: 1000, height: 1500 },
      isDestinationHealthy: true,
      isDuplicateImage: true,
    });

    expect(result.hardFails).toContain('Perceptual hash collision: Image duplicates a recently published creative.');
    expect(result.isAutoApprovable).toBe(false);
    expect(result.originalityScore).toBe(0);
  });
});
