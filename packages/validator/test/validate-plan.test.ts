import type { EngineInput, LoadPlan, Placement } from "@cargo-3d/types";
import { describe, expect, test } from "vitest";
import contract from "../../../contracts/engine.schema.json" with { type: "json" };
import { type Issue, type IssueCode, validatePlan } from "../src/index.ts";
import { item, placement, sampleInput, samplePlan, setMetrics } from "./sample.ts";

/** Rompe una copia de la entrada y del plan correctos, y valida el resultado. */
function validateBroken(breakIt: (plan: LoadPlan, input: EngineInput) => void): Issue[] {
  const input = sampleInput();
  const plan = samplePlan();
  breakIt(plan, input);
  return validatePlan(input, plan);
}

/** Código y ruta de cada problema, ordenados: el orden de la lista no es parte de lo que se promete. */
const summary = (issues: Issue[]): string[] => issues.map(({ code, path }) => `${code} ${path}`).toSorted();

// El ! le dice al compilador que el elemento existe; el ejemplo es fijo y siempre lo tiene.
const first = (plan: LoadPlan) => plan.placements[0]!;
const second = (plan: LoadPlan) => plan.placements[1]!;
const top = (plan: LoadPlan) => plan.placements[2]!;
const section = (input: EngineInput) => input.container.sections[0]!;

/** Pone `top` más ancha que el tramo (1 100 de 1 000), con 50 mm de margen a cada lado, que usa completos. */
function widenTop(plan: LoadPlan, input: EngineInput): void {
  section(input).overhang = { leftMm: 50, rightMm: 50 };
  input.minSupportPercent = 30;
  Object.assign(input.items[1]!, { widthMm: 1100, indivisible: true });
  Object.assign(top(plan), { zMm: -50, dzMm: 1100, outOfGauge: true });
  setMetrics(plan, { outOfGaugeCount: 1, loadedVolumeMm3: 230_000_000, volumeUtilization: 0.23 });
}

/** Pone `top` más alta que el tramo (1 010 de 1 000) sobre las bases, con el margen de arriba que usa completo. */
function heightenTop(plan: LoadPlan, input: EngineInput): void {
  section(input).overhang = { topMm: 310 };
  Object.assign(input.items[1]!, { heightMm: 1010, indivisible: true });
  Object.assign(top(plan), { dyMm: 1010, outOfGauge: true });
  setMetrics(plan, { outOfGaugeCount: 1, loadedVolumeMm3: 322_000_000, volumeUtilization: 0.322 });
}

/** Parte el tramo en dos de 500 de largo: `a`, con el piso 100 más alto, lleva la primera `base` y `top`; `b`, la segunda. */
function splitSection(plan: LoadPlan, input: EngineInput): void {
  const { heightMm, ...main } = section(input);
  input.container.sections = [
    { ...main, id: "a", yMm: 100, lengthMm: 500, heightMm: heightMm - 100 },
    { ...main, id: "b", xMm: 500, lengthMm: 500, heightMm },
  ];
  Object.assign(first(plan), { sectionId: "a", yMm: 100 });
  Object.assign(second(plan), { sectionId: "b" });
  Object.assign(top(plan), { sectionId: "a", yMm: 400 });
  setMetrics(plan, { volumeUtilization: 0.1684 }); // 160 de 950 millones
}

test("un plan correcto no tiene problemas", () => {
  expect(validatePlan(sampleInput(), samplePlan())).toEqual([]);
});

interface BrokenCase {
  name: string;
  breakIt: (plan: LoadPlan, input: EngineInput) => void;
  /** Todos los problemas esperados: ni uno menos ni uno más. */
  want: `${IssueCode} ${string}`[];
}

