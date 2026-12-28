import { QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { createQueryClient } from '../src/query-client';

export function renderWithQueries(element: ReactElement) {
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false } });
  render(<QueryClientProvider client={queryClient}>{element}</QueryClientProvider>);
  return queryClient;
}

/** Respuestas con la forma que devuelve el cliente de la API. */
export const ok = (data?: unknown, status = 200) => ({ data, response: new Response(null, { status }) });
export const fail = (status: number, message: string, details: object[] = []) => ({
  error: { error: { code: 'X', message, details } },
  response: new Response(null, { status }),
});
