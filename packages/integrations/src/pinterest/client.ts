export interface PinterestBoard {
  id: string;
  name: string;
  description?: string;
  privacy: 'PUBLIC' | 'PROTECTED' | 'SECRET';
  pin_count?: number;
}

export interface CreatePinInput {
  board_id: string;
  title: string;
  description: string;
  link: string;
  alt_text?: string;
  media_source: {
    source_type: 'image_url';
    url: string;
  };
}

export interface PinterestPinResponse {
  id: string;
  title: string;
  description: string;
  link: string;
  board_id: string;
  created_at: string;
  alt_text?: string;
}

export interface OAuthTokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number; // e.g. 2592000 (30 days)
  scope: string;
  refresh_token?: string;
  refresh_token_expires_in?: number; // e.g. 31536000 (365 days)
}

export interface RateLimitInfo {
  limit: number;
  remaining: number;
  resetSeconds: number;
}

export class PinterestApiError extends Error {
  constructor(
    message: string,
    public statusCode: number,
    public retryAfterMs?: number,
    public rateLimit?: RateLimitInfo,
    public rawBody?: string
  ) {
    super(message);
    this.name = 'PinterestApiError';
  }
}

export class PinterestClient {
  private baseUrl = 'https://api.pinterest.com/v5';
  private lastRateLimit?: RateLimitInfo;

  constructor(private accessToken?: string) {}

  setAccessToken(token: string) {
    this.accessToken = token;
  }

  getRateLimitInfo(): RateLimitInfo | undefined {
    return this.lastRateLimit;
  }

  private parseRateLimits(headers: Headers): void {
    const limit = headers.get('x-ratelimit-limit');
    const remaining = headers.get('x-ratelimit-remaining');
    const reset = headers.get('x-ratelimit-reset');

    if (limit && remaining) {
      this.lastRateLimit = {
        limit: parseInt(limit, 10),
        remaining: parseInt(remaining, 10),
        resetSeconds: reset ? parseInt(reset, 10) : 3600,
      };
    }
  }

  private async request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    if (!this.accessToken) {
      throw new PinterestApiError('Pinterest access token is required.', 401);
    }

    const response = await fetch(`${this.baseUrl}${endpoint}`, {
      ...options,
      signal: options.signal ?? AbortSignal.timeout(15000),
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.accessToken}`,
        ...options.headers,
      },
    });

    this.parseRateLimits(response.headers);

    if (!response.ok) {
      const errorText = await response.text();
      let retryAfterMs: number | undefined;

      const retryAfterHeader = response.headers.get('retry-after');
      if (retryAfterHeader) {
        const ms = /^\d+$/.test(retryAfterHeader) ? Number(retryAfterHeader) * 1000 : Date.parse(retryAfterHeader) - Date.now();
        if (Number.isFinite(ms) && ms >= 0) retryAfterMs = ms;
      } else if (response.status === 429) {
        retryAfterMs = 60000; // default 1 min on 429 if no header
      }

      throw new PinterestApiError(
        `Pinterest API Error (${response.status})`,
        response.status,
        retryAfterMs,
        this.lastRateLimit,
        errorText
      );
    }

    return response.json() as Promise<T>;
  }

  async getUserAccount(): Promise<{ id: string; username: string; profile_image?: string }> {
    return this.request<{ id: string; username: string; profile_image?: string }>('/user_account');
  }

  async getBoards(): Promise<{ items: PinterestBoard[] }> {
    const items: PinterestBoard[] = [];
    const seen = new Set<string>();
    let bookmark: string | undefined;
    do {
      const route = bookmark ? '/boards?' + new URLSearchParams({ bookmark }) : '/boards';
      const page: { items: PinterestBoard[]; bookmark?: string | null } = await this.request(route);
      if (!Array.isArray(page.items) || page.items.some(b => !b?.id || !b.name)) {
        throw new Error('Invalid board page.');
      }
      items.push(...page.items);
      if (page.bookmark != null && typeof page.bookmark !== 'string') throw new Error('Invalid board cursor.');
      bookmark = page.bookmark || undefined;
      if (bookmark && seen.has(bookmark)) throw new Error('Repeated board cursor.');
      if (bookmark) seen.add(bookmark);
    } while (bookmark);
    return { items };
  }

  async createPin(input: CreatePinInput): Promise<PinterestPinResponse> {
    return this.request<PinterestPinResponse>('/pins', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  // ---------------------------------------------------------------------------
  // Static OAuth 2.0 Utilities
  // ---------------------------------------------------------------------------

  /**
   * Generates authorization URL with minimum required scopes.
   * Scopes: boards:read, pins:read, pins:write, user_accounts:read
   */
  static buildOAuthUrl(clientId: string, redirectUri: string, state: string): string {
    const scopes = ['boards:read', 'pins:read', 'pins:write', 'user_accounts:read'].join(',');
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: scopes,
      state,
    });
    return `https://www.pinterest.com/oauth/?${params.toString()}`;
  }

  /**
   * Exchanges authorization code for OAuth 2.0 access & refresh tokens.
   */
  static async exchangeCodeForTokens(
    clientId: string,
    clientSecret: string,
    code: string,
    redirectUri: string
  ): Promise<OAuthTokenResponse> {
    const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
    });

    const response = await fetch('https://api.pinterest.com/v5/oauth/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: `Basic ${basicAuth}`,
      },
      body: body.toString(),
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      throw new PinterestApiError(`Pinterest OAuth Token Exchange Failed (${response.status})`, response.status);
    }

    return response.json() as Promise<OAuthTokenResponse>;
  }

  /**
   * Refreshes expired access token using the stored refresh token.
   */
  static async refreshAccessToken(
    clientId: string,
    clientSecret: string,
    refreshToken: string
  ): Promise<OAuthTokenResponse> {
    const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    });

    const response = await fetch('https://api.pinterest.com/v5/oauth/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: `Basic ${basicAuth}`,
      },
      body: body.toString(),
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      throw new PinterestApiError(`Pinterest OAuth Token Refresh Failed (${response.status})`, response.status);
    }

    return response.json() as Promise<OAuthTokenResponse>;
  }
}