// Cada fila rompe una regla y exige exactamente los problemas que eso causa.
const brokenCases: BrokenCase[] = [
  {
    name: "plan de otro equipo",
    breakIt: (plan) => (plan.containerId = "c-2"),
    want: ["CONTAINER_MISMATCH /containerId"],
  },
  {
    name: "tramo que no existe",
    breakIt: (plan) => (second(plan).sectionId = "otro"),
    want: ["UNKNOWN_SECTION /placements/1/sectionId"],
  },
  {
    name: "pieza inventada",
    breakIt: (plan) => {
      plan.placements.push(placement("ghost", 0, [0, 0, 500], [100, 100, 100]));
      setMetrics(plan, { placedCount: 4, loadedVolumeMm3: 161_000_000, volumeUtilization: 0.161 });
    },
    want: ["UNKNOWN_ITEM /placements/3/itemId"],
  },
  {
    name: "pieza inventada sin colocar",
    breakIt: (plan) => {
      plan.unplaced.push({ itemId: "ghost", quantity: 1, reason: "NO_SPACE_AVAILABLE" });
      setMetrics(plan, { unplacedCount: 2 });
    },
    want: ["UNKNOWN_ITEM /unplaced/1/itemId"],
  },
  {
    name: "orientación no permitida",
    breakIt: (_plan, input) => (input.items[1]!.allowedOrientations = ["WLH"]),
    want: ["ORIENTATION_NOT_ALLOWED /placements/2/orientation"],
  },
  {
    name: "medidas que no son las de su orientación",
    breakIt: (plan) => (top(plan).dyMm = 199),
    want: ["DIMENSIONS_MISMATCH /placements/2"],
  },
  {
    name: "se sale 1 mm por la puerta",
    breakIt: (plan) => (second(plan).xMm = 501),
    want: ["OUT_OF_BOUNDS /placements/1"],
  },
  {
    name: "se sale 1 mm por la izquierda, con zMm negativo y sin margen",
    breakIt: (plan) => (second(plan).zMm = -1),
    want: ["OUT_OF_BOUNDS /placements/1"],
  },
  {
    name: "se sale 1 mm por la derecha",
    breakIt: (plan) => (second(plan).zMm = 601),
    want: ["OUT_OF_BOUNDS /placements/1"],
  },
  {
    name: "queda debajo del piso del tramo",
    breakIt: (_plan, input) => (section(input).yMm = 10),
    want: ["OUT_OF_BOUNDS /placements/0", "OUT_OF_BOUNDS /placements/1"],
  },
  {
    name: "se sale 1 mm del margen izquierdo",
    breakIt: (plan, input) => {
      section(input).overhang = { leftMm: 50 };
      second(plan).zMm = -51;
    },
    want: ["OUT_OF_BOUNDS /placements/1"],
  },
  {
    name: "usa el margen y no lo dice",
    breakIt: (plan, input) => {
      widenTop(plan, input);
      delete top(plan).outOfGauge;
      setMetrics(plan, { outOfGaugeCount: 0 });
    },
    want: ["WRONG_OUT_OF_GAUGE /placements/2/outOfGauge"],
  },
  {
    name: "más ancha que el tramo, usa el margen sin ser indivisible",
    breakIt: (plan, input) => {
      widenTop(plan, input);
      delete input.items[1]!.indivisible;
    },
    want: ["OVERHANG_NOT_ALLOWED /placements/2"],
  },
  {
    name: "más alta que el tramo, usa el margen con indivisible en false",
    breakIt: (plan, input) => {
      heightenTop(plan, input);
      input.items[1]!.indivisible = false;
    },
    want: ["OVERHANG_NOT_ALLOWED /placements/2"],
  },
  {
    name: "indivisible que cabe a lo ancho, pero se asoma",
    breakIt: (plan, input) => {
      section(input).overhang = { leftMm: 50 };
      input.items[0]!.indivisible = true;
      second(plan).zMm = -50;
      second(plan).outOfGauge = true;
      setMetrics(plan, { outOfGaugeCount: 1 });
    },
    want: ["OVERHANG_NOT_ALLOWED /placements/1"],
  },
  {
    name: "indivisible que mide justo lo que el tramo, corrida 1 mm hacia el margen",
    breakIt: (plan, input) => {
      widenTop(plan, input);
      input.items[1]!.widthMm = 1000;
      Object.assign(top(plan), { zMm: 1, dzMm: 1000 });
      setMetrics(plan, { loadedVolumeMm3: 220_000_000, volumeUtilization: 0.22 });
    },
    want: ["OVERHANG_NOT_ALLOWED /placements/2"],
  },
  {
    // El margen de arriba no es suyo: es más ancha que el tramo, no más alta.
    name: "indivisible más ancha que el tramo, que además pasa del alto",
    breakIt: (plan, input) => {
      widenTop(plan, input);
      section(input).overhang!.topMm = 100;
      section(input).heightMm = 499;
      setMetrics(plan, { volumeUtilization: 0.23 / 0.499 });
    },
    want: ["OVERHANG_NOT_ALLOWED /placements/2"],
  },
  {
    name: "dice que rebasa y no rebasa",
    breakIt: (plan) => {
      second(plan).outOfGauge = true;
      setMetrics(plan, { outOfGaugeCount: 1 });
    },
    want: ["WRONG_OUT_OF_GAUGE /placements/1/outOfGauge"],
  },
  {
    name: "más ancha que la puerta",
    breakIt: (_plan, input) => (input.container.door = { widthMm: 399, heightMm: 1000 }),
    want: ["DOOR_TOO_SMALL /placements/0", "DOOR_TOO_SMALL /placements/1", "DOOR_TOO_SMALL /placements/2"],
  },
  {
    name: "más alta que la puerta",
    breakIt: (_plan, input) => (input.container.door = { widthMm: 1000, heightMm: 299 }),
    want: ["DOOR_TOO_SMALL /placements/0", "DOOR_TOO_SMALL /placements/1"],
  },
  {
    name: "dos piezas encimadas 1 mm",
    breakIt: (plan) => (second(plan).xMm = 499),
    want: ["OVERLAP /placements/0", "OVERLAP /placements/1"],
  },
  {
    name: "pieza flotando 1 mm",
    breakIt: (plan) => (top(plan).yMm = 301),
    want: ["FLOATING /placements/2"],
  },
  {
    name: "pieza a la altura correcta, pero solo toca una arista de la de abajo",
    breakIt: (plan) => (top(plan).zMm = 400),
    want: ["FLOATING /placements/2"],
  },
  {
    // top mide 400 de ancho: con 279 apoyados son 69,75 %, menos que el 70 % por omisión.
    name: "pieza con 1 mm menos del apoyo mínimo por omisión",
    breakIt: (plan) => (top(plan).zMm = 121),
    want: ["INSUFFICIENT_SUPPORT /placements/2"],
  },
  {
    name: "pieza con 1 mm menos del apoyo que pide la entrada",
    breakIt: (plan, input) => {
      input.minSupportPercent = 100;
      top(plan).zMm = 1;
    },
    want: ["INSUFFICIENT_SUPPORT /placements/2"],
  },
  {
    name: "pieza sobre otra que no es apilable",
    breakIt: (_plan, input) => (input.items[0]!.stackable = false),
    want: ["ON_NON_STACKABLE /placements/2"],
  },
  {
    // top pesa 10 kg y descansa completa en la primera base.
    name: "pieza que carga 1 kg más de lo que aguanta",
    breakIt: (_plan, input) => (input.items[0]!.maxLoadOnTopKg = 9),
    want: ["TOP_LOAD_EXCEEDED /placements/0"],
  },
  {
    name: "pieza que no aguanta nada encima",
    breakIt: (_plan, input) => (input.items[0]!.maxLoadOnTopKg = 0),
    want: ["TOP_LOAD_EXCEEDED /placements/0"],
  },
  {
    name: "pieza no apilable que además trae límite: un solo problema",
    breakIt: (_plan, input) => Object.assign(input.items[0]!, { stackable: false, maxLoadOnTopKg: 0 }),
    want: ["ON_NON_STACKABLE /placements/2"],
  },
  {
    // Mitad y mitad: 5 kg a cada base.
    name: "pieza repartida entre dos que aguantan menos que su parte",
    breakIt: (plan, input) => {
      input.items[0]!.maxLoadOnTopKg = 4;
      top(plan).xMm = 250;
    },
    want: ["TOP_LOAD_EXCEEDED /placements/0", "TOP_LOAD_EXCEEDED /placements/1"],
  },
  {
    // 251 de 500 mm en la primera: 5,02 kg. A la segunda le tocan 4,98.
    name: "pieza que carga 20 gramos más de lo que aguanta",
    breakIt: (plan, input) => {
      input.items[0]!.maxLoadOnTopKg = 5;
      top(plan).xMm = 249;
    },
    want: ["TOP_LOAD_EXCEEDED /placements/0"],
  },
  {
    // El contrato no deja pasar de 1 a weightUtilization, pero el sobrepeso se tiene que ver igual.
    name: "pesa más que el máximo",
    breakIt: (plan, input) => {
      input.container.maxPayloadKg = 49;
      plan.unplaced[0]!.reason = "EXCEEDS_MAX_WEIGHT";
      setMetrics(plan, { weightUtilization: 50 / 49 });
    },
    want: ["OVERWEIGHT /placements", "SCHEMA_VIOLATION /metrics/weightUtilization"],
  },
  {
    name: "número de unidad que no existe",
    breakIt: (plan) => (second(plan).instance = 2),
    want: ["INSTANCE_OUT_OF_RANGE /placements/1/instance"],
  },
  {
    name: "la misma unidad dos veces",
    breakIt: (plan) => (second(plan).instance = 0),
    want: ["DUPLICATE_UNIT /placements/1/instance"],
  },
  {
    name: "una unidad se perdió",
    breakIt: (plan) => {
      plan.unplaced = [];
      setMetrics(plan, { unplacedCount: 0 });
    },
    want: ["QUANTITY_MISMATCH "],
  },
  {
    name: "sobran unidades sin colocar",
    breakIt: (plan) => {
      plan.unplaced[0]!.quantity = 2;
      setMetrics(plan, { unplacedCount: 2 });
    },
    want: ["QUANTITY_MISMATCH "],
  },
  {
    name: "misma pieza y mismo motivo en dos grupos",
    breakIt: (plan, input) => {
      input.items[2]!.quantity = 2;
      plan.unplaced.push({ itemId: "heavy", quantity: 1, reason: "WEIGHT_LIMIT_REACHED" });
      setMetrics(plan, { unplacedCount: 2 });
    },
    want: ["DUPLICATE_UNPLACED /unplaced/1"],
  },
  { name: "métrica: colocadas", breakIt: (p) => setMetrics(p, { placedCount: 4 }), want: ["WRONG_METRIC /metrics/placedCount"] },
  { name: "métrica: sin colocar", breakIt: (p) => setMetrics(p, { unplacedCount: 0 }), want: ["WRONG_METRIC /metrics/unplacedCount"] },
  { name: "métrica: sobredimensionadas", breakIt: (p) => setMetrics(p, { outOfGaugeCount: 1 }), want: ["WRONG_METRIC /metrics/outOfGaugeCount"] },
  { name: "métrica: peso", breakIt: (p) => setMetrics(p, { loadedWeightKg: 51 }), want: ["WRONG_METRIC /metrics/loadedWeightKg"] },
  { name: "métrica: volumen", breakIt: (p) => setMetrics(p, { loadedVolumeMm3: 160_000_001 }), want: ["WRONG_METRIC /metrics/loadedVolumeMm3"] },
  { name: "métrica: ocupación de volumen", breakIt: (p) => setMetrics(p, { volumeUtilization: 0.1602 }), want: ["WRONG_METRIC /metrics/volumeUtilization"] },
  { name: "métrica: ocupación de peso", breakIt: (p) => setMetrics(p, { weightUtilization: 0.4998 }), want: ["WRONG_METRIC /metrics/weightUtilization"] },
  {
    name: "entrada con un id de pieza repetido",
    breakIt: (_plan, input) => input.items.push(item("base", 1, 1, 1, 1, 1)),
    want: ["DUPLICATE_ITEM_ID /items/3/id"],
  },
  {
    name: "entrada con puerta y margen",
    breakIt: (_plan, input) => {
      input.container.door = { widthMm: 1000, heightMm: 1000 };
      section(input).overhang = { topMm: 1 };
    },
    want: ["OVERHANG_WITH_DOOR /container/sections/0/overhang"],
  },
  {
    name: "dos tramos: pieza dentro del equipo, pero no del tramo que dice",
    breakIt: (plan, input) => {
      splitSection(plan, input);
      second(plan).sectionId = "a";
    },
    want: ["OUT_OF_BOUNDS /placements/1"],
  },
  {
    name: "dos tramos: pieza que cruza el escalón 1 mm",
    breakIt: (plan, input) => {
      splitSection(plan, input);
      top(plan).xMm = 1;
    },
    want: ["OUT_OF_BOUNDS /placements/2"],
  },
  {
    name: "dos tramos: pieza del bajo a la altura del piso del alto",
    breakIt: (plan, input) => {
      splitSection(plan, input);
      second(plan).yMm = 100;
    },
    want: ["FLOATING /placements/1"],
  },
  {
    name: "entrada con dos tramos del mismo nombre",
    breakIt: (plan, input) => {
      splitSection(plan, input);
      input.container.sections[1]!.id = "a";
    },
    want: ["DUPLICATE_SECTION_ID /container/sections/1/id"],
  },
  {
    name: "entrada con dos tramos que comparten 1 mm de largo",
    breakIt: (plan, input) => {
      splitSection(plan, input);
      input.container.sections[1]!.xMm = 499;
    },
    want: ["SECTIONS_OVERLAP /container/sections/1"],
  },
  {
    name: "entrada con dos tramos, uno arriba del otro",
    breakIt: (plan, input) => {
      splitSection(plan, input);
      Object.assign(input.container.sections[1]!, { xMm: 0, yMm: 1000 });
    },
    want: ["SECTIONS_OVERLAP /container/sections/1"],
  },
  {
    name: "entrada con puerta y dos tramos",
    breakIt: (plan, input) => {
      splitSection(plan, input);
      input.container.door = { widthMm: 1000, heightMm: 1000 };
    },
    want: ["SECTIONS_WITH_DOOR /container/door"],
  },
];

