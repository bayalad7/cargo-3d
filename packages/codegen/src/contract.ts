/** Lee los contratos de `contracts/`. Lo usan el generador y las pruebas. */
import { readFile } from "node:fs/promises";
import { parse } from "yaml";

/** Dónde está el contrato de la API. */
export const openapiUrl = new URL("../../../contracts/openapi.yaml", import.meta.url);

/** Cualquier objeto de JSON o YAML. `unknown` obliga a revisar qué es cada valor antes de usarlo. */
export type JsonObject = Record<string, unknown>;

/** Lo que este paquete necesita de un documento OpenAPI. */
export interface OpenApiDocument extends JsonObject {
  info: { version: string };
  paths: Record<string, Record<string, JsonObject>>;
  components: { schemas: Record<string, JsonObject> };
}

/** Lee `openapi.yaml`. Regresa un objeto nuevo cada vez, para poder modificarlo. */
export async function readOpenApi(): Promise<OpenApiDocument> {
  return parse(await readFile(openapiUrl, "utf8"));
}

/** Lee un archivo JSON por su ruta relativa a `openapi.yaml`. */
export async function readContractJson(path: string): Promise<JsonObject> {
  return JSON.parse(await readFile(new URL(path, openapiUrl), "utf8"));
}
