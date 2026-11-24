import { http } from '../api-client';

export interface UserProfile {
  id: string;
  email: string;
  fullName: string | null;
  role: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AuthResponse {
  success: boolean;
  user: UserProfile;
}

export const authApi = {
  login: async (email: string, password: string): Promise<AuthResponse> => {
    return http.post<AuthResponse>('/auth/login', { email, password });
  },

  logout: async (): Promise<{ success: boolean; message: string }> => {
    return http.post<{ success: boolean; message: string }>('/auth/logout');
  },

  getMe: async (): Promise<{ user: UserProfile }> => {
    return http.get<{ user: UserProfile }>('/auth/me');
  },
};
