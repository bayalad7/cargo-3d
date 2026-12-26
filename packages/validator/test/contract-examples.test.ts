import { readFileSync, readdirSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import type { EngineInput, LoadPlan } from "@cargo-3d/types";
import { expect, test } from "vitest";
import { type IssueCode, validatePlan } from "../src/index.ts";

const examplesDir = fileURLToPath(new URL("../../../contracts/examples", import.meta.url));
const readJson = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));

const files = readdirSync(examplesDir, { recursive: true, encoding: "utf8" }).map((file) => join(examplesDir, file));
const exampleDirs = files.filter((file) => basename(file) === "input.json").map(dirname);
const invalidFiles = files.filter((file) => file.endsWith(".json") && relative(examplesDir, file).startsWith("invalid"));

// Si alguien mueve la carpeta, las pruebas de abajo se quedarían sin casos y pasarían sin revisar nada.
test("encuentra los ejemplos del contrato", () => {
  expect(exampleDirs.length).toBeGreaterThanOrEqual(29);
  expect(invalidFiles.length).toBeGreaterThanOrEqual(20);
});

test.each(exampleDirs.map((dir) => [relative(examplesDir, dir), dir]))("%s es válido", (_name, dir) => {
  const input = readJson(join(dir, "input.json"));
  const plan = readJson(join(dir, "output.json"));

  expect(validatePlan(input, plan)).toEqual([]);
  // Los ejemplos son más estrictos que el validador: la base va apoyada completa. Casi todos se escribieron a mano; los
  // de varios tramos los calculó el motor, y esta prueba es la que los comprueba aparte.
  expect(partiallySupported(plan as LoadPlan, input as EngineInput)).toEqual([]);
});

// El plan no importa: la entrada se rechaza antes de comparar.
const anyPlan = readJson(join(exampleDirs[0] ?? "", "output.json"));

// Los que el esquema no puede detectar tienen su propio código; los demás son SCHEMA_VIOLATION.
const semanticCodes: Record<string, IssueCode> = {
  "axle-supports-out-of-order.json": "INVALID_AXLE_SUPPORTS",
  "door-with-overhang.json": "OVERHANG_WITH_DOOR",
  "door-with-sections.json": "SECTIONS_WITH_DOOR",
  "overlapping-sections.json": "SECTIONS_OVERLAP",
  "duplicate-item-id.json": "DUPLICATE_ITEM_ID",
};

test.each(invalidFiles.map((file) => [basename(file), file]))("%s se rechaza", (name, file) => {
  const issues = validatePlan(readJson(file), anyPlan);

  expect(issues.map(({ code, source }) => `${source} ${code}`)).toEqual([
    `input ${semanticCodes[name] ?? "SCHEMA_VIOLATION"}`,
  ]);
});

/** Colocaciones que no están en el piso ni tienen toda la base apoyada. */
function partiallySupported(plan: LoadPlan, input: EngineInput): string[] {
  const shared = (aStart: number, aSize: number, bStart: number, bSize: number) =>
    Math.max(0, Math.min(aStart + aSize, bStart + bSize) - Math.max(aStart, bStart));

  return plan.placements
    .filter((p) => {
      if (input.container.sections.some(({ id, yMm }) => id === p.sectionId && yMm === p.yMm)) return false;
      const supported = plan.placements
        .filter((q) => q.yMm + q.dyMm === p.yMm)
        .reduce((sum, q) => sum + shared(p.xMm, p.dxMm, q.xMm, q.dxMm) * shared(p.zMm, p.dzMm, q.zMm, q.dzMm), 0);
      return supported < p.dxMm * p.dzMm;
    })
    .map(({ itemId, instance }) => `${itemId}/${instance}`);
}
