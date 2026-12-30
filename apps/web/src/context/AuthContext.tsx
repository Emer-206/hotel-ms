import { createContext, useContext, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch, ApiError } from '../lib/api';

export type AuthUser = {
  id: string;
  email: string;
  employeeId?: string | null;
};

export type HotelInfo = {
  id: string;
  code: string;
  name: string;
};

export type SessionData = {
  user: AuthUser;
  hotel: HotelInfo;
  roles: string[];
  permissions: string[];
};

type AuthContextValue = {
  session: SessionData | null;
  isLoading: boolean;
  login: (input: { email: string; password: string; hotelCode?: string }) => Promise<SessionData>;
  logout: () => Promise<void>;
  hasPermission: (code: string) => boolean;
  loginError: string | null;
  isLoggingIn: boolean;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();

  const meQuery = useQuery<SessionData | null>({
    queryKey: ['auth', 'me'],
    queryFn: async () => {
      try {
        return await apiFetch<SessionData>('/api/auth/me');
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return null;
        throw err;
      }
    },
    retry: false,
    staleTime: 30_000
  });

  const loginMutation = useMutation({
    mutationFn: (input: { email: string; password: string; hotelCode?: string }) =>
      apiFetch<SessionData>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(input)
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(['auth', 'me'], data);
    }
  });

  const logoutMutation = useMutation({
    mutationFn: () => apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
    onSuccess: () => {
      queryClient.setQueryData(['auth', 'me'], null);
      queryClient.clear();
    }
  });

  const session = meQuery.data ?? null;

  const value: AuthContextValue = {
    session,
    isLoading: meQuery.isLoading,
    login: async (input) => loginMutation.mutateAsync(input),
    logout: async () => {
      await logoutMutation.mutateAsync();
    },
    hasPermission: (code) => Boolean(session?.permissions.includes(code)),
    loginError:
      loginMutation.error instanceof ApiError
        ? loginMutation.error.message
        : loginMutation.error
          ? 'Unable to sign in'
          : null,
    isLoggingIn: loginMutation.isPending
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}