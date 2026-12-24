import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

/** La raíz del repo: ahí está el único `.env`, el mismo que usan Docker y los scripts de levantar. */
const repoRoot = fileURLToPath(new URL("../..", import.meta.url));

/**
 * Configuración de Vite (servidor de desarrollo y build) y de Vitest (pruebas).
 *
 * **Por qué el proxy:** la web (puerto 5173) y la API (puerto 8090) son dos orígenes distintos, y el navegador no deja
 * leer respuestas de otro origen si ese servidor no lo permite (CORS). Con el proxy, el navegador solo habla con Vite,
 * y Vite reenvía `/api/health` a `http://localhost:8090/health`. Ver docs/src/adr/0031-estructura-de-la-web.md
 */
export default defineConfig(({ mode }) => {
  // El tercer argumento filtra por prefijo: solo se lee API_PORT y compañía, nunca la contraseña de PostgreSQL.
  const env = loadEnv(mode, repoRoot, "API_");
  const apiPort = env.API_PORT || "8090";

  return {
    // De .env, al navegador solo llegan las variables que empiezan con VITE_.
    envDir: repoRoot,
    plugins: [react(), tailwindcss()],
    server: {
      port: 5173,
      // Si el puerto está ocupado, falla en lugar de abrir otro sin avisar.
      strictPort: true,
      proxy: {
        "/api": {
          target: `http://localhost:${apiPort}`,
          rewrite: (path) => path.replace(/^\/api/, ""),
        },
      },
    },
    test: {
      // Las pruebas corren en Node, que no tiene página: jsdom simula una.
      environment: "jsdom",
    },
  };
});
