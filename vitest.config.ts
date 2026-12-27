import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/** The suites of the API, the packages and the repository itself. */
export default defineConfig({
  plugins: [react()],
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: { '@': fileURLToPath(new URL('.', import.meta.url)) },
  },
  test: {
    // Every application owns its runner and its environment (see apps/*/vitest.config.ts).
    exclude: ['**/node_modules/**', '**/dist/**', 'apps/**'],
  },
});
