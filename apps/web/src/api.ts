import { createApiClient } from '@calendario/api-client';

// Sin URL base: la web y la API comparten origen.
export const api = createApiClient();
