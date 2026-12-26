import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Validator, type Schema } from "@cfworker/json-schema";
import { createConfig, lintFromString } from "@redocly/openapi-core";
import { expect, test } from "vitest";
import { openapiUrl, readContractJson, readOpenApi, type JsonObject, type OpenApiDocument } from "../src/contract.ts";
import { generateApiTypes } from "../src/generate-api.ts";

const contract = await readOpenApi();
const engine = await readContractJson("./engine.schema.json");

/** Un ejemplo del contrato: dónde está, su esquema y su valor. */
interface Example {
  name: string;
  schema: JsonObject;
  value: unknown;
}

/** Junta los ejemplos de todas las peticiones y respuestas, y lee los que están en otro archivo. */
async function collectExamples(document: OpenApiDocument): Promise<Example[]> {
  const found: Example[] = [];
  for (const [path, methods] of Object.entries(document.paths)) {
    for (const [method, operation] of Object.entries(methods)) {
      const bodies = { petición: operation.requestBody, ...(operation.responses as object) } as Record<string, any>;
      for (const [part, body] of Object.entries(bodies)) {
        const json = body?.content?.["application/json"];
        for (const [key, example] of Object.entries<any>(json?.examples ?? {})) {
          const value = "externalValue" in example ? await readContractJson(example.externalValue) : example.value;
          found.push({ name: `${method.toUpperCase()} ${path} ${part}: ${key}`, schema: json.schema, value });
        }
      }
    }
  }
  return found;
}

/** Comprueba un valor contra un esquema del contrato, que puede enlazar al del motor. */
function errorsOf(schema: JsonObject, value: unknown): string[] {
  // Los enlaces son relativos a openapi.yaml: se le da una dirección inventada para poder resolverlos.
  const root = { $id: "https://contract.test/openapi.yaml", components: contract.components, ...schema };
  const validator = new Validator(root as Schema, "2020-12", false);
  validator.addSchema({ ...engine, $id: "https://contract.test/engine.schema.json" } as Schema);
  return validator.validate(value).errors.map(({ instanceLocation, error }) => `${instanceLocation}: ${error}`);
}

const examples = await collectExamples(contract);

// Si el contrato cambiara de forma, la lista saldría vacía y las pruebas de abajo pasarían sin revisar nada.
test("cada petición y respuesta de /plans/optimize tiene un ejemplo", () => {
  const covered = new Set(examples.map(({ name }) => name.split(":")[0]));

  expect([...covered].toSorted()).toEqual(
    ["200", "400", "413", "500", "503", "504", "petición"].map((part) => `POST /plans/optimize ${part}`),
  );
});

test.each(examples.map((example) => [example.name, example] as const))("%s cumple su esquema", (_name, { schema, value }) => {
  expect(errorsOf(schema, value)).toEqual([]);
});

test("un ejemplo que no cumple su esquema se detecta", () => {
  const invalid = { $ref: "#/components/schemas/InvalidInputResponse" };
  const plan = { $ref: "./engine.schema.json#/$defs/LoadPlan" };

  expect(errorsOf(invalid, { code: "INVALID_INPUT", message: "x" })).not.toEqual([]);
  expect(errorsOf(plan, { schemaVersion: "0.3.0" })).not.toEqual([]);
});

// El generador revisa el documento completo antes de escribir los tipos.
test("un enlace a un esquema que no existe se rechaza", async () => {
  const broken = await readOpenApi();
  broken.components.schemas.Broken = { $ref: "#/components/schemas/NoExiste" };

  await expect(generateApiTypes(broken)).rejects.toThrow("Can't resolve $ref");
});

/** Los errores de un documento OpenAPI según la especificación: campos mal escritos, obligatorios que faltan… */
async function specErrors(source: string): Promise<string[]> {
  const config = await createConfig({ rules: { struct: "error" } });
  const problems = await lintFromString({ source, absoluteRef: fileURLToPath(openapiUrl), config });
  return problems.map(({ message }) => message);
}

test("openapi.yaml cumple la especificación de OpenAPI", async () => {
  expect(await specErrors(await readFile(openapiUrl, "utf8"))).toEqual([]);
});

test("un campo mal escrito en openapi.yaml se detecta", async () => {
  const source = (await readFile(openapiUrl, "utf8")).replace("operationId: optimizePlan", "operationIdd: optimizePlan");

  expect(await specErrors(source)).toEqual([expect.stringContaining("operationIdd")]);
});
