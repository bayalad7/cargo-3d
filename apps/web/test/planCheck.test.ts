import type { EngineInput, LoadPlan } from "@cargo-3d/types";
import { expect, test } from "vitest";
import { buildReport, checkPlan, describeIssues } from "../src/planCheck.ts";
import { readJson } from "./repo.ts";

const folder = "contracts/examples/maritime/dry/20dv-heavy/";
const input = readJson<EngineInput>(`${folder}input.json`);
const good = readJson<LoadPlan>(`${folder}output.json`);

/** Las frases que se verían con el plan dañado. */
function sentences(breakIt: (plan: LoadPlan) => void) {
  const plan = structuredClone(good);
  breakIt(plan);
  const check = checkPlan(input, plan);
  return { drawable: check.drawable, problems: describeIssues(check, plan) };
}

test("un plan válido no tiene problemas y se puede mostrar", () => {
  expect(checkPlan(input, good)).toEqual({ issues: [], drawable: true });
});

test("dos piezas encimadas se dicen una sola vez, con la cuenta de unidades del dibujo", () => {
  const { drawable, problems } = sentences(({ placements: [first, second] }) => {
    Object.assign(second!, { xMm: first!.xMm, yMm: first!.yMm, zMm: first!.zMm });
  });

  expect(drawable).toBe(true);
  expect(problems).toEqual(["Piezas encimadas: pieza-A (unidad 1) se encima con pieza-A (unidad 2)"]);
});

test("un problema que no nombra a su pieza la recibe", () => {
  const { problems } = sentences(({ placements }) => (placements[0]!.yMm += 50));

  expect(problems).toEqual(["Pieza en el aire: pieza-A (unidad 1), flota a 50 mm del piso, sin nada debajo"]);
});

test("un motivo equivocado dice de qué pieza es, sin los códigos del contrato", () => {
  expect(sentences(({ unplaced }) => (unplaced[0]!.reason = "EXCEEDS_DOOR")).problems).toEqual([
    `Motivo equivocado: ${good.unplaced[0]!.itemId}`,
  ]);
});

test.each(["f", "a", "flota", "con"])("nombra a la pieza aunque el mensaje empiece como su id: «%s»", (id) => {
  const rename = <T extends { itemId: string }>(piece: T): T => (piece.itemId === "pieza-A" ? { ...piece, itemId: id } : piece);
  const plan = { ...good, placements: good.placements.map(rename), unplaced: good.unplaced.map(rename) };
  plan.placements[0] = { ...plan.placements[0]!, yMm: 50 };
  const items = input.items.map((item) => (item.id === "pieza-A" ? { ...item, id } : item));

  expect(describeIssues(checkPlan({ ...input, items }, plan), plan)).toEqual([
    `Pieza en el aire: ${id} (unidad 1), flota a 50 mm del piso, sin nada debajo`,
  ]);
});

test("una pieza que no está en la carga se nombra una vez", () => {
  const { problems } = sentences(({ placements }) => (placements[0]!.itemId = "otra"));

  expect(problems).toContain("Pieza que no está en la carga: la pieza otra no está en la entrada");
});

test("una cifra equivocada dice cuál es", () => {
  expect(sentences(({ metrics }) => (metrics.loadedWeightKg = 1)).problems).toEqual([
    "Resumen equivocado: peso cargado (kg), dice 1 y debería ser 28000",
  ]);
});

test("una carga por eje equivocada dice de qué habla", () => {
  expect(sentences(({ metrics }) => (metrics.axleLoads = [{ supportId: "a", loadKg: 1 }, { supportId: "b", loadKg: 2 }])).problems).toEqual([
    "Resumen equivocado: carga por eje (kg), sobra: la entrada no trae axleSupports",
  ]);
});

test("con sobrepeso el plan se puede mostrar, aunque su ocupación pase del rango del contrato", () => {
  const light = { ...input, container: { ...input.container, maxPayloadKg: 20_000 } };
  const plan = structuredClone(good);
  plan.metrics.weightUtilization = 28_000 / 20_000;
  const { issues, drawable } = checkPlan(light, plan);

  expect(drawable).toBe(true);
  expect(issues.map(({ code }) => code)).toContain("OVERWEIGHT");
});

test.each([
  ["null", null],
  ["una lista", []],
  ["sin métricas", { ...good, metrics: undefined }],
  ["métricas vacías", { ...good, metrics: {} }],
  ["una pieza sin medidas", { ...good, placements: [{ itemId: "pieza-A" }] }],
])("un plan mal formado (%s) no se muestra, y aun así se describe", (_, plan) => {
  const check = checkPlan(input, plan);

  expect(check.drawable).toBe(false);
  expect(describeIssues(check, plan as LoadPlan)).toEqual(["Datos incompletos o fuera de rango"]);
});

test("el reporte lleva todo lo necesario para repetir la falla, con un nombre que acepta Windows", () => {
  const { issues } = checkPlan(input, null);
  const { name, content } = buildReport(input, null, issues, null, new Date("2026-12-24T18:30:05.123Z"));

  expect(name).toBe("voxa-reporte-2026-12-24T18-30-05.json");
  expect(JSON.parse(content)).toEqual({ createdAt: "2026-12-24T18:30:05.123Z", engineVersion: null, issues, input, plan: null });
});