test.each(brokenCases)("detecta: $name", ({ breakIt, want }) => {
  expect(summary(validateBroken(breakIt))).toEqual(want.toSorted());
});

// Lo que está justo en el límite es válido: si una regla se pasa de estricta, estas pruebas fallan.
const validCases: Pick<BrokenCase, "name" | "breakIt">[] = [
  {
    name: "dos tramos con el piso a distinta altura",
    breakIt: splitSection,
  },
  {
    name: "una indivisible más ancha que el tramo, que usa todo el margen de los lados",
    breakIt: widenTop,
  },
  {
    name: "una indivisible más alta que el tramo, que usa todo el margen de arriba",
    breakIt: heightenTop,
  },
  {
    // Centrar es una preferencia del motor, no una regla: con otro reparto el plan también es válido.
    name: "una indivisible más ancha que el tramo, sin centrar",
    breakIt: (plan, input) => {
      widenTop(plan, input);
      section(input).overhang = { leftMm: 20, rightMm: 80 };
      top(plan).zMm = -20;
    },
  },
  {
    name: "piezas pegadas a la pared de la puerta y a la pared derecha",
    breakIt: (plan) => (second(plan).zMm = 600),
  },
  { name: "una puerta del tamaño exacto de la pieza", breakIt: (_p, input) => (input.container.door = { widthMm: 400, heightMm: 300 }) },
  { name: "un equipo con puerta y margen en cero", breakIt: (_p, input) => {
      input.container.door = { widthMm: 1000, heightMm: 1000 };
      section(input).overhang = { topMm: 0 };
    } },
  { name: "una pieza con justo el apoyo mínimo por omisión (70 %)", breakIt: (plan) => (top(plan).zMm = 120) },
  { name: "una pieza con justo el apoyo que pide la entrada (1 %)", breakIt: (plan, input) => {
      input.minSupportPercent = 1;
      top(plan).zMm = 396;
    } },
  { name: "una pieza que carga justo lo que aguanta", breakIt: (_plan, input) => (input.items[0]!.maxLoadOnTopKg = 10) },
  { name: "una pieza repartida entre dos que aguantan justo su parte", breakIt: (plan, input) => {
      input.items[0]!.maxLoadOnTopKg = 5;
      top(plan).xMm = 250;
    } },
  { name: "una pieza que no aguanta nada y no tiene nada encima", breakIt: (_plan, input) => (input.items[1]!.maxLoadOnTopKg = 0) },
  { name: "una carga que pesa justo el máximo", breakIt: (plan, input) => {
      input.container.maxPayloadKg = 50;
      plan.unplaced[0]!.reason = "EXCEEDS_MAX_WEIGHT";
      setMetrics(plan, { weightUtilization: 1 });
    } },
  { name: "ocupaciones redondeadas a 4 decimales", breakIt: (plan) => setMetrics(plan, { volumeUtilization: 0.16004 }) },
];

