/**
 * Tipos compartidos por todos los paquetes de TypeScript, generados desde `contracts/`:
 *
 * - los del motor (`EngineInput`, `LoadPlan`…), desde `engine.schema.json`;
 * - los de la API (`ErrorResponse`, `paths`…), desde `openapi.yaml`.
 *
 * Son solo tipos: desaparecen al ejecutar, así que no comprueban un JSON que llega de fuera.
 */
export type * from "./generated/engine.ts";
export type * from "./generated/api.ts";
