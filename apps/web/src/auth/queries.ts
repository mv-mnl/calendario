import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api';
import { ApiError, unwrap } from '../api-error';

export const ME_KEY = ['me'];

/** Usuario actual, o null si no hay sesión. */
export function useMe() {
  return useQuery({
    queryKey: ME_KEY,
    queryFn: async () => {
      try {
        return (await unwrap(api.GET('/api/v1/auth/me'))).user;
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }
    },
    staleTime: Infinity,
  });
}

export interface Credentials {
  mode: 'login' | 'register';
  email: string;
  password: string;
}

export function useStartSession() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ mode, email, password }: Credentials) =>
      unwrap(api.POST(`/api/v1/auth/${mode}`, { body: { email, password } })),
    onSuccess: ({ user }) => queryClient.setQueryData(ME_KEY, user),
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => unwrap(api.POST('/api/v1/auth/logout')),
    onSuccess: () => {
      // Quita también los calendarios y eventos del usuario anterior.
      queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== ME_KEY[0] });
      queryClient.setQueryData(ME_KEY, null);
    },
  });
}

export function useUpdateTimezone() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (timezone: string) => unwrap(api.PATCH('/api/v1/auth/me', { body: { timezone } })),
    onSuccess: ({ user }) => queryClient.setQueryData(ME_KEY, user),
  });
}
