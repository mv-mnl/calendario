import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig(
  globalIgnores(['**/dist/', '**/node_modules/', 'packages/api-client/src/schema.d.ts']),
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    rules: {
      // `_nombre` marca lo que se descarta a propósito, por ejemplo al quitar una propiedad.
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  {
    files: ['apps/web/{src,test}/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat.recommended],
  },
);