test.each(validCases)("acepta: $name", ({ breakIt }) => {
  expect(validateBroken(breakIt)).toEqual([]);
});

describe("peso encima en tres niveles", () => {
  // Tres cajas iguales de 40 kg, una sobre otra: la de abajo carga 80 kg y la de en medio, 40.
  const pile = (limit: number, order: readonly number[]): Issue[] => {
    const input = sampleInput();
    input.container.maxPayloadKg = 120;
    input.items = [{ ...item("caja", 500, 400, 300, 40, 3), maxLoadOnTopKg: limit }];
    const plan = samplePlan();
    plan.placements = order.map((level) => placement("caja", level, [0, level * 300, 0], [500, 300, 400]));
    plan.unplaced = [];
    setMetrics(plan, { unplacedCount: 0, loadedWeightKg: 120, loadedVolumeMm3: 180_000_000, volumeUtilization: 0.18, weightUtilization: 1 });
    return validatePlan(input, plan);
  };

  test.each([
    { limit: 80, want: [] },
    { limit: 79, want: ["caja (unidad 1) carga 80 kg encima y aguanta 79 kg"] },
    { limit: 40, want: ["caja (unidad 1) carga 80 kg encima y aguanta 40 kg"] },
    { limit: 39, want: ["caja (unidad 1) carga 80 kg encima y aguanta 39 kg", "caja (unidad 2) carga 40 kg encima y aguanta 39 kg"] },
  ])("cada caja aguanta $limit kg", ({ limit, want }) => {
    // El orden de la lista no cambia el resultado: un plan movido a mano puede traer primero la de arriba.
    for (const order of [[0, 1, 2], [2, 1, 0], [1, 2, 0]]) {
      expect(pile(limit, order).map(({ message }) => message).toSorted()).toEqual(want);
    }
  });
});

// El mismo caso está en stacking_test.go del motor: los dos tienen que redondear igual. Con 100 kg en tercios, las partes
// son 33 334 y 66 667 g, y la base carga 1 g más que los 120 kg que tiene encima.
test.each([
  { limit: 120, want: ["base (unidad 1) carga 120,001 kg encima y aguanta 120 kg"] },
  { limit: 121, want: [] },
])("el reparto redondea cada parte hacia arriba al gramo: base que aguanta $limit kg", ({ limit, want }) => {
  const input = sampleInput();
  input.container.maxPayloadKg = 130;
  input.items = [{ ...item("base", 900, 400, 300, 10, 1), maxLoadOnTopKg: limit }, item("corta", 300, 400, 200, 10, 1), item("larga", 600, 400, 200, 10, 1), item("top", 900, 400, 200, 100, 1)];
  const plan = samplePlan();
  plan.placements = [
    placement("base", 0, [0, 0, 0], [900, 300, 400]),
    placement("corta", 0, [0, 300, 0], [300, 200, 400]),
    placement("larga", 0, [300, 300, 0], [600, 200, 400]),
    placement("top", 0, [0, 500, 0], [900, 200, 400]),
  ];
  plan.unplaced = [];
  setMetrics(plan, { placedCount: 4, unplacedCount: 0, loadedWeightKg: 130, loadedVolumeMm3: 252_000_000, volumeUtilization: 0.252, weightUtilization: 1 });
  expect(validatePlan(input, plan).map(({ message }) => message)).toEqual(want);
});

