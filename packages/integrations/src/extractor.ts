import crypto from 'crypto';
import { safeFetch } from './ssrf-guard.js';

export interface ExtractedArticle {
  canonicalUrl: string;
  title: string;
  excerpt: string;
  content: string;
  legacyContent?: string;
  headings: string[];
  featuredImage?: string | null;
  author?: string | null;
  publishDate?: string | null;
  wordCount: number;
  contentHash: string;
  healthStatus: 'HEALTHY' | 'WARNING' | 'ERROR';
  healthMessage?: string;
}

export function computeContentHash(canonicalUrl: string, title: string, content: string): string {
  const normalized = `${canonicalUrl.trim().toLowerCase()}|${title.trim()}|${content.trim().slice(0, 5000)}`;
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

const NAMED_HTML_ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  rsquo: "'",
  lsquo: "'",
  ldquo: '"',
  rdquo: '"',
  hellip: '...',
  ndash: '-',
  mdash: '-',
  laquo: '"',
  raquo: '"',
};

export function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : _;
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : _;
    })
    .replace(/&([a-z]+);/gi, (full, name) => NAMED_HTML_ENTITIES[name.toLowerCase()] ?? full);
}

function withoutBoilerplate(html: string): string {
  return html
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
    .replace(/<nav\b[^<]*(?:(?!<\/nav>)<[^<]*)*<\/nav>/gi, '')
    .replace(/<footer\b[^<]*(?:(?!<\/footer>)<[^<]*)*<\/footer>/gi, '')
    .replace(/<header\b[^<]*(?:(?!<\/header>)<[^<]*)*<\/header>/gi, '');
}

export function cleanHtmlText(html: string): string {
  const stripped = withoutBoilerplate(html).replace(/<[^>]+>/g, ' ');

  // Decode twice cleanly in case WordPress REST/RSS double-encoded entities like &amp;#8217;
  return decodeHtmlEntities(decodeHtmlEntities(stripped)).replace(/\s+/g, ' ').trim();
}

// Carry the old flattened text during migration so formatting alone does not trigger Auto Drafts.
export function articleBody(raw: string, flat = cleanHtmlText(raw)): { content: string; legacyContent?: string } {
  const html = /&lt;ol\b/i.test(raw) ? decodeHtmlEntities(raw) : raw;
  if (!/<ol\b|(?:^|[\r\n>])\s*(?:step\s+)?1[).:-]\s/i.test(html)) return { content: flat };
  const lists: (number | null)[] = [];
  const text = withoutBoilerplate(html).replace(/<(\/?)(ol|ul|li|p|br|h[1-6])\b[^>]*>/gi, (_, closing, tag) => {
    const kind = tag.toLowerCase();
    if (kind === 'ol' || kind === 'ul') {
      if (closing) lists.pop();
      else lists.push(kind === 'ol' ? 0 : null);
    } else if (kind === 'li' && !closing) {
      const count = lists.at(-1);
      if (count != null) {
        lists[lists.length - 1] = count + 1;
        return '\n' + (count + 1) + '. ';
      }
    } else if (kind === 'p' && lists.length) return ' ';
    return '\n';
  });
  const content = text.replace(/(\n\d+\. )\s*(?=\S)/g, '$1')
    .split(/\r?\n/).map(line => cleanHtmlText(line)).filter(Boolean).join('\n');
  return /(?:^|\n)(?:step\s+)?1[).:-]\s/i.test(content) && content !== flat
    ? { content, legacyContent: flat } : { content: flat };
}

export function extractHeadings(html: string): string[] {
  const headings: string[] = [];
  const matches = html.matchAll(/<h[2-3][^>]*>(.*?)<\/h[2-3]>/gi);
  for (const match of matches) {
    const text = cleanHtmlText(match[1]);
    if (text) headings.push(text);
  }
  return headings;
}

export async function checkUrlHealth(url: string): Promise<{ isHealthy: boolean; status: number; message?: string }> {
  try {
    const res = await safeFetch(url);
    if (!res.ok) {
      return { isHealthy: false, status: res.status, message: `HTTP status ${res.status} returned.` };
    }

    const html = await res.text();
    if (html.toLowerCase().includes('<meta name="robots" content="noindex"')) {
      return { isHealthy: false, status: res.status, message: 'Page is marked with robots noindex.' };
    }

    return { isHealthy: true, status: res.status };
  } catch (err: any) {
    return { isHealthy: false, status: 0, message: err.message };
  }
}

export async function extractArticleFromHtml(url: string, rawHtml?: string): Promise<ExtractedArticle> {
  let html = rawHtml;
  let healthStatus: 'HEALTHY' | 'WARNING' | 'ERROR' = 'HEALTHY';
  let healthMessage: string | undefined = undefined;

  // Single-pass network fetch (Optimized: eliminates redundant 2x fetch)
  if (!html) {
    try {
      const response = await safeFetch(url);
      if (!response.ok) {
        healthStatus = 'ERROR';
        healthMessage = `HTTP status ${response.status} returned.`;
      }
      html = await response.text();
      if (html.toLowerCase().includes('<meta name="robots" content="noindex"')) {
        healthStatus = 'ERROR';
        healthMessage = 'Page is marked with robots noindex.';
      }
    } catch (err: any) {
      healthStatus = 'ERROR';
      healthMessage = err.message;
      html = '';
    }
  }

  // Extract Title
  const titleMatch = html.match(/<title[^>]*>(.*?)<\/title>/i) || html.match(/<h1[^>]*>(.*?)<\/h1>/i);
  const title = titleMatch ? cleanHtmlText(titleMatch[1]).split('|')[0].split(' - ')[0].trim() : 'Extracted Article';

  // Extract Featured Image (og:image or first big image)
  const ogImageMatch = html.match(/<meta\s+property=["']og:image["']\s+content=["']([^"']+)["']/i);
  const featuredImage = ogImageMatch ? ogImageMatch[1] : null;

  // Clean body and headings
  const { content, legacyContent } = articleBody(html);
  const headings = extractHeadings(html);
  const excerpt = content.slice(0, 280) + '...';
  const wordCount = content.split(/\s+/).filter(Boolean).length;
  const contentHash = computeContentHash(url, title, content);

  return {
    canonicalUrl: url,
    title,
    excerpt,
    content,
    legacyContent,
    headings,
    featuredImage,
    wordCount,
    contentHash,
    healthStatus,
    healthMessage,
  };
}
