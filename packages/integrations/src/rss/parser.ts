import { safeFetch } from '../ssrf-guard.js';
import { cleanHtmlText } from '../extractor.js';

export interface FeedItem {
  title: string;
  link: string;
  description: string;
  pubDate?: string;
  author?: string;
}

export class RssParser {
  async parseFeed(feedUrl: string): Promise<FeedItem[]> {
    const response = await safeFetch(feedUrl);
    if (!response.ok) {
      throw new Error(`Failed to fetch RSS feed (${response.status})`);
    }

    const xml = await response.text();
    const items: FeedItem[] = [];

    // Lightweight XML item extractor for high performance
    const itemMatches = xml.match(/<item>([\s\S]*?)<\/item>/gi) || xml.match(/<entry>([\s\S]*?)<\/entry>/gi) || [];

    for (const match of itemMatches) {
      const titleMatch = match.match(/<title(?:[^>]*)>([\s\S]*?)<\/title>/i);
      const linkMatch = match.match(/<link(?:[^>]*)>([\s\S]*?)<\/link>/i) || match.match(/<link[^>]*href=["']([^"']*)["']/i);
      const descMatch =
        match.match(/<description(?:[^>]*)>([\s\S]*?)<\/description>/i) ||
        match.match(/<content(?:[^>]*)>([\s\S]*?)<\/content>/i) ||
        match.match(/<summary(?:[^>]*)>([\s\S]*?)<\/summary>/i);
      const pubDateMatch = match.match(/<pubDate(?:[^>]*)>([\s\S]*?)<\/pubDate>/i) || match.match(/<updated(?:[^>]*)>([\s\S]*?)<\/updated>/i);

      const stripCdata = (str?: string | null) => (str ? str.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, '$1').trim() : '');

      const title = cleanHtmlText(stripCdata(titleMatch?.[1]));
      const link = stripCdata(linkMatch?.[1]);
      const description = cleanHtmlText(stripCdata(descMatch?.[1]));

      if (title && link) {
        items.push({
          title,
          link,
          description,
          pubDate: pubDateMatch?.[1] ? new Date(pubDateMatch[1]).toISOString() : undefined,
        });
      }
    }

    return items;
  }
}
