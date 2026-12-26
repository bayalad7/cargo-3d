/**
 * Qué regla se rompió. Es una unión de textos: el compilador solo acepta los de esta lista y avisa si un
 * `switch` olvida alguno. Cada código se explica en docs/src/conceptos/validador.md.
 */
export type IssueCode =
  // La entrada o el plan no cumplen contracts/engine.schema.json.
  | "SCHEMA_VIOLATION"
  // Entrada: lo que el esquema no puede expresar.
  | "DUPLICATE_ITEM_ID"
  | "DUPLICATE_SECTION_ID"
  | "SECTIONS_OVERLAP"
  | "SECTIONS_WITH_DOOR"
  | "OVERHANG_WITH_DOOR"
  | "INVALID_AXLE_SUPPORTS"
  // Plan: a qué se refiere cada colocación.
  | "CONTAINER_MISMATCH"
  | "UNKNOWN_ITEM"
  | "UNKNOWN_SECTION"
  // Plan: geometría.
  | "ORIENTATION_NOT_ALLOWED"
  | "DIMENSIONS_MISMATCH"
  | "OUT_OF_BOUNDS"
  | "OVERHANG_NOT_ALLOWED"
  | "WRONG_OUT_OF_GAUGE"
  | "DOOR_TOO_SMALL"
  | "OVERLAP"
  | "FLOATING"
  | "INSUFFICIENT_SUPPORT"
  | "ON_NON_STACKABLE"
  | "TOP_LOAD_EXCEEDED"
  | "BLOCKS_DELIVERY"
  // Plan: peso y cuentas.
  | "OVERWEIGHT"
  | "AXLE_OVERLOADED"
  | "INSTANCE_OUT_OF_RANGE"
  | "DUPLICATE_UNIT"
  | "QUANTITY_MISMATCH"
  | "DUPLICATE_UNPLACED"
  | "WRONG_UNPLACED_REASON"
  | "WRONG_METRIC";

/** Un problema encontrado. */
export interface Issue {
  code: IssueCode;
  /** Dónde está el problema: en la entrada del motor o en su plan. */
  source: "input" | "plan";
  /** Campo exacto, como JSON Pointer: `/placements/3/zMm`. Texto vacío = el documento completo. */
  path: string;
  /** La otra parte del problema, si la hay: con qué pieza se encima o sobre cuál se apoya. */
  relatedPath?: string;
  /** Explicación en español. */
  message: string;
}
