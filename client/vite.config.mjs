// Builds the React version of Fbay into public/next, so the Fbay server serves it at /next/
// next to the classic pages. Run `npm run build:client` after changing anything in client/.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const server = "http://localhost:8000";

export default defineConfig({
    root: here("."),
    base: "/next/",
    // Pictures, sounds, music and the stylesheet are the Fbay server's own files in public/.
    publicDir: false,
    plugins: [react()],
    build: { outDir: here("../public/next"), emptyOutDir: true },
    server: {
        fs: { allow: [here("..")] },
        proxy: Object.fromEntries(["/api", "/img", "/css", "/sounds", "/music", "/uploads"].map((p) => [p, server])),
    },
});
