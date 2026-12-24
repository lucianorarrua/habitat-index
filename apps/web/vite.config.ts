import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // MapLibre starts its worker as a module.
  worker: { format: "es" },
  build: {
    // The methodology page has a file of its own, named after its public URL, so that any static host serves
    // `/metodologia` without a rewrite rule. Both files start the same app (`site.tsx`).
    rolldownOptions: { input: ["index.html", "metodologia.html"] },
  },
});
