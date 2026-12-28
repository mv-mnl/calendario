import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { ApiError } from './api-error';
import { ME_KEY } from './auth/queries';

export function createQueryClient(): QueryClient {
  /** Si la sesión caducó, vuelve al inicio de sesión. */
  function onError(error: Error): void {
    if (error instanceof ApiError && error.status === 401 && queryClient.getQueryData(ME_KEY)) {
      queryClient.setQueryData(ME_KEY, null);
    }
  }
  const queryClient = new QueryClient({
    queryCache: new QueryCache({ onError }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: {
      queries: {
        // Repetir una petición rechazada no cambia el resultado; una caída, quizá sí.
        retry: (failures, error) => failures < 2 && !(error instanceof ApiError && error.status >= 400 && error.status < 500),
      },
    },
  });
  return queryClient;
}
