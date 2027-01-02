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
    coverage: {
      provider: 'v8',
      reportsDirectory: './coverage',
      reporter: ['text', 'text-summary', 'json-summary', 'lcov', 'html'],
      // Focus on shared server/packages code. Apps use their own vitest configs.
      include: ['api/**/*.{ts,tsx,js,mjs}', 'packages/**/*.{ts,tsx,js,mjs}', 'scripts/**/*.{ts,js,mjs}'],
      exclude: [
        '**/node_modules/**',
        '**/dist/**',
        '**/*.test.*',
        '**/*.spec.*',
        '**/*.postgres.test.*',
        '**/vitest.config.*',
        '**/types/**',
        '**/*.d.ts',
        'apps/**',
        'e2e/**',
        'coverage/**',
      ],
      // Soft defaults: report without failing. Use test:coverage:gate for thresholds.
      thresholds: undefined,
    },
  },
});
