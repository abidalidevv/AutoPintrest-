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
    'wp:term'?: Array<Array<{taxonomy:string; name:string; slug?:string}>>;
    'wp:featuredmedia'?: Array<{
      source_url?: string;
    }>;
  };
}

export interface WordPressFetchResult {
  posts: WordPressPost[];
  pagesFetched: number;
  lastCompletedPage: number;
  nextResumePage: number | null;
  totalPagesHeader: number | null;
  completed: boolean;
  failedPage: number | null;
  errorMessage?: string;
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
   * Resumable WordPress REST pagination supporting missing total-pages headers and partial recovery.
   */
  async fetchPostsWithResume(options?: {
    startPage?: number;
    maxPages?: number;
    perPage?: number;
    allowPartial?: boolean;
  }): Promise<WordPressFetchResult> {
    const startPage = Math.max(1, options?.startPage ?? 1);
    const maxPages = Math.max(1, options?.maxPages ?? 50);
    const perPage = Math.min(Math.max(1, options?.perPage ?? 50), 100);
    const allowPartial = options?.allowPartial ?? true;

    const cleanBase = this.wpRestBaseUrl.replace(/\/$/, '');
    const allPosts: WordPressPost[] = [];
    let pagesFetched = 0;
    let lastCompletedPage = startPage - 1;
    let totalPagesHeader: number | null = null;
    let completed = true;
    let failedPage: number | null = null;
    let errorMessage: string | undefined;

    for (let offset = 0; offset < maxPages; offset++) {
      const page = startPage + offset;
      const url = `${cleanBase}/wp/v2/posts?page=${page}&per_page=${perPage}&_embed=1`;
      let response: Response;
      try {
        response = await safeFetch(url);
      } catch (err: any) {
        if (page === 1 && !allowPartial) throw err;
        completed = false;
        failedPage = page;
        errorMessage = err?.message || 'WordPress REST fetch error';
        break;
      }

      if (!response.ok) {
        const msg = `WordPress REST API error (${response.status}): ${await response.text().catch(() => '')}`;
        if (page === 1 && pagesFetched === 0 && !allowPartial) {
          throw new Error(msg);
        }
        completed = false;
        failedPage = page;
        errorMessage = msg;
        break;
      }

      const rawTotalPages = response.headers.get('x-wp-totalpages');
      if (rawTotalPages) {
        const parsedTotal = Number(rawTotalPages);
        if (Number.isFinite(parsedTotal) && parsedTotal > 0) {
          totalPagesHeader = parsedTotal;
        }
      }

      const batch = (await response.json()) as WordPressPost[];
      if (!Array.isArray(batch) || batch.length === 0) {
        break;
      }

      allPosts.push(...batch);
      pagesFetched++;
      lastCompletedPage = page;

      if (totalPagesHeader !== null && page >= totalPagesHeader) {
        break;
      }
      if (batch.length < perPage) {
        break;
      }
    }

    const hitPageCap =
      completed &&
      pagesFetched >= maxPages &&
      (totalPagesHeader === null || lastCompletedPage < totalPagesHeader);
    if (hitPageCap) {
      completed = false;
    }

    return {
      posts: allPosts,
      pagesFetched,
      lastCompletedPage,
      nextResumePage: failedPage ?? (hitPageCap ? lastCompletedPage + 1 : null),
      totalPagesHeader,
      completed,
      failedPage,
      errorMessage,
    };
  }

  /**
   * Fetches all recent posts across paginated WordPress REST pages (up to maxPages * perPage).
   */
  async fetchAllRecentPosts(maxPages = 50, perPage = 50): Promise<WordPressPost[]> {
    const res = await this.fetchPostsWithResume({ maxPages, perPage, allowPartial: true });
    return res.posts;
  }
}
