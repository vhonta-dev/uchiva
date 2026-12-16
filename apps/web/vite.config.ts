import { resolve } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],
  resolve: { tsconfigPaths: true },
  ...(mode === "about" && {
    publicDir: "src/pages/about/public",
    build: {
      outDir: "dist-about",
      rolldownOptions: {
        input: [
          resolve(import.meta.dirname, "about.html"),
          resolve(import.meta.dirname, "privacy.html"),
        ],
        output: { assetFileNames: "about-assets/[name]-[hash][extname]" },
      },
    },
  }),
  server: {
    strictPort: true,
    proxy: {
      "/api": {
        target: `http://localhost:${process.env.PORT ?? 3000}`,
      },
    },
  },
}));
