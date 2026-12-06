import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
    // GitHub Pages serves the site from /<repo>/, so CI sets VITE_BASE
    base: process.env.VITE_BASE ?? "/",
    plugins: [react()],
    build: { chunkSizeWarningLimit: 600 }, // transformers.js is ~540 kB, loaded only in demo mode
    server: { fs: { allow: [".."] } }, // the demo reads ../data/tools.json
});