// La misma tabla está en delivery_test.go del motor: los dos tienen que decidir igual en los límites. La pieza que baja
// primero ocupa x 1000–2000, y 500–1000, z 1000–2000, sobre una base de su misma parada.
describe("salida en cada parada", () => {
  type Triple = [number, number, number];
  const check = (door: boolean, others: { stop?: number; at: Triple; size: Triple }[]): string[] => {
    const input = sampleInput();
    input.container.sections[0] = { ...section(input), lengthMm: 10_000, widthMm: 3000, heightMm: 4000 };
    if (door) input.container.door = { widthMm: 3000, heightMm: 4000 };
    const boxes = [{ stop: 1, at: [1000, 500, 1000] as Triple, size: [1000, 500, 1000] as Triple }, ...others];
    input.items = boxes.map(({ stop, size: [dx, dy, dz] }, index) => ({
      ...item(`p${index}`, dx, dz, dy, 1, 1),
      ...(stop === undefined ? {} : { deliverySequence: stop }),
    }));
    const plan = samplePlan();
    plan.placements = boxes.map(({ at, size }, index) => placement(`p${index}`, 0, at, size));
    const issues = validatePlan(input, plan);
    // Con un problema de contrato no se revisa la salida, y la prueba pasaría sin probar nada.
    expect(issues.filter(({ code }) => code === "SCHEMA_VIOLATION" || code === "DUPLICATE_ITEM_ID")).toEqual([]);
    // Aquí solo importa la salida: algunas piezas flotan a propósito.
    return issues
      .filter(({ code }) => code === "BLOCKS_DELIVERY")
      .map(({ path, relatedPath, message }) => `${path} ${relatedPath} ${message}`);
  };

  const cases: { name: string; stop?: number; at: Triple; size: Triple; door: boolean; noDoor: boolean }[] = [
    { name: "delante, a su altura", stop: 2, at: [2000, 500, 1000], size: [500, 500, 1000], door: false, noDoor: true },
    { name: "delante, con espacio de por medio", stop: 2, at: [4000, 500, 1000], size: [500, 500, 1000], door: false, noDoor: true },
    { name: "delante, en el piso y más baja", stop: 2, at: [2000, 0, 1000], size: [500, 100, 1000], door: false, noDoor: true },
    { name: "delante, comparte 1 mm de ancho", stop: 2, at: [2000, 0, 1999], size: [500, 500, 500], door: false, noDoor: true },
    { name: "delante, pero al lado", stop: 2, at: [2000, 0, 2000], size: [500, 500, 500], door: true, noDoor: true },
    { name: "delante, justo por arriba", stop: 2, at: [2000, 1000, 1000], size: [500, 500, 1000], door: true, noDoor: true },
    { name: "delante, 1 mm más abajo que su cara de arriba", stop: 2, at: [2000, 999, 1000], size: [500, 500, 1000], door: false, noDoor: true },
    { name: "detrás", stop: 2, at: [0, 0, 1000], size: [1000, 1000, 1000], door: true, noDoor: true },
    { name: "encima", stop: 2, at: [1000, 1000, 1000], size: [1000, 500, 1000], door: false, noDoor: false },
    { name: "encima, tocando 1 mm", stop: 2, at: [1999, 1000, 1000], size: [1000, 500, 1000], door: false, noDoor: false },
    { name: "más arriba, sin tocarla", stop: 2, at: [1000, 1001, 1000], size: [1000, 500, 1000], door: true, noDoor: true },
    { name: "debajo", stop: 2, at: [1000, 0, 1000], size: [1000, 500, 1000], door: true, noDoor: true },
    { name: "debajo y salida hacia la puerta", stop: 2, at: [1000, 0, 1000], size: [3000, 500, 1000], door: true, noDoor: true },
    { name: "a un lado", stop: 2, at: [1000, 0, 0], size: [1000, 500, 1000], door: true, noDoor: true },
    { name: "delante, de la misma parada", stop: 1, at: [2000, 0, 1000], size: [500, 500, 1000], door: true, noDoor: true },
    { name: "delante, sin parada: baja después de todas", at: [2000, 0, 1000], size: [500, 500, 1000], door: false, noDoor: true },
  ];

  test.each(cases)("$name", ({ door, noDoor, ...other }) => {
    expect(check(true, [other]).length, "con puerta").toBe(door ? 0 : 1);
    expect(check(false, [other]).length, "sin puerta").toBe(noDoor ? 0 : 1);
  });

  test("sin puerta, basta un lado libre", () => {
    const left = { stop: 2, at: [1000, 0, 0] as Triple, size: [1000, 500, 1000] as Triple };
    const right = { stop: 3, at: [1999, 0, 2000] as Triple, size: [1000, 500, 400] as Triple };
    expect(check(false, [left])).toEqual([]);
    expect(check(false, [right])).toEqual([]);
    expect(check(false, [left, right])).toEqual([
      "/placements/0 /placements/1 p0 (unidad 1) baja en la entrega 1 y le tapa los dos lados carga que baja después: p1 (unidad 1) y p2 (unidad 1)",
    ]);
    expect(check(false, [left, { ...right, at: [2000, 0, 2000] }])).toEqual([]);
  });

  test("el mensaje dice qué pieza no sale y cuál le estorba", () => {
    expect(check(true, [{ stop: 2, at: [2000, 0, 1000], size: [500, 500, 1000] }])).toEqual([
      "/placements/0 /placements/1 p0 (unidad 1) baja en la entrega 1 y le tapa la salida hacia la puerta carga que baja después: p1 (unidad 1)",
    ]);
    expect(check(true, [{ stop: 2, at: [1000, 1000, 1000], size: [1000, 500, 1000] }])).toEqual([
      "/placements/0 /placements/1 p0 (unidad 1) baja en la entrega 1 y tiene encima carga que baja después: p1 (unidad 1)",
    ]);
  });
});

