import { parseNumber } from "./numbers.ts";
import { EMPTY_PIECE, FIELD_NAMES, TEXT_COLUMNS, type PieceData, type TextField, type Turn } from "./pieces.ts";

/**
 * Lo que salió de pegar: las piezas y lo que hay que avisar, o la razón por la que no se pudo.
 *
 * Una pieza sin nombre llega con `id` vacío: `loadReducer` le pone uno, porque conoce los que ya están en la tabla.
 */
export type PasteResult = { pieces: PieceData[]; notices: string[] } | { error: string };

/** Más renglones que el tope de unidades de la API no se podrían calcular, y la tabla se volvería lenta. */
export const MAX_PASTED_ROWS = 2000;

/**
 * Si ninguna medida pasa de aquí y no se sabe la unidad, lo más probable es que vengan en centímetros: 300 cm es más que el
 * alto de cualquier contenedor, y 300 mm es una caja chica.
 */
const SUSPICIOUS_MM = 300;

/** Qué hay en una columna. `size` es largo × ancho × alto en una sola celda; `flip` y `rotate`, los sí/no de la plantilla. */
type Column = TextField | "size" | "turn" | "stackable" | "flip" | "rotate";

/** Cómo se puede llamar cada columna, ya sin acentos, unidades ni mayúsculas. */
const HEADERS: Readonly<Record<Column, readonly string[]>> = {
  id: ["id", "pieza", "clave", "codigo", "sku", "numero de parte", "no. parte"],
  description: ["descripcion", "producto", "articulo", "mercancia", "nombre"],
  lengthMm: ["largo", "longitud", "l"],
  widthMm: ["ancho", "a", "w"],
  heightMm: ["alto", "altura", "h"],
  size: ["l x a x h", "l x w x h", "largo x ancho x alto", "medidas", "dimensiones"],
  weightKg: ["peso", "peso unitario", "peso por pieza"],
  quantity: ["cantidad", "cant", "cant.", "piezas", "pzas", "pzas.", "unidades"],
  turn: ["giro", "orientaciones", "orientacion"],
  stackable: ["apilable", "se puede apilar", "estibable"],
  flip: ["puede voltearse", "se puede voltear"],
  rotate: ["puede girar", "se puede girar"],
};

/**
 * Columnas que la persona espera que cuenten y que todavía no llegan al plan, con el aviso de cada una. El motor ya usa
 * el peso máximo encima (sesión 2.1.3), pero la tabla no tiene dónde capturarlo; el orden de entrega, ni el motor.
 */
const NOT_YET: ReadonlyArray<{ names: readonly string[]; notice: string }> = [
  {
    names: ["entrega", "orden entrega", "orden de entrega"],
    notice: "El plan todavía no toma en cuenta el orden de entrega: revisa qué queda junto a la puerta.",
  },
  {
    names: ["peso max encima", "peso maximo encima"],
    notice: "El plan todavía no toma en cuenta cuánto peso aguanta cada pieza encima.",
  },
];

/** Sin encabezados se usa el orden de la tabla de la pantalla. */
const DEFAULT_ORDER: readonly Column[] = [...TEXT_COLUMNS.map(({ field }) => field), "turn", "stackable"];

const MILLIMETERS = ["mm", "milimetros"];
const KILOGRAMS = ["kg", "kgs", "kilos", "kilogramos"];
const OTHER_UNITS = ["cm", "centimetros", "m", "mts", "metros", "in", "pulg", "pulgadas", '"', "ft", "pies", "lb", "lbs", "libras", "g", "gr", "gramos", "t", "ton", "toneladas"];

/** Las columnas que llevan milímetros. */
const SIZE_COLUMNS: readonly Column[] = ["lengthMm", "widthMm", "heightMm", "size"];

/** Minúsculas, sin acentos y con un solo espacio entre palabras. */
function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[\s_]+/g, " ")
    .trim();
}

/** Un guion en una celda quiere decir «no aplica», como en las tablas de los casos simulados. */
const cellText = (cell: string | undefined) => (/^\s*[—–-]?\s*$/.test(cell ?? "") ? "" : (cell ?? "").trim());

