// Built with Antigravity IDE
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const webRoot = fileURLToPath(new URL("./src/web", import.meta.url));
const publicDir = fileURLToPath(new URL("./public", import.meta.url));
const outDir = fileURLToPath(new URL("./dist/web", import.meta.url));
const apiTarget = `http://127.0.0.1:${process.env.PORT ?? "8080"}`;

export default defineConfig({
  root: webRoot,
  publicDir,
  plugins: [react()],
  build: {
    outDir,
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: apiTarget,
        changeOrigin: true,
        bypass(req) {
          if (req.url && /^\/api\/[^?]*\.[cm]?[jt]sx?(?:\.map)?(?:\?|$)/.test(req.url)) {
            return req.url;
          }
          return undefined;
        },
      },
    },
  },
});
