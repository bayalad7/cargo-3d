import type { EngineInput, LoadPlan } from "@cargo-3d/types";
import { Validator, type Schema } from "@cfworker/json-schema";
import contract from "../../../contracts/engine.schema.json" with { type: "json" };
import type { Issue } from "./issue.ts";

/** Los dos documentos del contrato y su tipo. */
interface Documents {
  EngineInput: EngineInput;
  LoadPlan: LoadPlan;
}

/**
 * Resultado de leer un documento: o trae el valor ya comprobado, o los problemas y el documento sin tipo.
 * Es una unión discriminada: al revisar `ok`, el compilador sabe cuál de los dos campos existe.
 */
export type ParseResult<T> = { ok: true; value: T } | { ok: false; issues: Issue[]; document: unknown };

// El false pide todos los errores, no solo el primero.
const validatorFor = (name: keyof Documents): Validator =>
  new Validator({ ...contract, $ref: `#/$defs/${name}` } as Schema, "2020-12", false);

// Se preparan una sola vez, al cargar el módulo.
const validators = { EngineInput: validatorFor("EngineInput"), LoadPlan: validatorFor("LoadPlan") };

/** Reglas que solo envuelven a otra: el error de verdad viene en una entrada aparte. */
const wrapperKeywords = new Set(["$ref", "properties", "items", "additionalProperties"]);

/**
 * Comprueba un documento contra el contrato completo.
 *
 * **Cómo funciona:** primero convierte el valor a JSON y de regreso, y valida esa copia. Así se revisa lo que
 * de verdad viajaría: un campo en `undefined` desaparece, y `NaN` e `Infinity` se vuelven `null` y se rechazan.
 */
export function parseDocument<Name extends keyof Documents>(name: Name, value: unknown): ParseResult<Documents[Name]> {
  const source = name === "EngineInput" ? "input" : "plan";
  let document: unknown;
  try {
    // JSON.stringify(undefined) regresa undefined; se trata como null, que el esquema rechaza.
    document = JSON.parse(JSON.stringify(value) ?? "null");
  } catch {
    // Un BigInt o un objeto que se contiene a sí mismo no se pueden escribir en JSON.
    const message = "no se puede convertir a JSON";
    return { ok: false, issues: [{ code: "SCHEMA_VIOLATION", source, path: "", message }], document: undefined };
  }

  const { valid, errors } = validators[name].validate(document);
  // El esquema ya comprobó la forma: aquí, y solo aquí, se le puede poner el tipo.
  if (valid) return { ok: true, value: document as Documents[Name] };

  const issues = errors
    .filter(({ keyword }) => !wrapperKeywords.has(keyword))
    .map(({ keyword, keywordLocation, instanceLocation }): Issue => ({
      code: "SCHEMA_VIOLATION",
      source,
      path: instanceLocation.slice(1), // "#/items/0" → "/items/0"
      message:
        keyword === "required"
          ? describeMissing(ruleAt(name, keywordLocation), valueAt(document, instanceLocation))
          : describe(keyword, ruleAt(name, keywordLocation)),
    }));
  return { ok: false, issues: withoutRepeated(issues), document };
}

/** Quita los problemas idénticos: la librería avisa una vez por cada campo que falta en el mismo objeto. */
function withoutRepeated(issues: Issue[]): Issue[] {
  const unique = new Map(issues.map((issue) => [`${issue.path} ${issue.message}`, issue]));
  return [...unique.values()];
}

/** Valor del documento en una ruta de la librería, por ejemplo `#/items/0`. */
function valueAt(document: unknown, location: string): unknown {
  return location
    .split("/")
    .slice(1)
    .reduce((node, key) => (node as Record<string, unknown> | undefined)?.[key], document);
}

/** Nombra los campos obligatorios que no vinieron. */
function describeMissing(required: unknown, object: unknown): string {
  const missing = (required as string[]).filter((field) => !Object.hasOwn(object as object, field));
  return `falta: ${missing.join(", ")}`;
}

/** Valor de la regla que falló, por ejemplo el número de un `minimum`. Sigue los `$ref` del contrato. */
function ruleAt(name: keyof Documents, keywordLocation: string): unknown {
  const definitions: Record<string, unknown> = contract.$defs;
  let node: unknown = { $ref: `#/$defs/${name}` };
  for (const key of keywordLocation.split("/").slice(1)) {
    node = (node as Record<string, unknown> | undefined)?.[key];
    if (key === "$ref") node = definitions[String(node).split("/").at(-1) ?? ""];
  }
  return node;
}

function describe(keyword: string, rule: unknown): string {
  const expected = JSON.stringify(rule);
  switch (keyword) {
    case "type":
      return `el tipo debe ser ${expected}`;
    case "false":
      return "campo desconocido: no existe en el contrato";
    case "minimum":
      return `no puede ser menor que ${expected}`;
    case "maximum":
      return `no puede ser mayor que ${expected}`;
    case "const":
      return `solo puede ser ${expected}`;
    case "enum":
      return `debe ser uno de ${expected}`;
    case "minItems":
      return `la lista necesita al menos ${expected} elemento(s)`;
    case "maxItems":
      return `la lista acepta a lo más ${expected} elemento(s)`;
    case "uniqueItems":
      return "la lista no puede tener elementos repetidos";
    case "maxLength":
      return `el texto acepta a lo más ${expected} caracteres`;
    case "pattern":
      return `el texto no cumple el formato ${expected}`;
    default:
      return `no cumple la regla ${keyword} del contrato`;
  }
}
