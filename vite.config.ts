import react from "@vitejs/plugin-react";
import { defineConfig, lazyPlugins } from "vite-plus";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  fmt: {},
  lint: {
    plugins: ["react", "typescript", "oxc"],
    rules: {
      "react/rules-of-hooks": "error",
      "react/only-export-components": [ "warn", { allowConstantExport: true } ],
    },
    options: { typeAware: true, typeCheck: true },
  },
  plugins: lazyPlugins(() => [
    react(),
    VitePWA({
      registerType: "prompt",
      // The manifest already lives in public/ and is linked from index.html.
      manifest: false,
      includeAssets: ["favicon.svg", "icons.svg", "icon-192.svg", "icon-512.svg"],
      workbox: {
        // sql.js ships a 688 KB WASM binary; precaching it is what makes the
        // ledger open with no network at all, which is the point on a plant floor.
        globPatterns: ["**/*.{js,css,html,svg,woff2,wasm}"],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        // skipWaiting stays implicit: the new worker activates, but the page
        // only reloads when the user accepts the update prompt.
        runtimeCaching: [
          {
            // Fonts are content-hashed and immutable.
            urlPattern: /\/assets\/.*\.(?:woff2|woff|ttf)$/i,
            handler: "CacheFirst",
            options: {
              cacheName: "fonts",
              expiration: { maxEntries: 24, maxAgeSeconds: 60 * 60 * 24 * 365 },
            },
          },
          {
            // Same-origin GETs the build didn't precache (e.g. a stale chunk
            // after an update) fall back to the network, then the cache.
            urlPattern: ({ request, sameOrigin }) =>
              sameOrigin && request.method === "GET",
            handler: "NetworkFirst",
            options: {
              cacheName: "app-shell",
              networkTimeoutSeconds: 6,
              expiration: { maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 30 },
            },
          },
        ],
      },
      devOptions: { enabled: false },
    }),
  ]),
  server: {
    allowedHosts: process.env.FREECODE_PREVIEW_HOST ? [process.env.FREECODE_PREVIEW_HOST] : [],
  },
});
