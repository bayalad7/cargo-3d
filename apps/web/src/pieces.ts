import type { CargoItem, Orientation } from "@cargo-3d/types";
import { parseCount, parseRoundedUp, type ParsedNumber } from "./numbers.ts";

/** Cómo se puede girar una pieza: hacia cualquier lado, solo sobre el piso o nada. */
export type Turn = "any" | "upright" | "fixed";

/** Las orientaciones del contrato para cada giro. Con `any` no se mandan: sin ese campo, el motor permite las 6. */
export const TURN_ORIENTATIONS: Readonly<Record<Exclude<Turn, "any">, readonly Orientation[]>> = {
  upright: ["LWH", "WLH"],
  fixed: ["LWH"],
};

/** Lo capturado de un tipo de pieza. */
export interface PieceData {
  id: string;
  description: string;
  lengthMm: string;
  widthMm: string;
  heightMm: string;
  weightKg: string;
  quantity: string;
  turn: Turn;
  stackable: boolean;
}

/**
 * Un renglón de la tabla.
 *
 * **Por qué así:** las medidas se guardan como el texto que se escribió y se convierten al calcular. Si se guardaran como
 * número, «1 1» a medio escribir ya sería un error, y lo que no se entiende se perdería sin poder corregirlo.
 */
export interface PieceRow extends PieceData {
  /** Identifica al renglón mientras la pantalla está abierta, aunque cambie de lugar. No es el id de la pieza. */
  key: number;
}

/** Las columnas de texto de la tabla, en orden, con el nombre que ve la persona. */
export const TEXT_COLUMNS = [
  { field: "id", label: "Pieza" },
  { field: "description", label: "Descripción" },
  { field: "lengthMm", label: "Largo (mm)" },
  { field: "widthMm", label: "Ancho (mm)" },
  { field: "heightMm", label: "Alto (mm)" },
  { field: "weightKg", label: "Peso (kg)" },
  { field: "quantity", label: "Cantidad" },
] as const;

/** Un campo de texto del renglón. */
export type TextField = (typeof TEXT_COLUMNS)[number]["field"];

/** El nombre de cada columna sin su unidad, para los mensajes: «Peso». */
export const FIELD_NAMES: Readonly<Record<keyof PieceData, string>> = {
  id: "Pieza",
  description: "Descripción",
  lengthMm: "Largo",
  widthMm: "Ancho",
  heightMm: "Alto",
  weightKg: "Peso",
  quantity: "Cantidad",
  turn: "Giro",
  stackable: "Apilable",
};

/** Un renglón sin capturar. */
export const EMPTY_PIECE: PieceData = {
  id: "",
  description: "",
  lengthMm: "",
  widthMm: "",
  heightMm: "",
  weightKg: "",
  quantity: "",
  turn: "any",
  stackable: true,
};

/** ¿No se ha escrito nada en el renglón? Esos no se mandan ni marcan error. */
export function isBlank(piece: PieceData): boolean {
  return TEXT_COLUMNS.every(({ field }) => piece[field].trim() === "");
}

const PARSERS = {
  lengthMm: (text: string) => parseRoundedUp(text, "mm"),
  widthMm: (text: string) => parseRoundedUp(text, "mm"),
  heightMm: (text: string) => parseRoundedUp(text, "mm"),
  weightKg: (text: string) => parseRoundedUp(text, "kg"),
  quantity: parseCount,
} satisfies Partial<Record<TextField, (text: string) => ParsedNumber>>;

/**
 * El mensaje de un campo, para mostrarlo solo: con mayúscula al inicio. En el resumen va después de «Fila 3, Peso:», en
 * minúscula. Si empieza con un id entre comillas no cambia: en los ids, las mayúsculas importan.
 */
export function asSentence(message: string | undefined): string | undefined {
  return message && message.charAt(0).toUpperCase() + message.slice(1);
}

/** Los campos de un renglón que no se pudieron leer, con la razón de cada uno. */
export type PieceErrors = Partial<Record<keyof PieceData, string>>;

/**
 * Convierte un renglón a la pieza del contrato.
 *
 * Solo revisa que cada dato se pueda leer. Los límites (medida máxima, ids repetidos…) los revisa la API, para no tener
 * las mismas reglas en dos lugares.
 */
export function toCargoItem(piece: PieceData): { item: CargoItem } | { errors: PieceErrors } {
  const errors: PieceErrors = {};
  const read = (field: keyof typeof PARSERS): number => {
    const parsed = PARSERS[field](piece[field]);
    if ("value" in parsed) return parsed.value;
    errors[field] = parsed.error;
    return 0;
  };

  const id = piece.id.trim();
  if (id === "") errors.id = "falta el dato";
  const description = piece.description.trim();
  const item: CargoItem = {
    id,
    ...(description === "" ? {} : { description }),
    lengthMm: read("lengthMm"),
    widthMm: read("widthMm"),
    heightMm: read("heightMm"),
    weightKg: read("weightKg"),
    quantity: read("quantity"),
    ...(piece.turn === "any" ? {} : { allowedOrientations: [...TURN_ORIENTATIONS[piece.turn]] }),
    ...(piece.stackable ? {} : { stackable: false }),
  };
  return Object.keys(errors).length === 0 ? { item } : { errors };
}
