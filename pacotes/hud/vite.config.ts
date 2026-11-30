import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// base "./" deixa o build funcionar em qualquer subpasta (ex.: GitHub Pages).
export default defineConfig({
  base: "./",
  plugins: [react()],
});