// La muestra pesa 50 kg: base en los centros 250 y 750, y top en 250. Con apoyos en 150 y 850 (700 mm de separación):
// atrás (20 × 100 + 20 × 600 + 10 × 100) / 700 = 21,43 kg; al frente, 28,57 kg.
describe("peso por eje", () => {
  const check = (frontMax: number, rearMax: number, loads: [number, number] = [29, 21]): string[] => {
    const input = sampleInput();
    input.container.axleSupports = [
      { id: "frente", xMm: 150, maxLoadKg: frontMax },
      { id: "atras", xMm: 850, maxLoadKg: rearMax },
    ];
    const plan = samplePlan();
    setMetrics(plan, { axleLoads: [{ supportId: "frente", loadKg: loads[0] }, { supportId: "atras", loadKg: loads[1] }] });
    return validatePlan(input, plan).map(({ code, path, message }) => `${code} ${path} ${message}`);
  };

  test("cada apoyo se compara con su propio máximo", () => {
    expect(check(29, 22)).toEqual([]);
    expect(check(28, 22)).toEqual(["AXLE_OVERLOADED /placements el apoyo frente carga 28,6 kg y admite 28 kg"]);
    expect(check(29, 21)).toEqual(["AXLE_OVERLOADED /placements el apoyo atras carga 21,5 kg y admite 21 kg"]);
  });

  test("justo en el máximo cumple, también con un apoyo antes de la caja", () => {
    const input = sampleInput();
    input.container.axleSupports = [
      { id: "frente", xMm: -550, maxLoadKg: 20 },
      { id: "atras", xMm: 1450, maxLoadKg: 25 },
    ];
    const plan = samplePlan();
    // Centros recorridos para que la suma sea exacta: 20 × 800 + 20 × 1 300 + 10 × 800 = 50 000; entre 2 000, 25.
    setMetrics(plan, { axleLoads: [{ supportId: "frente", loadKg: 25 }, { supportId: "atras", loadKg: 25 }] });
    expect(validatePlan(input, plan).map(({ code }) => code)).toEqual(["AXLE_OVERLOADED"]);
    input.container.axleSupports[0]!.maxLoadKg = 25;
    expect(validatePlan(input, plan)).toEqual([]);
  });

  test("las cargas del plan tienen que ser las de sus piezas", () => {
    expect(check(50, 50, [28, 22])).toEqual([
      "WRONG_METRIC /metrics/axleLoads/0/loadKg dice 28 y debería ser 29",
      "WRONG_METRIC /metrics/axleLoads/1/loadKg dice 22 y debería ser 21",
    ]);
    expect(check(50, 50, [29, 22])).toContain("WRONG_METRIC /metrics/axleLoads suman 51 y la carga pesa 50");
  });

  test("axleLoads viene si, y solo si, el equipo trae apoyos", () => {
    const loads = [{ supportId: "frente", loadKg: 29 }, { supportId: "atras", loadKg: 21 }];
    const plan = samplePlan();
    setMetrics(plan, { axleLoads: loads });
    expect(validatePlan(sampleInput(), plan).map(({ path, message }) => `${path} ${message}`)).toEqual([
      "/metrics/axleLoads sobra: la entrada no trae axleSupports",
    ]);

    const input = sampleInput();
    input.container.axleSupports = [{ id: "frente", xMm: 150, maxLoadKg: 50 }, { id: "atras", xMm: 850, maxLoadKg: 50 }];
    expect(validatePlan(input, samplePlan()).map(({ path, message }) => `${path} ${message}`)).toEqual([
      "/metrics/axleLoads falta: la entrada trae axleSupports",
    ]);
    setMetrics(plan, { axleLoads: loads.toReversed() });
    expect(validatePlan(input, plan).map(({ path }) => path)).toEqual(["/metrics/axleLoads/0/supportId", "/metrics/axleLoads/1/supportId"]);
  });

  test("sin apoyos, AXLE_LIMIT_EXCEEDED se rechaza; con ellos, se acepta", () => {
    const input = sampleInput();
    const plan = samplePlan();
    plan.unplaced[0]!.reason = "AXLE_LIMIT_EXCEEDED";
    expect(validatePlan(input, plan).map(({ code }) => code)).toEqual(["WRONG_UNPLACED_REASON"]);

    input.container.axleSupports = [{ id: "frente", xMm: 150, maxLoadKg: 50 }, { id: "atras", xMm: 850, maxLoadKg: 50 }];
    setMetrics(plan, { axleLoads: [{ supportId: "frente", loadKg: 29 }, { supportId: "atras", loadKg: 21 }] });
    expect(validatePlan(input, plan)).toEqual([]);
  });

  test.each([
    { name: "al revés", supports: [{ id: "a", xMm: 850 }, { id: "b", xMm: 150 }] },
    { name: "en el mismo lugar", supports: [{ id: "a", xMm: 850 }, { id: "b", xMm: 850 }] },
    { name: "con el mismo id", supports: [{ id: "a", xMm: 150 }, { id: "a", xMm: 850 }] },
  ])("los apoyos $name se rechazan", ({ supports }) => {
    const input = sampleInput();
    input.container.axleSupports = supports.map((support) => ({ ...support, maxLoadKg: 50 }));
    expect(validatePlan(input, samplePlan()).map(({ code }) => code)).toEqual(["INVALID_AXLE_SUPPORTS"]);
  });
});

