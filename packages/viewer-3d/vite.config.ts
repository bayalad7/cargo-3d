import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

/** Configuración de la página de ejemplo (`pnpm --filter @cargo-3d/viewer-3d example`) y de las pruebas. */
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // 5174: el 5173 es de apps/web, y las dos páginas pueden estar abiertas a la vez.
  server: { port: 5174, strictPort: true },
  test: { environment: "jsdom", include: ["test/**/*.test.{ts,tsx}"] },
});
