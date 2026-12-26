import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";

export default defineConfig({
  root: "ipad",
  base: "./",
  plugins: [react()],
  resolve: {
    alias: {
      "next/navigation": resolve(__dirname, "ipad/next-navigation.ts"),
      "next/link": resolve(__dirname, "ipad/next-link.tsx"),
    },
  },
  build: {
    outDir: resolve(__dirname, "ipad/dist"),
    emptyOutDir: true,
  },
});
