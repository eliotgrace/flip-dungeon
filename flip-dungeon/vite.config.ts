import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './',
  server: {
    host: true,
  },
  plugins: [
    VitePWA({
      // Never swap the app under a player mid-run. A new service worker waits
      // until the player taps the update prompt.
      registerType: 'prompt',
      injectRegister: false,
      // Cloudflare Access protects the deployed site. The default manifest fetch
      // omits credentials, so tell the browser to send the Access session cookie.
      useCredentials: true,
      devOptions: {
        enabled: false,
      },
      manifest: {
        name: 'Flip Dungeon',
        short_name: 'Flip Dungeon',
        description: 'Minesweeper meets a dungeon crawl. Flip tiles, dodge monsters, go deeper.',
        lang: 'en',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        theme_color: '#10131c',
        background_color: '#10131c',
        categories: ['games'],
        icons: [
          {
            src: 'icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: 'icons/maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      includeManifestIcons: false,
      workbox: {
        // Cache the app shell so a previously loaded game opens offline.
        globPatterns: ['**/*.{js,css,html,ico,png,svg}'],
        navigateFallback: 'index.html',
        // Cloudflare Access owns /cdn-cgi/*. Never answer those requests with
        // the cached app shell; the login redirect must reach Cloudflare.
        navigateFallbackDenylist: [/^\/cdn-cgi\//],
        cleanupOutdatedCaches: true,
        // The waiting worker claims clients after the player taps the update
        // prompt, which fires the reload in the prompt-mode client.
        clientsClaim: true,
      },
    }),
  ],
  build: {
    target: 'es2022',
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
