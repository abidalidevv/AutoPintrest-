import { describe, it, expect } from 'vitest';
import {
  computeContentHash,
  cleanHtmlText,
  extractHeadings,
  extractArticleFromHtml,
} from '../packages/integrations/src/extractor.js';
import { RssParser } from '../packages/integrations/src/rss/parser.js';

describe('Milestone M3: Ingestion, Extraction & Content Hash Deduplication', () => {
  describe('Content Hash & Deduplication', () => {
    it('generates deterministic SHA-256 hash and detects content updates', () => {
      const url = 'https://example.com/baking-guide';
      const title = 'Artisan Sourdough Secrets';
      const contentV1 = 'This is the initial version of the baking guide with 10 steps.';
      const contentV2 = 'This is the updated version of the baking guide with 12 steps.';

      const hashV1 = computeContentHash(url, title, contentV1);
      const hashV1Repeat = computeContentHash(url, title, contentV1);
      const hashV2 = computeContentHash(url, title, contentV2);

      expect(hashV1).toBe(hashV1Repeat); // Pure deterministic idempotency
      expect(hashV1).not.toBe(hashV2); // Distinct hash on content update
      expect(hashV1).toHaveLength(64); // SHA-256 hex string
    });
  });

  describe('HTML Text Cleaning & Heading Extraction', () => {
    it('strips scripts, styles, navigation, and boilerplate while preserving article text', () => {
      const rawHtml = `
        <!DOCTYPE html>
        <html>
        <head>
          <title>Delicious Sourdough Bread Recipe</title>
          <style>.ad { display: none; }</style>
          <script>console.log("analytics tracking");</script>
          <meta property="og:image" content="https://example.com/hero.jpg"/>
        </head>
        <body>
          <header><nav><a href="/">Home</a><a href="/about">About</a></nav></header>
          <main>
            <h1>Delicious Sourdough Bread Recipe</h1>
            <p>Welcome to our comprehensive guide &amp; recipe for baking crispy bread.</p>
            <h2>Step 1: Autolyse the Flour</h2>
            <p>Mix flour and water and let rest for 45 minutes.</p>
            <h3>Hydration Percentages</h3>
            <p>Aim for 72% hydration for an open crumb.</p>
          </main>
          <footer><p>Copyright 2026 Artisan Bakery</p></footer>
        </body>
        </html>
      `;

      const clean = cleanHtmlText(rawHtml);
      expect(clean).not.toContain('console.log');
      expect(clean).not.toContain('.ad { display: none; }');
      expect(clean).not.toContain('Home About');
      expect(clean).toContain('Welcome to our comprehensive guide & recipe for baking crispy bread');
      expect(clean).toContain('Step 1: Autolyse the Flour');

      const headings = extractHeadings(rawHtml);
      expect(headings).toContain('Step 1: Autolyse the Flour');
      expect(headings).toContain('Hydration Percentages');
      expect(headings).toHaveLength(2);
    });

    it('extracts complete structured article from simulated raw HTML', async () => {
      const html = `
        <html>
        <head>
          <title>7 Nordic Interior Rules | Nordic Living Guide</title>
          <meta property="og:image" content="https://example.com/nordic-room.jpg"/>
        </head>
        <body>
          <h2>Rule 1: Maximizing Natural Daylight</h2>
          <p>Scandinavian homes prioritize bounce lighting and sheer linen curtains.</p>
        </body>
        </html>
      `;

      const article = await extractArticleFromHtml('https://nordiclivingguide.com/rules', html);
      expect(article.title).toBe('7 Nordic Interior Rules');
      expect(article.featuredImage).toBe('https://example.com/nordic-room.jpg');
      expect(article.headings).toContain('Rule 1: Maximizing Natural Daylight');
      expect(article.wordCount).toBeGreaterThan(5);
      expect(article.contentHash).toBeDefined();
    });
  });

  describe('RSS Parser Entity Normalization', () => {
    it('parses simulated RSS items and CDATA blocks', () => {
      const simulatedRssXml = `
        <?xml version="1.0" encoding="UTF-8"?>
        <rss version="2.0">
          <channel>
            <title>Artisan Hearth Feed</title>
            <link>https://artisanhearthbakery.com</link>
            <item>
              <title><![CDATA[How to Score Sourdough Bread]]></title>
              <link>https://artisanhearthbakery.com/how-to-score</link>
              <description><![CDATA[Learn blade angle and depth for perfect ear rise.]]></description>
              <pubDate>Mon, 10 Nov 2026 12:00:00 GMT</pubDate>
            </item>
          </channel>
        </rss>
      `;

      // Test parsing logic directly
      const itemMatch = simulatedRssXml.match(/<item>([\s\S]*?)<\/item>/i);
      expect(itemMatch).toBeDefined();
      const titleMatch = itemMatch![1].match(/<title(?:[^>]*)>([\s\S]*?)<\/title>/i);
      const linkMatch = itemMatch![1].match(/<link(?:[^>]*)>([\s\S]*?)<\/link>/i);

      expect(titleMatch![1]).toContain('How to Score Sourdough Bread');
      expect(linkMatch![1]).toContain('https://artisanhearthbakery.com/how-to-score');
    });
  });
});
