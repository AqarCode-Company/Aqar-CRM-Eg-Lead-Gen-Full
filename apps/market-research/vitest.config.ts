import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

/**
 * The app's own test runner. The Next tsconfig keeps `jsx: preserve` for the framework, so the
 * React plugin supplies the JSX transform for Vitest.
 */
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    include: ['app/**/*.test.tsx', 'app/**/*.test.ts', 'features/**/*.test.tsx', 'features/**/*.test.ts'],
    // Lighter than forked processes on a constrained machine.
    pool: 'threads',
  },
});