/**
 * Separa el texto que copia Excel: tabuladores entre celdas y un salto entre renglones.
 *
 * Una celda con un salto o un tabulador adentro llega entre comillas, y sus comillas, dobles (`""`).
 */
export function splitCells(text: string): string[][] {
  const rows: string[][] = [[]];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!;
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[i + 1] === '"') cell += text[++i]!;
      else quoted = false;
    } else if (char === '"' && cell === "" && isQuotedCell(text, i)) {
      quoted = true;
    } else if (char === "\t" || char === "\n") {
      rows.at(-1)!.push(cell);
      cell = "";
      if (char === "\n") rows.push([]);
    } else if (char !== "\r") {
      cell += char;
    }
  }
  rows.at(-1)!.push(cell);
  return rows.filter((row) => row.some((value) => cellText(value) !== ""));
}

/** ¿La comilla abre una celda? Si no cierra justo al final de la celda, es parte del texto: `"este lado arriba" (LWH)`. */
function isQuotedCell(text: string, start: number): boolean {
  for (let i = start + 1; i < text.length; i++) {
    if (text[i] !== '"') continue;
    if (text[i + 1] === '"') i++;
    else return i + 1 === text.length || "\t\r\n".includes(text[i + 1]!);
  }
  return false;
}

/** Un encabezado: qué columna es y en qué unidad dice venir. */
function readHeader(cell: string): { column: Column | undefined; unit: string | undefined; name: string } {
  const words = normalize(cell).replace(/[()[\]]/g, " ").replace(/[×*]/g, "x").trim().split(/\s+/);
  const last = words.at(-1)!;
  const isUnit = words.length > 1 && [...MILLIMETERS, ...KILOGRAMS, ...OTHER_UNITS].includes(last);
  const name = (isUnit ? words.slice(0, -1) : words).join(" ");
  const found = Object.entries(HEADERS).find(([, names]) => names.includes(name));
  return { column: found?.[0] as Column | undefined, unit: isUnit ? last : undefined, name };
}

/** ¿El encabezado promete una unidad distinta de la que usa la tabla? */
function hasWrongUnit(column: Column, unit: string | undefined): boolean {
  if (unit === undefined) return false;
  if (SIZE_COLUMNS.includes(column)) return !MILLIMETERS.includes(unit);
  return column === "weightKg" && !KILOGRAMS.includes(unit);
}

/** El nombre de una columna como se ve en la tabla, con su unidad. */
const columnLabel = (column: Column) =>
  column === "size" ? "Medidas (mm)" : (TEXT_COLUMNS.find(({ field }) => field === column)?.label ?? (column === "turn" ? "Giro" : "Apilable"));

/** El aviso de que las medidas se tomaron en milímetros sin que lo dijeran. Si son muy chicas, dice por qué hay que dudar. */
function assumedMillimeters(pieces: readonly PieceData[]): string {
  const sizes = pieces
    .flatMap(({ lengthMm, widthMm, heightMm }) => [lengthMm, widthMm, heightMm])
    .flatMap((text) => {
      const parsed = parseNumber(text, "mm");
      return "value" in parsed ? [parsed.value] : [];
    });
  const largest = Math.max(0, ...sizes);
  if (largest === 0 || largest > SUSPICIOUS_MM) return "Las medidas no traen unidad: se tomaron en milímetros.";
  return `¿Tus medidas están en centímetros? No traen unidad y se tomaron en milímetros: la más grande es de ${largest} mm. Si no son milímetros, conviértelas en Excel y vuelve a pegar.`;
}

/** `1 200 × 1 000 × 1 300` en sus tres medidas, o `null` si no son tres. */
function splitSize(cell: string): [string, string, string] | null {
  const parts = cell.replace(/mm\s*$/i, "").split(/[×xX*]/).map((part) => part.trim());
  return parts.length === 3 && parts.every((part) => "value" in parseNumber(part, "mm"))
    ? (parts as [string, string, string])
    : null;
}

