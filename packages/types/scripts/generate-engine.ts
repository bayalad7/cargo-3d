/**
 * Genera `src/generated/engine.ts` desde `contracts/engine.schema.json`.
 *
 * Se corre con `pnpm --filter @cargo-3d/types generate` cada vez que cambia el contrato.
 * Decisión y alternativas: docs/src/adr/0026-tipos-generados-y-vitest.md
 */
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { compile } from "json-schema-to-typescript";

/** Cualquier valor de JSON. `unknown` obliga a revisar qué es antes de usarlo. */
type JsonObject = Record<string, unknown>;

const schemaUrl = new URL("../../../contracts/engine.schema.json", import.meta.url);

/** Dónde queda el archivo generado. */
export const outputUrl = new URL("../src/generated/engine.ts", import.meta.url);

const banner = `/**
 * GENERADO desde contracts/engine.schema.json. No editar a mano.
 * Para regenerarlo: pnpm --filter @cargo-3d/types generate
 */`;

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Hace que cada referencia use el nombre de su definición.
 *
 * **Por qué así:** el contrato describe cada id por separado (`$ref` a `Id` más su propia `description`).
 * El generador toma cada `$ref` acompañado de otro campo como un tipo distinto y crea `Id1`, `Id2`…
 * Con `tsType` se le dice qué nombre escribir. Del acompañante solo se conserva la descripción, que queda
 * como comentario; lo demás (por ejemplo `default`) no cambia el tipo.
 */
function nameReferences(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(nameReferences);
  if (!isObject(node)) return node;

  if (typeof node.$ref === "string" && Object.keys(node).length > 1) {
    // "#/$defs/Id" → "Id"
    const tsType = node.$ref.split("/").at(-1);
    return node.description === undefined ? { tsType } : { description: node.description, tsType };
  }
  return Object.fromEntries(Object.entries(node).map(([key, value]) => [key, nameReferences(value)]));
}

/**
 * Lee el contrato y regresa el código TypeScript de sus tipos, sin escribir nada.
 *
 * **Cómo funciona:** el contrato no tiene un tipo raíz, todo vive en `$defs`. Aquí se arma una raíz con un
 * campo por definición (`EngineSchemaDefinitions`) para que el generador las recorra todas.
 */
export async function generateEngineTypes(): Promise<string> {
  const schema: unknown = JSON.parse(await readFile(schemaUrl, "utf8"));
  if (!isObject(schema) || !isObject(schema.$defs)) {
    throw new Error("contracts/engine.schema.json no tiene $defs");
  }

  const names = Object.keys(schema.$defs);
  const root = {
    $defs: nameReferences(schema.$defs),
    title: "EngineSchemaDefinitions",
    description: "Índice de todas las definiciones del contrato. Solo existe para generar los tipos.",
    type: "object" as const,
    additionalProperties: false,
    required: names,
    properties: Object.fromEntries(names.map((name) => [name, { $ref: `#/$defs/${name}` }])),
  };

  // El tipo del parámetro es de JSON Schema draft-04; nuestro esquema es 2020-12, por eso la conversión.
  return compile(root as Parameters<typeof compile>[0], "EngineSchemaDefinitions", {
    bannerComment: banner,
    // Listas como CargoItem[]: los mínimos y máximos los revisa el validador, no el tipo.
    ignoreMinAndMaxItems: true,
  });
}

// Solo escribe si se corre directamente; al importarlo desde una prueba no toca archivos.
if (import.meta.main) {
  await writeFile(outputUrl, await generateEngineTypes());
  console.log(`Tipos escritos en ${fileURLToPath(outputUrl)}`);
}
