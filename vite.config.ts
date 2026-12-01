import { defineConfig } from "vite";
import { configDefaults } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { VitePWA } from "vite-plugin-pwa";
import tailwindcss from "@tailwindcss/vite";
import { resolveBuildRevision } from "./build/build-revision";
import { PRELUDE_PWA_GLOB_PATTERNS } from "./src/pwa-assets";
import {
  PRELUDE_BASE_PATH,
  PRELUDE_PWA_MANIFEST_PATHS,
  PRELUDE_PWA_NAVIGATION_FALLBACK,
  PRELUDE_PWA_REGISTER_TYPE,
} from "./src/pwa-config";

export default defineConfig(({ command }) => ({
  base: PRELUDE_BASE_PATH,
  define: { __PRELUDE_BUILD__: JSON.stringify({ ...resolveBuildRevision(process.env.PRELUDE_BUILD_REVISION), development: command === "serve" }) },

  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: PRELUDE_PWA_REGISTER_TYPE,

      includeAssets: [
        "favicon.ico",
        "apple-touch-icon.png",
        "pwa-192x192.png",
        "pwa-512x512.png",
      ],

      manifest: {
        name: "Prelude: MIDI Mentor",
        short_name: "Prelude",
        description:
          "Practice reading musical notation using a connected MIDI keyboard.",

        theme_color: "#111827",
        background_color: "#111827",

        display: "standalone",
        orientation: "any",

        scope: PRELUDE_PWA_MANIFEST_PATHS.scope,
        start_url: PRELUDE_PWA_MANIFEST_PATHS.startUrl,

        icons: [
          {
            src: "pwa-192x192.png",
            sizes: "192x192",
            type: "image/png",
          },
          {
            src: "pwa-512x512.png",
            sizes: "512x512",
            type: "image/png",
          },
          {
            src: "pwa-512x512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any maskable",
          },
        ],
      },

      workbox: {
        navigateFallback: PRELUDE_PWA_NAVIGATION_FALLBACK,
        globPatterns: PRELUDE_PWA_GLOB_PATTERNS,
      },

      devOptions: {
        enabled: true,
      },
    }),
  ],

  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "vexflow",
              // Normalize Windows and pnpm paths without collecting app or React modules.
              test: (id) => id.replaceAll("\\", "/").includes("/node_modules/vexflow/"),
            },
            // Keep the shell's static imports together even when deferred modes reuse them.
            { name: "startup", tags: ["$initial"] },
            // The weekly host and standalone routes share these four exercise engines.
            // Group their small helpers without collecting unrelated score or device code.
            { name: "exercise", test: /[\\/]features[\\/](flashcards|sequences|ear-training|melody)[\\/]/,
              minShareCount: 2, entriesAware: true, entriesAwareMergeThreshold: 32 * 1024 },
          ],
        },
      },
    },
  },

  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup-jsdom.ts"],
    reporters: process.env.GITHUB_ACTIONS === "true" ? ["dot", "github-actions"] : ["dot"],
    exclude: [...configDefaults.exclude, ".dev/microphone-spike/**/*.test.mjs"],
  },

  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));
