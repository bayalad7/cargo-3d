/**
 * Cliente de la API de Cargo 3D, para la web, el escritorio y el móvil.
 *
 * Las rutas, las peticiones y las respuestas salen de `contracts/openapi.yaml`: si el contrato cambia, el código que lo
 * use mal deja de compilar. Decisión: docs/src/adr/0030-tipos-y-cliente-de-la-api.md
 */
import type { ErrorResponse, paths } from "@cargo-3d/types";
import createClient, { type Client } from "openapi-fetch";

/** Un método por verbo HTTP (`GET`, `POST`…); cada uno solo acepta las rutas del contrato que lo tienen. */
export type ApiClient = Client<paths>;

export interface ApiClientOptions {
  /** Dónde está la API, sin diagonal al final: `http://localhost:8090`. */
  baseUrl: string;
  /** La función que hace las peticiones. Si no viene, la del sistema; las pruebas ponen una propia. */
  fetch?: (request: Request) => Promise<Response>;
}

/**
 * Contestó algo que no es nuestra API: un proxy, otro servidor o una ruta que no existe.
 *
 * **Por qué así:** esas respuestas no traen `code` ni `message` (pueden venir vacías o ser una página HTML), aunque los
 * tipos digan que sí. Con este error la pantalla las trata igual que si no hubiera respuesta.
 */
export class UnexpectedResponseError extends Error {
  /** Código del estado HTTP, por ejemplo 502. */
  readonly status: number;

  constructor(status: number) {
    super(`La respuesta no es de la API de Cargo 3D (estado ${status})`);
    this.name = "UnexpectedResponseError";
    this.status = status;
  }
}

/** ¿Tiene la forma de `ErrorResponse`? `body is ErrorResponse` le dice al compilador qué es si la función da `true`. */
function isErrorResponse(body: unknown): body is ErrorResponse {
  return (
    typeof body === "object" &&
    body !== null &&
    "code" in body &&
    typeof body.code === "string" &&
    "message" in body &&
    typeof body.message === "string"
  );
}

/**
 * Crea el cliente.
 *
 * ```ts
 * const api = createApiClient({ baseUrl: "http://localhost:8090" });
 * const { data, error } = await api.POST("/plans/optimize", { body: input });
 * if (error) {
 *   console.error(error.code, error.message);
 * } else {
 *   console.log(data.placements.length);
 * }
 * ```
 *
 * **Cómo funciona:** el plan llega en `data` y un error de la API en `error`, con su `code` y su `message`; nunca los
 * dos. Un error de la API no lanza una excepción, porque es una respuesta que hay que mostrar. La promesa sí se rechaza
 * si no hubo respuesta (sin red, API apagada o petición cancelada) o si contestó otro (`UnexpectedResponseError`): eso va
 * en un `try`.
 *
 * Para cancelar, pasa `signal` junto a `body`: la API deja de calcular cuando el cliente se va.
 */
export function createApiClient(options: ApiClientOptions): ApiClient {
  const client = createClient<paths>(options);
  client.use({
    async onResponse({ response }) {
      if (response.ok) return;
      // El cuerpo solo se puede leer una vez: se lee una copia y el original queda para el cliente.
      const body: unknown = await response.clone().json().catch(() => undefined);
      if (!isErrorResponse(body)) throw new UnexpectedResponseError(response.status);
    },
  });
  return client;
}
