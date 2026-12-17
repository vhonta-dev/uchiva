import { resolve } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: "uchiva-privacy-disclosures",
      transformIndexHtml(html) {
        const email = (
          process.env.VITE_UCHIVA_PRIVACY_CONTACT ?? "info@vhonta.dev"
        ).trim();
        const address =
          email && /^[^\s@?&#]+@[^\s@?&#]+\.[^\s@?&#]+$/.test(email)
            ? encodeURIComponent(email).replace("%40", "@")
            : "";
        const date = (
          process.env.VITE_UCHIVA_PRIVACY_EFFECTIVE_DATE ?? "2026-12-17"
        ).trim();
        const timestamp = Date.parse(date);
        const validDate =
          /^\d{4}-\d{2}-\d{2}$/.test(date) &&
          Number.isFinite(timestamp) &&
          new Date(timestamp).toISOString().slice(0, 10) === date;
        const displayDate = validDate
          ? new Date(timestamp).toLocaleDateString("en-US", {
              dateStyle: "long",
              timeZone: "UTC",
            })
          : "";
        const published = address && displayDate;

        return html
          .replaceAll("{{privacy-status}}", published ? "" : " (Draft)")
          .replace(
            "<!-- privacy-effective-date -->",
            published
              ? `<p>Effective <time datetime="${date}">${displayDate}</time></p>`
              : "<p>This policy is awaiting publication.</p>",
          )
          .replace(
            "<!-- privacy-contact -->",
            address
              ? `<p><a href="mailto:${address}?subject=Uchiva%20privacy">Email Uchiva about privacy</a>.</p>`
              : "",
          )
          .replace(
            "<!-- deletion-support-contact -->",
            address
              ? `<p>If you can’t sign in, <a href="mailto:${address}?subject=Uchiva%20account%20deletion">email Uchiva support</a> for help recovering access. We verify ownership before deleting an account.</p>`
              : "<p>If you can’t sign in, contact the person who invited you for help recovering access. We verify ownership before deleting an account.</p>",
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
