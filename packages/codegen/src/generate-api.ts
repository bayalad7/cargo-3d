/**
 * Genera `packages/types/src/generated/api.ts` desde `contracts/openapi.yaml`.
 *
 * Se corre con `pnpm generate` cada vez que cambia un contrato.
 * Decisión y alternativas: docs/src/adr/0030-tipos-y-cliente-de-la-api.md
 */
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import openapiTS, { astToString } from "openapi-typescript";
import ts from "typescript";
import { openapiUrl, readContractJson, readOpenApi, type OpenApiDocument } from "./contract.ts";

/** Dónde queda el archivo generado. */
export const outputUrl = new URL("../../types/src/generated/api.ts", import.meta.url);

/** Así empiezan en `openapi.yaml` los enlaces a los tipos del motor. */
const enginePrefix = "./engine.schema.json#/$defs/";

/** Marca que se pone en el lugar de un tipo del motor. OpenAPI reserva `x-` para extensiones propias. */
const engineMark = "x-engine-type";

/**
 * Cambia los enlaces a `engine.schema.json` por esquemas marcados dentro del mismo documento, y regresa sus nombres.
 *
 * **Por qué así:** el generador seguiría el enlace y escribiría otra copia de `EngineInput`, `Container`… Los del
 * motor ya existen en `engine.ts`; aquí solo se deja el nombre, para importarlo de ahí.
 */
function replaceEngineReferences(document: OpenApiDocument, engineDefinitions: Set<string>): string[] {
  const names = new Set<string>();

  // Con todos los del motor, no solo los que enlaza la API: los dos grupos se exportan juntos en @cargo-3d/types.
  for (const name of Object.keys(document.components.schemas)) {
    if (engineDefinitions.has(name)) {
      throw new Error(`openapi.yaml define ${name}, que ya es un tipo del motor: usa otro nombre o enlázalo`);
    }
  }

  const visit = (node: unknown): void => {
    if (typeof node !== "object" || node === null) return;
    if ("$ref" in node && typeof node.$ref === "string" && node.$ref.startsWith(enginePrefix)) {
      const name = node.$ref.slice(enginePrefix.length);
      names.add(name);
      node.$ref = `#/components/schemas/${name}`;
    }
    Object.values(node).forEach(visit);
  };
  visit(document);

  for (const name of names) {
    document.components.schemas[name] = { [engineMark]: name };
  }
  return [...names].toSorted();
}

/**
 * Lee el contrato y regresa el código TypeScript de sus tipos, sin escribir nada.
 *
 * **Cómo funciona:** `openapi-typescript` escribe un tipo por ruta (`paths`) y agrupa los esquemas en `components`.
 * Al final se agrega un nombre directo por esquema (`ErrorResponse`), para no escribir
 * `components["schemas"]["ErrorResponse"]` en cada uso.
 */
export async function generateApiTypes(document?: OpenApiDocument): Promise<string> {
  const api = document ?? (await readOpenApi());
  const ownNames = Object.keys(api.components.schemas).toSorted();
  const engine = await readContractJson("./engine.schema.json");
  const engineNames = replaceEngineReferences(api, new Set(Object.keys(engine.$defs as object)));

  // El generador espera su propio tipo de documento; él mismo revisa que el contrato sea válido.
  const nodes = await openapiTS(api as unknown as Parameters<typeof openapiTS>[0], {
    // Desde dónde se buscan los archivos que cita el contrato (los ejemplos).
    cwd: openapiUrl,
    transform(schema) {
      const name = (schema as Record<string, unknown>)[engineMark];
      return typeof name === "string" ? ts.factory.createTypeReferenceNode(name) : undefined;
    },
  });

  return [
    "/**\n * GENERADO desde contracts/openapi.yaml. No editar a mano.\n * Para regenerarlo: pnpm generate\n */",
    `import type { ${engineNames.join(", ")} } from "./engine.ts";\n`,
    astToString(nodes),
    ...ownNames.map((name) => `export type ${name} = components["schemas"]["${name}"];`),
    "",
  ].join("\n");
}

// Solo escribe si se corre directamente; al importarlo desde una prueba no toca archivos.
if (import.meta.main) {
  await writeFile(outputUrl, await generateApiTypes());
  console.log(`Tipos escritos en ${fileURLToPath(outputUrl)}`);
}
