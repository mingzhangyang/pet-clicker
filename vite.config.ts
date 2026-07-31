import {cloudflare} from '@cloudflare/vite-plugin';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), cloudflare()],
    appType: 'mpa' as const,
    environments: {
      client: {
        build: {
          rollupOptions: {
            input: {
              main: path.resolve(__dirname, 'index.html'),
              pet: path.resolve(__dirname, 'pet/index.html'),
              about: path.resolve(__dirname, 'about/index.html'),
              privacy: path.resolve(__dirname, 'privacy/index.html'),
              terms: path.resolve(__dirname, 'terms/index.html'),
              review: path.resolve(__dirname, 'review/index.html'),
              notFound: path.resolve(__dirname, '404.html'),
            },
          },
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
