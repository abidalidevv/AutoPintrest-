import { safeFetch } from '../ssrf-guard.js';

export interface WordPressPost {
  id: number;
  date: string;
  link: string;
  title: { rendered: string };
  content: { rendered: string };
  excerpt: { rendered: string };
  jetpack_featured_media_url?: string;
  _embedded?: {
    'wp:featuredmedia'?: Array<{
      source_url?: string;
    }>;
  };
}

export class WordPressClient {
  constructor(private wpRestBaseUrl: string) {}

  async fetchRecentPosts(page = 1, perPage = 50): Promise<WordPressPost[]> {
    const cleanBase = this.wpRestBaseUrl.replace(/\/$/, '');
    const url = `${cleanBase}/wp/v2/posts?page=${page}&per_page=${perPage}&_embed=1`;
    const response = await safeFetch(url);

    if (!response.ok) {
      throw new Error(`WordPress REST API error (${response.status}): ${await response.text()}`);
    }

    return response.json() as Promise<WordPressPost[]>;
  }

  /**
   * Fetches all recent posts across paginated WordPress REST pages (up to maxPages * perPage).
   */
  async fetchAllRecentPosts(maxPages = 6, perPage = 50): Promise<WordPressPost[]> {
    const cleanBase = this.wpRestBaseUrl.replace(/\/$/, '');
    const allPosts: WordPressPost[] = [];

    for (let page = 1; page <= maxPages; page++) {
      const url = `${cleanBase}/wp/v2/posts?page=${page}&per_page=${perPage}&_embed=1`;
      const response = await safeFetch(url);
      if (!response.ok) {
        if (page === 1) {
          throw new Error(`WordPress REST API error (${response.status}): ${await response.text()}`);
        }
        break;
      }

      const batch = (await response.json()) as WordPressPost[];
      if (!Array.isArray(batch) || batch.length === 0) break;
      allPosts.push(...batch);

      const totalPages = Number(response.headers.get('x-wp-totalpages') || '1');
      if (Number.isFinite(totalPages) && page >= totalPages) break;
      if (batch.length < perPage) break;
    }

    return allPosts;
  }
}
