import { resolve } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: "uchiva-deletion-support",
      transformIndexHtml(html) {
        const email = process.env.VITE_UCHIVA_PRIVACY_CONTACT?.trim();
        if (!email || !/^[^\s@?&#]+@[^\s@?&#]+\.[^\s@?&#]+$/.test(email))
          return html;
        const address = encodeURIComponent(email).replace("%40", "@");
        return html.replace(
          "<!-- deletion-support-contact -->",
          `<p><a href="mailto:${address}?subject=Uchiva%20account%20deletion">Email Uchiva support</a></p>`,
        );
      },
    },
  ],
  resolve: { tsconfigPaths: true },
  ...(mode === "about" && {
    publicDir: "src/pages/about/public",
    build: {
      outDir: "dist-about",
      rolldownOptions: {
        input: [
          resolve(import.meta.dirname, "about.html"),
          resolve(import.meta.dirname, "privacy.html"),
          resolve(import.meta.dirname, "delete-account.html"),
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
