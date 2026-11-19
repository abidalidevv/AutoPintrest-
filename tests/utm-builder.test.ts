import { describe, it, expect } from 'vitest';
import { buildTrackedUrl, applyTemplate } from '../packages/analytics/src/utm-builder.js';

describe('UTM Attribution URL Builder', () => {
  it('correctly builds destination URL with full UTM parameters', () => {
    const canonical = 'https://artisanhearthbakery.com/recipes/rustic-sourdough';
    const tracked = buildTrackedUrl(canonical, {
      source: 'pinterest',
      medium: 'organic',
      campaign: 'sourdough-evergreen',
      content: 'crt_demo_001',
    });

    const parsed = new URL(tracked);
    expect(parsed.origin).toBe('https://artisanhearthbakery.com');
    expect(parsed.pathname).toBe('/recipes/rustic-sourdough');
    expect(parsed.searchParams.get('utm_source')).toBe('pinterest');
    expect(parsed.searchParams.get('utm_medium')).toBe('organic');
    expect(parsed.searchParams.get('utm_campaign')).toBe('sourdough-evergreen');
    expect(parsed.searchParams.get('utm_content')).toBe('crt_demo_001');
  });

  it('preserves existing query parameters on destination URL', () => {
    const canonical = 'https://example.com/product?category=baking&ref=blog';
    const tracked = buildTrackedUrl(canonical, {
      source: 'pinterest',
      medium: 'organic',
    });

    const parsed = new URL(tracked);
    expect(parsed.searchParams.get('category')).toBe('baking');
    expect(parsed.searchParams.get('ref')).toBe('blog');
    expect(parsed.searchParams.get('utm_source')).toBe('pinterest');
  });

  it('correctly interpolates custom UTM templates', () => {
    const template = 'utm_source=pinterest&utm_medium=social&utm_campaign={campaign}&utm_content={pin_id}';
    const result = applyTemplate(template, {
      campaign: 'autumn-living',
      pin_id: 'pin_9841',
    });

    expect(result).toBe('utm_source=pinterest&utm_medium=social&utm_campaign=autumn-living&utm_content=pin_9841');
  });
});
