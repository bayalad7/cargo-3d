import type { EngineInput, LoadPlan } from "@cargo-3d/types";
import { validatePlan, type Issue, type IssueCode } from "@cargo-3d/validator";

/** Lo que dijo el validador de un plan. */
export interface PlanCheck {
  /** Vacía si el plan es válido. */
  issues: readonly Issue[];
  /** ¿Se puede mostrar? Un plan que rompe una regla sí, para ver dónde está el error. Uno mal formado no: le faltan datos. */
  drawable: boolean;
}

/**
 * Revisa un plan recién llegado con el validador independiente.
 *
 * **Por qué así:** corre directo, sin otro hilo: con 2 000 piezas, el máximo de la API, tarda unos 30 ms.
 */
export function checkPlan(input: EngineInput, plan: unknown): PlanCheck {
  const issues = validatePlan(input, plan);
  // Un valor fuera de rango en las métricas no estorba para dibujar: con sobrepeso, la ocupación pasa de 1.
  const drawable = !issues.some(({ code, source, path }) => code === "SCHEMA_VIOLATION" && source === "plan" && !path.startsWith("/metrics/"));
  return { issues, drawable };
}

/** Qué significa cada código para quien va a cargar. Al ser un `Record`, un código nuevo sin texto no compila. */
const TITLES: Readonly<Record<IssueCode, string>> = {
  SCHEMA_VIOLATION: "Datos incompletos o fuera de rango",
  DUPLICATE_ITEM_ID: "Nombre de pieza repetido",
  DUPLICATE_SECTION_ID: "Nombre de tramo repetido",
  SECTIONS_OVERLAP: "Tramos del equipo encimados",
  SECTIONS_WITH_DOOR: "Equipo con puerta y varios tramos",
  OVERHANG_WITH_DOOR: "Equipo con puerta y margen de sobredimensión",
  INVALID_AXLE_SUPPORTS: "Apoyos de los ejes mal capturados",
  CONTAINER_MISMATCH: "El plan es de otro equipo",
  UNKNOWN_ITEM: "Pieza que no está en la carga",
  UNKNOWN_SECTION: "Tramo que no está en el equipo",
  ORIENTATION_NOT_ALLOWED: "Giro no permitido",
  DIMENSIONS_MISMATCH: "Medidas distintas a las capturadas",
  OUT_OF_BOUNDS: "Pieza fuera del equipo",
  OVERHANG_NOT_ALLOWED: "Pieza que rebasa el equipo sin deber",
  WRONG_OUT_OF_GAUGE: "Sobredimensión mal marcada",
  DOOR_TOO_SMALL: "No pasa por la puerta",
  OVERLAP: "Piezas encimadas",
  FLOATING: "Pieza en el aire",
  INSUFFICIENT_SUPPORT: "Pieza con poco apoyo",
  ON_NON_STACKABLE: "Carga sobre una pieza no apilable",
  TOP_LOAD_EXCEEDED: "Demasiado peso encima",
  BLOCKS_DELIVERY: "Entrega sin salida",
  OVERWEIGHT: "Sobrepeso",
  AXLE_OVERLOADED: "Sobrepeso en los ejes",
  INSTANCE_OUT_OF_RANGE: "Más piezas que las capturadas",
  DUPLICATE_UNIT: "Pieza colocada dos veces",
  QUANTITY_MISMATCH: "Las cantidades no cuadran",
  DUPLICATE_UNPLACED: "Pieza sin colocar repetida",
  WRONG_UNPLACED_REASON: "Motivo equivocado",
  WRONG_METRIC: "Resumen equivocado",
};

type Metric = keyof LoadPlan["metrics"];

