import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";
import { readContractJson, readOpenApi } from "../src/contract.ts";
import { generateApiTypes, outputUrl } from "../src/generate-api.ts";

// Si alguien cambia el contrato y no regenera los tipos (o los edita a mano), esta prueba falla.
test("los tipos generados coinciden con el contrato", async () => {
  const committed = await readFile(outputUrl, "utf8");

  expect(committed, "corre: pnpm generate").toBe(await generateApiTypes());
});

test("un cambio del contrato cambia los tipos sin editar nada a mano", async () => {
  const contract = await readOpenApi();
  contract.components.schemas.NewThing = { type: "object", required: ["name"], properties: { name: { type: "string" } } };
  contract.paths["/things"] = {
    get: {
      operationId: "listThings",
      responses: {
        200: { description: "ok", content: { "application/json": { schema: { $ref: "#/components/schemas/NewThing" } } } },
      },
    },
  };

  const code = await generateApiTypes(contract);

  expect(code).toContain('"/things": {');
  expect(code).toContain("listThings: {");
  expect(code).toContain('export type NewThing = components["schemas"]["NewThing"];');
});

// Dos copias de EngineInput se verían iguales hasta que una cambiara.
test("los tipos del motor se importan de engine.ts, no se copian", async () => {
  const code = await generateApiTypes();
  const engine = await readContractJson("./engine.schema.json");
  const defined = [...code.matchAll(/^export (?:type|interface) (\w+)/gm)].map((match) => match[1]);

  expect(code).toContain('import type { EngineInput, LoadPlan } from "./engine.ts";');
  expect(defined.filter((name) => name! in (engine.$defs as object))).toEqual([]);
});

// LoadPlan está enlazado desde openapi.yaml y Container no: los dos chocarían al exportarse juntos.
test.each(["LoadPlan", "Container"])("un esquema de la API no puede llamarse %s, como uno del motor", async (name) => {
  const contract = await readOpenApi();
  contract.components.schemas[name] = { type: "object" };

  await expect(generateApiTypes(contract)).rejects.toThrow(`openapi.yaml define ${name}`);
});
