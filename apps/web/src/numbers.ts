/** Un texto convertido a número, o la razón por la que no se pudo. */
export type ParsedNumber = { value: number } | { error: string };

/**
 * Convierte lo que se escribe o se pega en una celda a un número: `1180`, `1 180`, `1,180`, `1180.5` o `1 180 mm`.
 *
 * **Por qué así:** en México la coma separa miles y el punto, decimales. `1.180` podría ser 1 180 o 1.18, y `1180,5` no
 * se escribe así: ante la duda se pide corregirlo, porque una medida mal leída da un plan que no cabe.
 *
 * @param unit La unidad que se acepta después del número. Cualquier otra es un error: `120 cm` no son 120 mm.
 */
export function parseNumber(text: string, unit?: "mm" | "kg"): ParsedNumber {
  // \s también cubre el espacio que no se parte, que es el que copian Excel y la documentación.
  let digits = text.toLowerCase().replace(/\s/g, "");
  if (digits === "") return { error: "falta el dato" };
  if (unit !== undefined && digits.endsWith(unit)) digits = digits.slice(0, -unit.length);

  if (/^-?[1-9]\d{0,2}\.\d{3}$/.test(digits)) {
    return { error: `«${text.trim()}» se puede leer de dos formas: escribe los miles sin punto` };
  }
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(digits)) digits = digits.replaceAll(",", "");
  if (!/^-?\d+(\.\d+)?$/.test(digits)) return { error: `«${text.trim()}» no es un número${unit ? ` en ${unit}` : ""}` };

  const value = Number(digits);
  return Number.isSafeInteger(Math.ceil(value)) ? { value } : { error: "es un número demasiado grande" };
}

/** Una medida o un peso, redondeado hacia arriba como pide el contrato: más vale que sobre lugar a que falte. */
export function parseRoundedUp(text: string, unit: "mm" | "kg"): ParsedNumber {
  const parsed = parseNumber(text, unit);
  return "value" in parsed ? { value: Math.ceil(parsed.value) } : parsed;
}

/** Una cantidad de piezas. No se redondea: 2.5 piezas es un error de captura. */
export function parseCount(text: string): ParsedNumber {
  const parsed = parseNumber(text);
  if ("value" in parsed && !Number.isInteger(parsed.value)) return { error: "debe ser un número entero" };
  return parsed;
}

/** Una fracción como porcentaje: `0.9996` → `99,96 %`. */
export function formatPercent(fraction: number): string {
  return `${(fraction * 100).toFixed(2).replace(".", ",")}\u00a0%`;
}
