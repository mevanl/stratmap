import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function cloudflareAnalyticsPlugin(): Plugin {
  return {
    name: 'stratmap-cloudflare-analytics',
    apply: 'build',
    transformIndexHtml() {
      const token = process.env.VITE_CF_ANALYTICS_TOKEN?.trim();
      if (!token) return [];
      return [
        {
          tag: 'script',
          attrs: {
            defer: true,
            src: 'https://static.cloudflareinsights.com/beacon.min.js',
            'data-cf-beacon': JSON.stringify({ token }),
          },
          injectTo: 'head',
        },
      ];
    },
  };
}

export default defineConfig({
  base: process.env.VITE_BASE_PATH ?? '/',
  plugins: [react(), tailwindcss(), cloudflareAnalyticsPlugin()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          maplibre: ['maplibre-gl'],
          milsymbol: ['milsymbol'],
        },
      },
    },
  },
});
