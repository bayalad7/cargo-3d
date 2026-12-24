/**
 * Validador independiente de planes de carga.
 *
 * Revisa lo que devuelve el motor **sin reutilizar su código**: si los dos compartieran una función con un
 * error, el error pasaría inadvertido. Reglas y límites: docs/src/conceptos/validador.md.
 */
import type { LoadPlan } from "@cargo-3d/types";

export type { Issue, IssueCode } from "./issue.ts";
export { validatePlan } from "./validate-plan.ts";

/**
 * Versión del contrato que entiende este validador.
 *
 * **Por qué así:** su tipo sale del contrato. Si `schemaVersion` cambia ahí, esta línea deja de compilar y
 * avisa que hay que revisar el validador.
 */
export const SUPPORTED_SCHEMA_VERSION: LoadPlan["schemaVersion"] = "0.2.0";
