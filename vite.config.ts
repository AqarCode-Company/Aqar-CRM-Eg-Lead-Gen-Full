import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vitest/config';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    test: {
      // Every workspace application owns its runner and its environment (see apps/*/vitest.config.ts).
      exclude: ['**/node_modules/**', '**/dist/**', 'apps/**'],
    },
    server: {
      allowedHosts: ['sb-18n9bcvm7yjf.vercel.run', '.vercel.run', '.vercel.app'],
      // Set DISABLE_HMR=true to turn off hot module reloading.
      hmr: process.env.DISABLE_HMR !== 'true',
      // File watching follows the same switch to save CPU.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
