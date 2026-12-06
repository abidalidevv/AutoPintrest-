/**
 * Centralized Typed API Client for PinPilot AI
 * Connects Next.js Frontend to NestJS API with HttpOnly cookie session management
 */

const EXPLICIT_PUBLIC_API_URL = (process.env.NEXT_PUBLIC_API_URL || '').trim();

function resolveBrowserApiBaseUrl(): string {
  if (typeof window === 'undefined') {
    return EXPLICIT_PUBLIC_API_URL || 'http://127.0.0.1:4000/api/v1';
  }
  // Route through Next.js same-origin /api rewrite when running locally or across LAN IPs
  // so HttpOnly cookies and CORS work consistently on localhost, 127.0.0.1, or any host IP.
  if (!EXPLICIT_PUBLIC_API_URL) {
    return '/api/v1';
  }
  try {
    const targetHost = new URL(EXPLICIT_PUBLIC_API_URL).hostname;
    if ((targetHost === 'localhost' || targetHost === '127.0.0.1') && window.location.hostname !== targetHost) {
      return '/api/v1';
    }
  } catch {
    return '/api/v1';
  }
  return EXPLICIT_PUBLIC_API_URL;
}

export const API_BASE_URL =
  EXPLICIT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

export const API_ORIGIN = API_BASE_URL.replace(/\/api\/v1\/?$/, '');

export function resolveAssetUrl(rawUrl?: string | null): string {
  if (!rawUrl) return '';
  if (rawUrl.startsWith('http://') || rawUrl.startsWith('https://') || rawUrl.startsWith('data:')) {
    return rawUrl;
  }
  const normalized = rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}`;
  if (typeof window !== 'undefined' && normalized.startsWith('/uploads/')) {
    return normalized;
  }
  return API_ORIGIN.startsWith('http') ? `${API_ORIGIN}${normalized}` : normalized;
}

export class ApiError extends Error {
  public statusCode: number;
  public details?: any;

  constructor(message: string, statusCode: number, details?: any) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.details = details;
  }
}

export interface RequestOptions extends RequestInit {
  params?: Record<string, any>;
}

export async function apiClient<T = any>(
  endpoint: string,
  options: RequestOptions = {},
): Promise<T> {
  const { params, headers, ...restOptions } = options;

  const baseUrl = resolveBrowserApiBaseUrl();
  let url = endpoint.startsWith('http')
    ? endpoint
    : `${baseUrl}${endpoint.startsWith('/') ? '' : '/'}${endpoint}`;

  if (params) {
    const searchParams = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        searchParams.append(key, String(value));
      }
    });
    const queryString = searchParams.toString();
    if (queryString) {
      url += (url.includes('?') ? '&' : '?') + queryString;
    }
  }

  const defaultHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'X-Requested-With': 'XMLHttpRequest', // CSRF mitigation
  };

  const response = await fetch(url, {
    ...restOptions,
    headers: {
      ...defaultHeaders,
      ...(headers as Record<string, string>),
    },
    // CRITICAL: include credentials for cross-origin or same-site HttpOnly cookie transfer
    credentials: 'include',
  });

  // Handle No Content (204)
  if (response.status === 204) {
    return {} as T;
  }

  const contentType = response.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');

  let body: any;
  try {
    body = isJson ? await response.json() : await response.text();
  } catch {
    body = null;
  }

  if (!response.ok) {
    const errorMessage =
      (body && typeof body === 'object' && (body.message || body.detail || body.title)) ||
      (typeof body === 'string' && body) ||
      `HTTP request failed with status ${response.status}`;

    throw new ApiError(
      Array.isArray(errorMessage) ? errorMessage.join(', ') : errorMessage,
      response.status,
      body,
    );
  }

  return body as T;
}

export const http = {
  get: <T>(endpoint: string, options?: RequestOptions) =>
    apiClient<T>(endpoint, { ...options, method: 'GET' }),

  post: <T>(endpoint: string, body?: any, options?: RequestOptions) =>
    apiClient<T>(endpoint, {
      ...options,
      method: 'POST',
      body: body ? JSON.stringify(body) : undefined,
    }),

  patch: <T>(endpoint: string, body?: any, options?: RequestOptions) =>
    apiClient<T>(endpoint, {
      ...options,
      method: 'PATCH',
      body: body ? JSON.stringify(body) : undefined,
    }),

  put: <T>(endpoint: string, body?: any, options?: RequestOptions) =>
    apiClient<T>(endpoint, {
      ...options,
      method: 'PUT',
      body: body ? JSON.stringify(body) : undefined,
    }),

  delete: <T>(endpoint: string, options?: RequestOptions) =>
    apiClient<T>(endpoint, { ...options, method: 'DELETE' }),
};
