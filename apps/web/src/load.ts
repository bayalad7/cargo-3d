import type { EngineInput, InvalidInputResponse } from "@cargo-3d/types";
import { formatInteger } from "@cargo-3d/viewer-3d/light";
import { findEquipment, toContainer } from "./equipment.ts";
import { parseNumber } from "./numbers.ts";
import { FIELD_NAMES, isBlank, toCargoItem, type PieceData, type PieceErrors, type PieceRow } from "./pieces.ts";

/** Todo lo que la persona capturó. Cada cambio crea un objeto nuevo; así se sabe si el plan en pantalla ya es viejo. */
export interface Load {
  /** Vacío si no se ha elegido. */
  equipmentId: string;
  /** La carga máxima como se escribió. */
  maxPayloadKg: string;
  rows: readonly PieceRow[];
}

/** Los problemas de la captura, cada uno en el lugar donde se corrige. */
export interface LoadErrors {
  equipment?: string;
  maxPayloadKg?: string;
  /** Por `key` de renglón. */
  rows: Readonly<Record<number, PieceErrors>>;
  /** Todos en una frase, para el resumen: «Fila 3, Peso: falta el dato». */
  summary: readonly string[];
}

/** Sin problemas. */
export const NO_ERRORS: LoadErrors = { rows: {}, summary: [] };

/** La entrada del motor y de qué renglón salió cada pieza, para ubicar los problemas que encuentre la API. */
export interface BuiltInput {
  input: EngineInput;
  /** `rowKeys[2]` es el renglón de `items[2]`. Los renglones vacíos no se mandan, así que no es la misma cuenta. */
  rowKeys: readonly number[];
}

const EQUIPMENT_LABEL = "Equipo";
const PAYLOAD_LABEL = "Carga máxima";

/** La frase de un problema en la tabla. `position` empieza en 0. */
const rowSentence = (position: number, field: keyof PieceData | undefined, message: string) =>
  `Fila ${position + 1}${field === undefined ? "" : `, ${FIELD_NAMES[field]}`}: ${message}`;

/**
 * El problema de una carga máxima mayor que la del catálogo, o `undefined` si no la pasa o el catálogo no la tiene.
 *
 * Es el único límite que se revisa aquí y no en la API: la API recibe un equipo cualquiera y no conoce el catálogo.
 */
function overCatalog(payloadKg: number, catalogKg: number | null | undefined): string | undefined {
  if (catalogKg == null || payloadKg <= catalogKg) return undefined;
  return `el máximo de este equipo es ${formatInteger(catalogKg)} kg`;
}

/** Convierte la captura en la entrada del motor, o dice qué falta. */
export function buildInput(load: Load): BuiltInput | { errors: LoadErrors } {
  const errors: { equipment?: string; maxPayloadKg?: string; rows: Record<number, PieceErrors>; summary: string[] } = {
    rows: {},
    summary: [],
  };

  const equipment = findEquipment(load.equipmentId);
  if (equipment === undefined) {
    errors.equipment = "elige un equipo";
    errors.summary.push(`${EQUIPMENT_LABEL}: elige un equipo`);
  }

  // Se redondea hacia abajo, al revés que las piezas: el límite nunca debe quedar más alto que el real.
  const payload = parseNumber(load.maxPayloadKg, "kg");
  const payloadError = "error" in payload ? payload.error : overCatalog(Math.floor(payload.value), equipment?.maxPayloadKg);
  if (payloadError !== undefined && equipment !== undefined) {
    errors.maxPayloadKg = payloadError;
    errors.summary.push(`${PAYLOAD_LABEL}: ${payloadError}`);
  }

  const items: EngineInput["items"] = [];
  const rowKeys: number[] = [];
  load.rows.forEach((row, position) => {
    if (isBlank(row)) return;
    const result = toCargoItem(row);
    if ("item" in result) {
      items.push(result.item);
      rowKeys.push(row.key);
      return;
    }
    errors.rows[row.key] = result.errors;
    for (const [field, message] of Object.entries(result.errors)) {
      errors.summary.push(rowSentence(position, field as keyof PieceData, message));
    }
  });
  if (load.rows.every(isBlank)) errors.summary.push("Piezas: captura o pega al menos una");

  if (errors.summary.length > 0 || equipment === undefined || "error" in payload) return { errors };
  return {
    input: { schemaVersion: "0.2.0", container: toContainer(equipment, Math.floor(payload.value)), items },
    rowKeys,
  };
}

/** Cómo se llama en la tabla cada campo del contrato. Los que faltan aquí se llaman igual. */
const CONTRACT_FIELDS: Readonly<Record<string, keyof PieceData>> = { allowedOrientations: "turn" };

/**
 * Ubica los problemas que encontró la API: `items[2].weightKg` es la celda Peso del renglón que se mandó tercero.
 *
 * @param rows Los renglones que se mandaron, para decir el número de fila que se ve.
 */
export function placeProblems(response: InvalidInputResponse, rowKeys: readonly number[], rows: readonly PieceRow[]): LoadErrors {
  const errors: { equipment?: string; maxPayloadKg?: string; rows: Record<number, PieceErrors>; summary: string[] } = {
    rows: {},
    summary: [],
  };
  for (const { path, message } of response.problems) {
    const [, index, name] = /^items\[(\d+)\](?:\.(\w+))?/.exec(path) ?? [];
    if (index !== undefined) {
      const key = rowKeys[Number(index)];
      const position = rows.findIndex((row) => row.key === key);
      const field = name === undefined ? undefined : (CONTRACT_FIELDS[name] ?? (name in FIELD_NAMES ? (name as keyof PieceData) : undefined));
      // El mensaje de un id repetido nombra al otro con la cuenta del contrato, que empieza en 0.
      const readable = message.replace(/items\[(\d+)\]/g, (_, other: string) => {
        const otherPosition = rows.findIndex((row) => row.key === rowKeys[Number(other)]);
        return `la fila ${otherPosition + 1}`;
      });
      errors.summary.push(rowSentence(position, field, readable));
      if (key !== undefined && field !== undefined) errors.rows[key] = { ...errors.rows[key], [field]: readable };
    } else if (path === "container.maxPayloadKg") {
      errors.maxPayloadKg = message;
      errors.summary.push(`${PAYLOAD_LABEL}: ${message}`);
    } else if (path.startsWith("container")) {
      errors.equipment = message;
      errors.summary.push(`${EQUIPMENT_LABEL}: ${message}`);
    } else {
      errors.summary.push(path === "" ? message : `${path}: ${message}`);
    }
  }
  const hidden = response.problemCount - response.problems.length;
  if (hidden > 0) errors.summary.push(hidden === 1 ? "Y 1 problema más, que aparecerá al corregir estos." : `Y ${hidden} problemas más, que aparecerán al corregir estos.`);
  return errors;
}
