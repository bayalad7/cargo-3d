import { createApiClient } from "@cargo-3d/api-client";

/**
 * El cliente de la API que usa toda la web.
 *
 * **Cómo funciona:** la dirección sale de `VITE_API_URL`. Vite la escribe dentro del código al compilar, así que cambiarla
 * obliga a compilar otra vez. Si falta, es `/api`, la ruta que el servidor de desarrollo reenvía a la API
 * (`vite.config.ts`).
 */
export const api = createApiClient({ baseUrl: import.meta.env.VITE_API_URL || "/api" });