describe("motivo de una pieza sin colocar", () => {
  // heavy: 100 × 100 × 100 mm y 60 kg. En el plan ya van 50 kg.
  const reasonCases: {
    name: string;
    change: (input: EngineInput) => void;
    accepted: string[];
    /** Solo si `change` cambia el volumen del tramo. */
    volumeUtilization?: number;
  }[] = [
    {
      name: "no cabe en ninguna orientación",
      change: (input) => (input.items[2]!.lengthMm = 1001),
      accepted: ["EXCEEDS_DIMENSIONS"],
    },
    {
      name: "no cabe y además pesa de más: gana el primero",
      change: (input) => Object.assign(input.items[2]!, { lengthMm: 1001, weightKg: 101 }),
      accepted: ["EXCEEDS_DIMENSIONS"],
    },
    {
      name: "cabe, pero no pasa por la puerta",
      change: (input) => {
        input.container.door = { widthMm: 400, heightMm: 300 };
        Object.assign(input.items[2]!, { lengthMm: 401, widthMm: 401, heightMm: 401 });
      },
      accepted: ["EXCEEDS_DOOR"],
    },
    {
      // Acostada a lo largo pasaría por la puerta, pero no cabe adentro: esa orientación no cuenta.
      name: "la orientación que pasa por la puerta no cabe adentro",
      change: (input) => {
        input.container.door = { widthMm: 400, heightMm: 300 };
        section(input).widthMm = 1200;
        Object.assign(input.items[2]!, { lengthMm: 1200, widthMm: 300, heightMm: 300 });
      },
      volumeUtilization: 0.16 / 1.2,
      accepted: ["EXCEEDS_DOOR"],
    },
    {
      name: "mide justo lo mismo que el tramo: sí cabe",
      change: (input) => Object.assign(input.items[2]!, { lengthMm: 1000, widthMm: 1000, heightMm: 1000 }),
      accepted: ["WEIGHT_LIMIT_REACHED", "NO_SPACE_AVAILABLE", "TIME_LIMIT_REACHED"],
    },
    {
      name: "solo cabe usando el margen, y no es indivisible: no cabe",
      change: (input) => {
        section(input).overhang = { topMm: 1 };
        input.items[2]!.heightMm = 1001;
      },
      accepted: ["EXCEEDS_DIMENSIONS"],
    },
    {
      name: "solo cabe usando el margen, y es indivisible: sí cabe",
      change: (input) => {
        section(input).overhang = { topMm: 1 };
        Object.assign(input.items[2]!, { heightMm: 1001, indivisible: true });
      },
      accepted: ["WEIGHT_LIMIT_REACHED", "NO_SPACE_AVAILABLE", "TIME_LIMIT_REACHED"],
    },
    {
      name: "una sola unidad pesa justo el máximo: no pesa de más",
      change: (input) => (input.items[2]!.weightKg = 100),
      accepted: ["WEIGHT_LIMIT_REACHED", "NO_SPACE_AVAILABLE", "TIME_LIMIT_REACHED"],
    },
    {
      name: "una sola unidad pesa más que el máximo",
      change: (input) => (input.items[2]!.weightKg = 101),
      accepted: ["EXCEEDS_MAX_WEIGHT"],
    },
    {
      // En su turno pudo quedar peso y no hueco: el plan no lo dice, así que se aceptan los tres.
      name: "al final ya no queda peso para ella",
      change: () => {},
      accepted: ["WEIGHT_LIMIT_REACHED", "NO_SPACE_AVAILABLE", "TIME_LIMIT_REACHED"],
    },
    {
      name: "todavía cabía en peso, justo hasta el máximo",
      change: (input) => (input.items[2]!.weightKg = 50),
      accepted: ["NO_SPACE_AVAILABLE", "TIME_LIMIT_REACHED"],
    },
    {
      // base y top no dicen su parada: bajan después de heavy, y pudieron taparle la salida.
      name: "la carga baja en dos paradas",
      change: (input) => (input.items[2]!.deliverySequence = 1),
      accepted: ["WEIGHT_LIMIT_REACHED", "NO_SPACE_AVAILABLE", "DELIVERY_ORDER_BLOCKED", "TIME_LIMIT_REACHED"],
    },
    {
      name: "toda la carga baja en la misma parada",
      change: (input) => input.items.forEach((each) => (each.deliverySequence = 2)),
      accepted: ["WEIGHT_LIMIT_REACHED", "NO_SPACE_AVAILABLE", "TIME_LIMIT_REACHED"],
    },
  ];
  const reasons = [
    "EXCEEDS_DIMENSIONS",
    "EXCEEDS_DOOR",
    "EXCEEDS_MAX_WEIGHT",
    "WEIGHT_LIMIT_REACHED",
    "NO_SPACE_AVAILABLE",
    "DELIVERY_ORDER_BLOCKED",
    "AXLE_LIMIT_EXCEEDED",
    "TIME_LIMIT_REACHED",
  ] as const;

  test.each(reasonCases)("$name", ({ change, accepted, volumeUtilization = 0.16 }) => {
    for (const reason of reasons) {
      const issues = validateBroken((plan, input) => {
        change(input);
        plan.unplaced[0]!.reason = reason;
        setMetrics(plan, { volumeUtilization });
      });
      expect(summary(issues), reason).toEqual(
        accepted.includes(reason) ? [] : ["WRONG_UNPLACED_REASON /unplaced/0/reason"],
      );
    }
  });
});

