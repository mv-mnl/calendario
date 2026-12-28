import type { FastifyInstance } from 'fastify';
import { hasZodFastifySchemaValidationErrors } from 'fastify-type-provider-zod';
import { z } from 'zod';

export const errorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.array(z.object({ path: z.string(), message: z.string() })),
  }),
});

export type ErrorDetail = z.infer<typeof errorSchema>['error']['details'][number];

/** Error esperado, con código estable para los clientes. */
export class AppError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
    readonly details: ErrorDetail[] = [],
  ) {
    super(message);
  }
}

export function validationError(details: ErrorDetail[]): AppError {
  return new AppError(400, 'VALIDATION_ERROR', 'Los datos enviados no son válidos.', details);
}

function errorBody(code: string, message: string, details: ErrorDetail[] = []): z.infer<typeof errorSchema> {
  return { error: { code, message, details } };
}

export function registerErrorHandlers(app: FastifyInstance): void {
  app.setNotFoundHandler((_request, reply) =>
    reply.code(404).send(errorBody('ROUTE_NOT_FOUND', 'La ruta no existe.')),
  );

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError) {
      return reply.code(error.statusCode).send(errorBody(error.code, error.message, error.details));
    }
    if (hasZodFastifySchemaValidationErrors(error)) {
      const { statusCode, code, message, details } = validationError(
        error.validation.map((issue) => ({
          path: issue.instancePath.replace(/^\//, '').replaceAll('/', '.'),
          message: issue.message ?? 'Valor inválido',
        })),
      );
      return reply.code(statusCode).send(errorBody(code, message, details));
    }

    // Errores propios de Fastify: JSON mal formado, cuerpo demasiado grande, etc.
    const statusCode =
      error instanceof Error && 'statusCode' in error && typeof error.statusCode === 'number' ? error.statusCode : 500;
    if (statusCode >= 400 && statusCode < 500) {
      return reply.code(statusCode).send(errorBody('BAD_REQUEST', 'La petición no es válida.'));
    }

    request.log.error({ err: error }, 'Error no controlado');
    return reply.code(500).send(errorBody('INTERNAL_ERROR', 'Ocurrió un error inesperado.'));
  });
}
