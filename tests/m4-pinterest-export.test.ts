import { describe, it, expect } from 'vitest';
import { PinterestClient } from '../packages/integrations/src/pinterest/client.js';
import { generateExportPack, escapeCsvField } from '../packages/integrations/src/pinterest/export-pack.js';

describe('Milestone M4: Pinterest Integration & Export Pack Utility', () => {
  describe('OAuth 2.0 Authorization Code URL Builder', () => {
    it('constructs valid Pinterest OAuth URL with required scopes and state', () => {
      const clientId = '1498123';
      const redirectUri = 'http://localhost:4000/api/v1/integrations/pinterest/callback';
      const state = 'csrf_random_state_e8f9a2b1c4';

      const url = PinterestClient.buildOAuthUrl(clientId, redirectUri, state);
      const parsed = new URL(url);

      expect(parsed.origin).toBe('https://www.pinterest.com');
      expect(parsed.pathname).toBe('/oauth/');
      expect(parsed.searchParams.get('client_id')).toBe('1498123');
      expect(parsed.searchParams.get('response_type')).toBe('code');
      expect(parsed.searchParams.get('state')).toBe(state);
      expect(parsed.searchParams.get('scope')).toContain('boards:read');
      expect(parsed.searchParams.get('scope')).toContain('pins:write');
    });
  });

  describe('CSV Escaping & Export Pack Generator', () => {
    it('escapes fields with commas, double quotes, and newlines per RFC 4180', () => {
      expect(escapeCsvField('Simple text')).toBe('Simple text');
      expect(escapeCsvField('Text, with comma')).toBe('"Text, with comma"');
      expect(escapeCsvField('Text with "quotes"')).toBe('"Text with ""quotes"""');
      expect(escapeCsvField('Line 1\nLine 2')).toBe('"Line 1\nLine 2"');
    });

    it('generates compliant Pinterest bulk-upload CSV and JSON manifest', () => {
      const pins = [
        {
          title: 'Sourdough Open Crumb Secrets, Step-by-Step',
          description: 'Learn the exact fermentation window and "hydration" formula for airy bread.',
          destinationUrl: 'https://artisanhearthbakery.com/recipes/open-crumb',
          boardName: 'Artisan Sourdough Recipes & Guides',
          imageUrl: 'https://images.unsplash.com/photo-1589367920969-ab8e050bbb04',
          altText: 'Rustic open crumb loaf',
          scheduledFor: '2026-11-20T18:00:00Z',
        },
        {
          title: 'Why Sourdough Fails: 3 Mistakes',
          description: 'Autolyse timing and gluten development tips.',
          destinationUrl: 'https://artisanhearthbakery.com/recipes/mistakes',
          boardName: 'Rustic Bread Baking Tips',
          imageUrl: 'https://images.unsplash.com/photo-1549931319-a545dcf3bc73',
          scheduledFor: '2026-11-21T19:00:00Z',
        },
      ];

      const pack = generateExportPack(pins);

      expect(pack.totalItems).toBe(2);
      expect(pack.csvContent).toContain('Title,Media URL,Pinterest board,Thumbnail,Description,Link,Publish date,Keywords');
      expect(pack.csvContent).toContain('"Sourdough Open Crumb Secrets, Step-by-Step"');
      expect(pack.csvContent).toContain('"Learn the exact fermentation window and ""hydration"" formula for airy bread."');
      expect(pack.csvContent).toContain('2026-11-20T18:00:00');

      // Check JSON manifest
      const manifest = JSON.parse(pack.jsonManifest);
      expect(manifest.totalPins).toBe(2);
      expect(manifest.generator).toContain('PinPilot');
    });
  });
});