describe("contrato", () => {
  const schemaCases: { name: string; breakIt: (plan: LoadPlan) => void; path: string }[] = [
    // El motor en Go quita este campo al leer un plan: solo el esquema lo rechaza (P-010).
    { name: "outOfGauge en false", breakIt: (p) => Object.assign(first(p), { outOfGauge: false }), path: "/placements/0/outOfGauge" },
    { name: "decimales", breakIt: (p) => (first(p).xMm = 0.5), path: "/placements/0/xMm" },
    { name: "NaN", breakIt: (p) => (first(p).xMm = Number.NaN), path: "/placements/0/xMm" },
    { name: "infinito", breakIt: (p) => (first(p).xMm = Number.POSITIVE_INFINITY), path: "/placements/0/xMm" },
    { name: "campo desconocido", breakIt: (p) => Object.assign(p, { color: "rojo" }), path: "/color" },
  ];
  test.each(schemaCases)("rechaza $name", ({ breakIt, path }) => {
    const issues = validateBroken(breakIt);
    expect(summary(issues)).toEqual([`SCHEMA_VIOLATION ${path}`]);
    expect(issues[0]?.source).toBe("plan");
  });

  // Con números así de grandes, la geometría del motor en Go se desborda (P-029).
  test.each([
    ["xMm", 60_000],
    ["yMm", 10_500],
    ["zMm", 7_000],
    ["dxMm", 30_000],
    ["dyMm", 30_000],
    ["dzMm", 30_000],
  ] as const)("rechaza %s mayor que %i", (field, limit) => {
    const pathsFor = (value: number) => {
      const issues = validateBroken((plan) => (first(plan)[field] = value));
      return issues.filter(({ code }) => code === "SCHEMA_VIOLATION").map(({ path }) => path);
    };
    expect(pathsFor(limit)).toEqual([]);
    expect(pathsFor(limit + 1)).toEqual([`/placements/0/${field}`]);
    expect(pathsFor(Number.MAX_SAFE_INTEGER)).toEqual([`/placements/0/${field}`]);
  });

  test.each([undefined, null, 3, "plan", []])("rechaza %j en lugar del plan o de la entrada", (value) => {
    expect(summary(validatePlan(sampleInput(), value))).toEqual(["SCHEMA_VIOLATION "]);
    expect(summary(validatePlan(value, samplePlan()))).toEqual(["SCHEMA_VIOLATION "]);
  });

  test("nombra los campos que faltan, y solo esos", () => {
    const issues = validateBroken((plan) => {
      delete (plan as Partial<LoadPlan>).unplaced;
      delete (plan as Partial<LoadPlan>).metrics;
      delete (first(plan) as Partial<Placement>).itemId;
    });
    expect(issues.map(({ path, message }) => `${path} ${message}`).toSorted()).toEqual([
      " falta: unplaced, metrics",
      "/placements/0 falta: itemId",
    ]);
  });

  // No llegan de un JSON, pero sí de un objeto armado en memoria: se reportan en vez de detener el programa.
  test("reporta un valor que no se puede escribir en JSON", () => {
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    for (const value of [cyclic, { xMm: 1n }]) {
      expect(summary(validatePlan(sampleInput(), value))).toEqual(["SCHEMA_VIOLATION "]);
    }
  });

  test("explica el límite que se rompió", () => {
    const [issue] = validateBroken((plan) => (first(plan).xMm = -1));
    expect(issue?.message).toBe("no puede ser menor que 0");
  });
});

test("regresa todos los problemas, no solo el primero", () => {
  const issues = validateBroken((plan) => {
    plan.containerId = "c-2";
    second(plan).xMm = 499;
    top(plan).yMm = 301;
    setMetrics(plan, { placedCount: 9 });
  });

  expect(summary(issues)).toEqual([
    "CONTAINER_MISMATCH /containerId",
    "FLOATING /placements/2",
    "OVERLAP /placements/0",
    "OVERLAP /placements/1",
    "WRONG_METRIC /metrics/placedCount",
  ]);
});

test("un traslape dice cuáles son las dos unidades", () => {
  const issues = validateBroken((plan) => (second(plan).xMm = 499));
  expect(issues).toMatchObject([
    { path: "/placements/0", relatedPath: "/placements/1", message: "base (unidad 1) se encima con base (unidad 2)" },
    { path: "/placements/1", relatedPath: "/placements/0", message: "base (unidad 2) se encima con base (unidad 1)" },
  ]);
});

test("una pieza con poco apoyo dice cuánto tiene, redondeado hacia abajo", () => {
  const [issue] = validateBroken((plan) => (top(plan).zMm = 121));
  expect(issue?.message).toBe("apoya 69,7 % de su base y el mínimo es 70 %");
});

// El 70 está escrito aquí y en el motor a propósito; el contrato dice cuál es.
test("el apoyo mínimo por omisión es el del contrato", () => {
  const { default: percent } = contract.$defs.EngineInput.properties.minSupportPercent;
  // top mide 400 de ancho: cada 4 mm son 1 %.
  const supportedBy = (value: number) => validateBroken((plan) => (top(plan).zMm = 400 - value * 4));
  expect(summary(supportedBy(percent))).toEqual([]);
  expect(summary(supportedBy(percent - 1))).toEqual(["INSUFFICIENT_SUPPORT /placements/2"]);
});

test("una pieza sobre carga no apilable dice sobre cuál está", () => {
  const [issue] = validateBroken((_plan, input) => (input.items[0]!.stackable = false));
  expect(issue).toMatchObject({
    path: "/placements/2",
    relatedPath: "/placements/0",
    message: "top (unidad 1) está sobre carga no apilable: base (unidad 1)",
  });
});

// Con un problema por pareja serían casi 4,5 millones; con uno por pieza, la lista crece igual que el plan.
test("con todas las piezas en el mismo lugar reporta cada pieza una vez", () => {
  const count = 3000;
  const issues = validateBroken((plan, input) => {
    input.items[0]!.quantity = count;
    plan.placements = Array.from({ length: count }, (_, unit) => placement("base", unit, [0, 0, 0], [500, 300, 400]));
  });

  const clashes = issues.filter(({ code }) => code === "OVERLAP");
  expect(clashes).toHaveLength(count);
  expect(clashes[0]?.message).toBe("base (unidad 1) se encima con base (unidad 2) y 2998 más");
});

test("no modifica la entrada ni el plan", () => {
  const input = sampleInput();
  const plan = samplePlan();
  validatePlan(input, plan);
  expect(input).toEqual(sampleInput());
  expect(plan).toEqual(samplePlan());
});
