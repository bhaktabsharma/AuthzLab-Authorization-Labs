import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// AuthzLab dev server:
// - Vite serves the React frontend on http://localhost:3000
// - Express (server/index.ts) runs on http://localhost:4000 and is
//   reached transparently through the proxy below, so the learner only
//   ever needs to visit localhost:3000.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    strictPort: true,
    proxy: {
      "/api": {
        target: "http://localhost:4000",
        changeOrigin: true,
      },
      "/graphql": {
        target: "http://localhost:4000",
        changeOrigin: true,
      },
    },
  },
});