/** Sí o no. Vacío: `undefined`. Si no se entiende: `null`. */
function readYesNo(cell: string): boolean | null | undefined {
  const word = normalize(cell).split(/[^a-z0-9]/)[0];
  if (word === "") return undefined;
  if (["si", "s", "x", "1", "yes", "verdadero", "true"].includes(word!)) return true;
  if (["no", "n", "0", "falso", "false"].includes(word!)) return false;
  return null;
}

/** El giro escrito con palabras o con las orientaciones del contrato. Si no se entiende: `null`. */
function readTurn(cell: string): Turn | null {
  const text = normalize(cell);
  if (text === "" || /^((las|los) )?(6|todas|cualquiera?( lado)?)$/.test(text)) return "any";
  const codes = [...new Set(text.match(/\b(lwh|wlh|lhw|hlw|whl|hwl)\b/g))].sort().join();
  if (codes === "") {
    if (text.includes("lado arriba")) return "upright";
    return text === "sin girar" || text === "como viene" ? "fixed" : null;
  }
  if (codes === "lwh,wlh") return "upright";
  if (codes === "lwh") return "fixed";
  return codes.split(",").length === 6 ? "any" : null;
}

/** Un id que acepta el contrato: `Cajón 1` → `Cajon-1`. */
function toId(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

/** `1 fila` o `3 filas`. */
const countRows = (count: number) => `${count} ${count === 1 ? "fila" : "filas"}`;

/**
 * Convierte filas copiadas de Excel en piezas.
 *
 * **Cómo funciona:** si la primera fila tiene al menos dos encabezados conocidos, cada columna se busca por su nombre, en
 * cualquier orden. Si no, se usa el orden de la tabla. Los números se quedan como texto: si uno no se entiende, la tabla
 * lo muestra en su celda para corregirlo.
 *
 * **Por qué así:** todo lo que se ignora o se cambia sale en `notices`. Un dato que se pierde en silencio da un plan que
 * no corresponde a la carga.
 */
export function parsePaste(text: string): PasteResult {
  const rows = splitCells(text);
  const first = rows[0];
  if (first === undefined) return { error: "No hay nada que pegar." };

  const headers = first.map(readHeader);
  const hasHeaders = headers.filter(({ column }) => column !== undefined).length >= 2;
  const body = hasHeaders ? rows.slice(1) : rows;
  if (body.length === 0) return { error: "Solo se pegaron los encabezados. Copia también las filas de las piezas." };
  if (body.length > MAX_PASTED_ROWS) {
    return { error: `Son ${body.length} filas y el máximo es ${MAX_PASTED_ROWS}. Junta las piezas iguales en una sola fila.` };
  }

  const notices: string[] = [];
  let columns: Array<Column | undefined>;
  let sizeUnitMissing = true;
  if (hasHeaders) {
    const wrong = headers.findIndex(({ column, unit }) => column !== undefined && hasWrongUnit(column, unit));
    if (wrong !== -1) {
      return { error: `La columna «${first[wrong]!.trim()}» no está en mm o kg. Conviértela en Excel y vuelve a copiar.` };
    }
    // Si un nombre se repite, vale la primera columna.
    columns = headers.map(({ column }, index) =>
      headers.findIndex((other) => other.column === column) === index ? column : undefined,
    );
    const hasData = (index: number) => body.some((row) => cellText(row[index]) !== "");
    const notYet = NOT_YET.filter(({ names }) => headers.some(({ name }, index) => names.includes(name) && hasData(index)));
    notices.push(...notYet.map(({ notice }) => notice));
    const ignored = first.filter(
      (text, index) =>
        columns[index] === undefined && hasData(index) && !NOT_YET.some(({ names }) => names.includes(headers[index]!.name)),
    );
    if (ignored.length > 0) notices.push(`Columnas que no se usan: ${ignored.map((name) => name.trim()).join(", ")}.`);
    const missing = (["lengthMm", "widthMm", "heightMm", "weightKg", "quantity"] as const).filter(
      (field) => !columns.includes(field) && !(field.endsWith("Mm") && columns.includes("size")),
    );
    if (missing.length > 0) {
      notices.push(`No se encontraron estas columnas: ${missing.map((field) => FIELD_NAMES[field]).join(", ")}.`);
    }
    // La unidad puede venir en el encabezado o en cada celda: `1 180 mm`.
    const lacksUnit = (fields: readonly Column[], unit: string) =>
      columns.some(
        (column, index) =>
          column !== undefined &&
          fields.includes(column) &&
          headers[index]!.unit === undefined &&
          body.some((row) => cellText(row[index]) !== "" && !normalize(row[index]!).endsWith(unit)),
      );
    sizeUnitMissing = lacksUnit(SIZE_COLUMNS, "mm");
    if (lacksUnit(["weightKg"], "kg")) notices.push("El peso no trae unidad: se tomó en kilogramos.");
  } else {
    const hasSize = body.every((row) => splitSize(row[2] ?? "") !== null);
    columns = hasSize ? ["id", "description", "size", ...DEFAULT_ORDER.slice(5)] : [...DEFAULT_ORDER];
    // Un número donde va la descripción: falta esa columna y todas las medidas quedarían corridas.
    if (first.length < 3 || body.every((row) => "value" in parseNumber(row[1] ?? ""))) {
      return { error: "No se reconocieron las columnas. Copia también la fila de encabezados: Pieza, Largo, Ancho, Alto, Peso y Cantidad." };
    }
    const pasted = columns.slice(0, Math.max(...body.map((row) => row.length)));
    notices.push(`No se encontraron encabezados. Las columnas se leyeron en este orden: ${pasted.map((column) => columnLabel(column!)).join(", ")}. Revisa que coincida.`);
    if (body.some((row) => row.slice(columns.length).some((cell) => cellText(cell) !== ""))) {
      notices.push("Había más columnas que las de la tabla y no se usaron. Para incluirlas, copia también los encabezados.");
    }
  }

  let renamed = 0;
  let unnamed = 0;
  const unclear: number[] = [];
  const pieces = body.map((row, index): PieceData => {
    const cell = (column: Column) => {
      const position = columns.indexOf(column);
      return position === -1 ? "" : cellText(row[position]);
    };
    const [length, width, height] = splitSize(cell("size")) ?? [cell("size"), "", ""];

    const original = cell("id");
    const id = toId(original);
    if (original === "") unnamed++;
    else if (id !== original) renamed++;

    let turn = readTurn(cell("turn"));
    const flip = readYesNo(cell("flip"));
    const rotate = readYesNo(cell("rotate"));
    const stackable = readYesNo(cell("stackable"));
    if (turn === null || flip === null || rotate === null || stackable === null) unclear.push(index + 1);
    // Lo que no se entendió queda en lo más seguro: no voltear y no apilar.
    if (turn === null || flip === null || flip === false) turn = turn === "fixed" ? "fixed" : "upright";
    if (rotate === null || rotate === false) turn = "fixed";

    return {
      ...EMPTY_PIECE,
      id,
      description: cell("description") || (id === original ? "" : original),
      lengthMm: cell("lengthMm") || length,
      widthMm: cell("widthMm") || width,
      heightMm: cell("heightMm") || height,
      weightKg: cell("weightKg"),
      quantity: cell("quantity"),
      turn,
      stackable: stackable ?? stackable === undefined,
    };
  });

  // Va primero: si la unidad está mal, todo el plan lo está.
  if (sizeUnitMissing) notices.unshift(assumedMillimeters(pieces));
  if (unnamed > 0) notices.push(`Filas a las que se les puso nombre porque no lo tenían: ${unnamed}.`);
  if (renamed > 0) {
    notices.push(`Se ajustó el nombre de ${countRows(renamed)}: solo puede llevar letras sin acento, números, punto y guiones.`);
  }
  if (unclear.length > 0) {
    notices.push(`No se entendió el giro o si se puede apilar en ${countRows(unclear.length)} (${unclear.slice(0, 5).join(", ")}${unclear.length > 5 ? "…" : ""}): quedó la opción más segura. Revísalas.`);
  }
  return { pieces, notices };
}
