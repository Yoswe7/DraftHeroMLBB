import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

function devSwCleanupPlugin() {
  return {
    name: 'dev-sw-cleanup',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/sw.js', (_req, res) => {
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8')
        res.setHeader('Cache-Control', 'no-store')
        res.end(`
          self.addEventListener('install', () => self.skipWaiting());
          self.addEventListener('activate', (event) => {
            event.waitUntil((async () => {
              const keys = await caches.keys();
              await Promise.all(keys.map((k) => caches.delete(k)));
              await self.registration.unregister();
            })());
          });
        `)
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    devSwCleanupPlugin(),
    tailwindcss(),
    react(),
    VitePWA({
      // Prompt instead of autoUpdate so a new build never reloads mid-draft.
      registerType: 'prompt',
      manifest: {
        name: 'DraftHero',
        short_name: 'DraftHero',
        description: 'Offline-first MLBB tournament scouting and live draft helper',
        display: 'standalone',
        theme_color: '#09090b',
        background_color: '#09090b',
        start_url: '/',
        icons: [
          {
            src: '/pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any maskable',
          },
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,jpg,svg,json,woff2}'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
    }),
  ],
})