/** El nombre de cada cifra del resumen: el validador dice «dice 1 y debería ser 28000», sin decir cuál es. */
const METRICS: Readonly<Record<Metric, string>> = {
  placedCount: "piezas colocadas",
  unplacedCount: "piezas sin colocar",
  outOfGaugeCount: "piezas sobredimensionadas",
  loadedWeightKg: "peso cargado (kg)",
  loadedVolumeMm3: "volumen cargado (mm³)",
  volumeUtilization: "volumen ocupado",
  weightUtilization: "peso ocupado",
  axleLoads: "carga por eje (kg)",
};

/** Los códigos cuyo mensaje ya nombra a la pieza. */
const NAMES_PIECE: ReadonlySet<IssueCode> = new Set([
  "UNKNOWN_ITEM",
  "ORIENTATION_NOT_ALLOWED",
  "OVERLAP",
  "ON_NON_STACKABLE",
  "TOP_LOAD_EXCEEDED",
  "BLOCKS_DELIVERY",
  "INSTANCE_OUT_OF_RANGE",
  "DUPLICATE_UNIT",
  "DUPLICATE_UNPLACED",
]);

/** Los códigos cuyo mensaje es para quien programa: trae nombres del contrato, en inglés. Va completo en el reporte. */
const TECHNICAL: ReadonlySet<IssueCode> = new Set(["SCHEMA_VIOLATION", "WRONG_UNPLACED_REASON"]);

/**
 * De qué habla un problema, cuando su mensaje no lo dice: «flota a 300 mm del piso» no dice qué pieza. La unidad se cuenta
 * desde 1, como en la etiqueta del dibujo.
 */
function subjectOf({ code, path }: Issue, plan: LoadPlan): string | undefined {
  // «/metrics/axleLoads/0/loadKg» también habla de axleLoads.
  const [, name] = /^\/metrics\/([^/]+)/.exec(path) ?? [];
  const metric = METRICS[name as Metric];
  if (metric !== undefined) return metric;
  const [, list, index] = /^\/(placements|unplaced)\/(\d+)/.exec(path) ?? [];
  if (list === undefined || NAMES_PIECE.has(code)) return undefined;
  const piece = plan[list as "placements" | "unplaced"][Number(index)];
  if (piece === undefined) return undefined;
  return "instance" in piece ? `${piece.itemId} (unidad ${piece.instance + 1})` : piece.itemId;
}

/**
 * Los problemas en frases: «Piezas encimadas: caja (unidad 1) se encima con caja (unidad 2)».
 *
 * No repite: de dos piezas encimadas, el validador da un problema por cada una, y dos datos incompletos se leen igual.
 */
export function describeIssues({ issues, drawable }: PlanCheck, plan: LoadPlan): string[] {
  const seen = new Set<string>();
  const sentences = issues.flatMap((issue) => {
    if (issue.code === "OVERLAP") {
      if (seen.has(`${issue.relatedPath} ${issue.path}`)) return [];
      seen.add(`${issue.path} ${issue.relatedPath}`);
    }
    // Un plan mal formado no se lee: puede no tener piezas.
    const subject = drawable ? subjectOf(issue, plan) : undefined;
    const details = [subject, TECHNICAL.has(issue.code) ? undefined : issue.message].filter((text) => text !== undefined);
    return [details.length === 0 ? TITLES[issue.code] : `${TITLES[issue.code]}: ${details.join(", ")}`];
  });
  return [...new Set(sentences)];
}

/**
 * El reporte de un plan con problemas, para repetir la falla: lleva la entrada completa y el plan tal como llegó.
 *
 * @param engineVersion La versión del motor, o `null` si no se conoce.
 */
export function buildReport(
  input: EngineInput,
  plan: unknown,
  issues: readonly Issue[],
  engineVersion: string | null,
  createdAt: Date,
): { name: string; content: string } {
  const timestamp = createdAt.toISOString();
  return {
    // Windows no acepta «:» en el nombre de un archivo.
    name: `voxa-reporte-${timestamp.slice(0, 19).replaceAll(":", "-")}.json`,
    content: JSON.stringify({ createdAt: timestamp, engineVersion, issues, input, plan }, null, 2),
  };
}
