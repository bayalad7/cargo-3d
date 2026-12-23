import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";
import { generateEngineTypes, outputUrl } from "../scripts/generate-engine.ts";

// Si alguien cambia el contrato y no regenera los tipos (o los edita a mano), esta prueba falla.
test("los tipos generados coinciden con el contrato", async () => {
  const committed = await readFile(outputUrl, "utf8");

  expect(committed, "corre: pnpm --filter @cargo-3d/types generate").toBe(await generateEngineTypes());
});

// Un tipo por definición del contrato: ni duplicados (Id1, Id2…, que el generador crea si las referencias
// no se nombran antes) ni faltantes. El índice es el único que no viene del contrato.
test("hay exactamente un tipo por cada definición del contrato", async () => {
  const schemaUrl = new URL("../../../contracts/engine.schema.json", import.meta.url);
  const schema: { $defs: object } = JSON.parse(await readFile(schemaUrl, "utf8"));
  const code = await generateEngineTypes();
  const names = [...code.matchAll(/^export (?:type|interface) (\w+)/gm)].map((match) => match[1]);

  expect(names.toSorted()).toEqual([...Object.keys(schema.$defs), "EngineSchemaDefinitions"].toSorted());
});
