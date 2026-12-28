import createClient, { type ClientOptions } from 'openapi-fetch';
import type { paths } from './schema.js';

export type { paths };

type Json<Response> = Response extends { content: { 'application/json': infer Body } } ? Body : never;
type Body<Operation> = Operation extends { requestBody?: infer Request } ? Json<NonNullable<Request>> : never;

export type User = Json<paths['/api/v1/auth/me']['get']['responses'][200]>['user'];
export type Calendar = Json<paths['/api/v1/calendars']['get']['responses'][200]>['calendars'][number];
export type CalendarEvent = Json<paths['/api/v1/events']['get']['responses'][200]>['events'][number];
export type EventInput = Body<paths['/api/v1/events']['post']>;
export type EventChanges = Body<paths['/api/v1/events/{id}']['patch']>;
export type UpdateScope = NonNullable<NonNullable<paths['/api/v1/events/{id}']['patch']['parameters']['query']>['scope']>;
export type ApiErrorBody = Json<paths['/api/v1/auth/me']['get']['responses'][401]>;

/** Cliente tipado de la API. Las rutas ya incluyen el prefijo /api/v1. */
export function createApiClient(options: ClientOptions = {}) {
  return createClient<paths>(options);
}
