/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/apple-touch-icon.png'],
      manifest: {
        name: 'LifeOS',
        short_name: 'LifeOS',
        description: 'Habits, Log, Lehre & Rückblicke',
        lang: 'de',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#0b0b0f',
        theme_color: '#0b0b0f',
        start_url: './',
        // long-press the app icon (Android, desktop Chrome/Edge; iOS has no shortcuts)
        shortcuts: [
          { name: 'Habits abhaken', short_name: 'Abhaken', url: './#/?check=habits', icons: [{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }] },
          { name: 'Neues Todo', short_name: 'Todo', url: './#/todos?tab=day&new=1', icons: [{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }] },
          { name: 'Heute krank', short_name: 'Krank', url: './#/habits?pause=krank', icons: [{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }] },
          { name: 'Profil & Erfolge', short_name: 'Profil', url: './#/profil', icons: [{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }] },
        ],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg}'],
        // the Excel reader (~490 KB) is only needed for importing grades: not downloaded up front,
        // cached the first time it is used instead
        globIgnores: ['push-handler.js', '**/xlsx-*.js'],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => /\/assets\/xlsx-[^/]+\.js$/.test(url.pathname),
            handler: 'CacheFirst',
            options: { cacheName: 'lifeos-xlsx', expiration: { maxEntries: 2 } },
          },
        ],
        maximumFileSizeToCacheInBytes: 5_000_000,
        importScripts: ['push-handler.js?v=2'],
      },
    }),
  ],
  test: { environment: 'node' },
});
