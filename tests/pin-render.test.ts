import { describe, it, expect } from 'vitest';
import { renderPinToSvg, PIN_TEMPLATES } from '../packages/pin-render/src/index.js';

describe('Pin Graphic Template Renderer', () => {
  it('loads 8 distinct template styles conforming to 2:3 Pinterest aspect ratio (1000x1500)', () => {
    expect(PIN_TEMPLATES.length).toBeGreaterThanOrEqual(8);
    for (const t of PIN_TEMPLATES) {
      expect(t.aspectRatio).toBe('2:3');
      expect(t.width).toBe(1000);
      expect(t.height).toBe(1500);
      expect(t.backgroundColor).toBeDefined();
      expect(t.textColor).toBeDefined();
    }
  });

  it('renders SVG graphic with correct dimensions, brand badge, and headline', () => {
    const result = renderPinToSvg({
      templateId: 'editorial-magazine',
      headline: 'The Ultimate Sourdough Starter Revival Guide',
      subtitle: 'Restore sweet yeast vitality in 48 hours',
      domain: 'artisanhearthbakery.com',
      brandName: 'Artisan Hearth Bakery',
    });

    expect(result.width).toBe(1000);
    expect(result.height).toBe(1500);
    expect(result.mimeType).toBe('image/svg+xml');
    expect(result.svg).toContain('viewBox="0 0 1000 1500"');
    expect(result.svg).toContain('The Ultimate Sourdough Starter Revival Guide');
    expect(result.svg).toContain('ARTISAN HEARTH BAKERY');
    expect(result.svg.toLowerCase()).toContain('artisanhearthbakery.com');
  });

  it('escapes unsafe XML/HTML entities to prevent XSS or SVG injection', () => {
    const result = renderPinToSvg({
      templateId: 'headline-hero',
      headline: 'Bread <script>alert("hack")</script> & "Cookies"',
      domain: 'baking.com',
    });

    expect(result.svg).not.toContain('<script>');
    expect(result.svg).toContain('&lt;script&gt;');
    expect(result.svg).toContain('&amp;');
    expect(result.svg).toContain('&quot;Cookies&quot;');
  });
});
