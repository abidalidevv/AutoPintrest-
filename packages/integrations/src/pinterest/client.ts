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
}

export class PinterestClient {
  private baseUrl = 'https://api.pinterest.com/v5';

  constructor(private accessToken?: string) {}

  setAccessToken(token: string) {
    this.accessToken = token;
  }

  private async request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    if (!this.accessToken) {
      throw new Error('Pinterest access token is required.');
    }

    const response = await fetch(`${this.baseUrl}${endpoint}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.accessToken}`,
        ...options.headers,
      },
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Pinterest API Error (${response.status}): ${errorText}`);
    }

    return response.json() as Promise<T>;
  }

  async getUserAccount(): Promise<{ id: string; username: string; profile_image?: string }> {
    return this.request<{ id: string; username: string; profile_image?: string }>('/user_account');
  }

  async getBoards(): Promise<{ items: PinterestBoard[] }> {
    return this.request<{ items: PinterestBoard[] }>('/boards');
  }

  async createPin(input: CreatePinInput): Promise<PinterestPinResponse> {
    return this.request<PinterestPinResponse>('/pins', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  static buildOAuthUrl(clientId: string, redirectUri: string, state: string): string {
    const scopes = ['boards:read', 'boards:write', 'pins:read', 'pins:write', 'user_accounts:read'].join(',');
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: scopes,
      state,
    });
    return `https://www.pinterest.com/oauth/?${params.toString()}`;
  }
}
