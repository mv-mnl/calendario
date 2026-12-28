import type { ApiErrorBody } from '@calendario/api-client';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly details: ApiErrorBody['error']['details'] = [],
    readonly code?: string,
  ) {
    super(message);
  }
}

interface Result<T> {
  data?: T;
  error?: ApiErrorBody;
  response: Response;
}

/** Devuelve los datos de una respuesta o lanza un ApiError con un mensaje para el usuario. */
export async function unwrap<T>(request: Promise<Result<T>>): Promise<T> {
  let result: Result<T>;
  try {
    result = await request;
  } catch {
    throw new ApiError(0, 'No se pudo conectar con el servidor.');
  }
  const { data, error, response } = result;
  // Si el proxy no alcanza la API, el cuerpo del error no tiene nuestro formato.
  if (!response.ok) {
    const { message, details, code } = error?.error ?? {};
    throw new ApiError(response.status, message ?? 'El servidor no responde.', details, code);
  }
  return data as T;
}
