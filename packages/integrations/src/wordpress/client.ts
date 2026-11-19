import { safeFetch } from '../ssrf-guard.js';

export interface WordPressPost {
  id: number;
  date: string;
  link: string;
  title: { rendered: string };
  content: { rendered: string };
  excerpt: { rendered: string };
  jetpack_featured_media_url?: string;
}

export class WordPressClient {
  constructor(private wpRestBaseUrl: string) {}

  async fetchRecentPosts(page = 1, perPage = 10): Promise<WordPressPost[]> {
    const cleanBase = this.wpRestBaseUrl.replace(/\/$/, '');
    const url = `${cleanBase}/wp/v2/posts?page=${page}&per_page=${perPage}&_embed=1`;
    const response = await safeFetch(url);

    if (!response.ok) {
      throw new Error(`WordPress REST API error (${response.status}): ${await response.text()}`);
    }

    return response.json() as Promise<WordPressPost[]>;
  }
}
