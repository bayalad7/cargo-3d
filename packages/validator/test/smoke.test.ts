import { readFile } from "node:fs/promises";
import type { EngineInput, LoadPlan } from "@cargo-3d/types";
import { expect, test } from "vitest";
import { SUPPORTED_SCHEMA_VERSION } from "../src/index.ts";

const exampleUrl = new URL("../../../contracts/examples/maritime/dry/20dv-heavy/", import.meta.url);

// Prueba de humo: el paquete carga, los tipos se importan y los ejemplos del contrato se pueden leer.
// Todavía no comprueba reglas; eso empieza en la sesión 1.4.2.
test("lee un ejemplo del contrato con los tipos generados", async () => {
  // JSON.parse regresa any: la anotación le dice al compilador qué esperar, pero nadie lo comprueba al ejecutar.
  const input: EngineInput = JSON.parse(await readFile(new URL("input.json", exampleUrl), "utf8"));
  const plan: LoadPlan = JSON.parse(await readFile(new URL("output.json", exampleUrl), "utf8"));

  expect(input.schemaVersion).toBe(SUPPORTED_SCHEMA_VERSION);
  expect(plan.schemaVersion).toBe(SUPPORTED_SCHEMA_VERSION);
  expect(plan.containerId).toBe(input.container.id);
});
