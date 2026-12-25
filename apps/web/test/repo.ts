import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "../../..");

/** Lee un archivo del repo por su ruta desde la raíz. */
export const readText = (path: string): string => readFileSync(join(root, path), "utf8");

/** Lee un JSON del repo. `T` es lo que se espera: aquí no se comprueba, los contratos tienen sus propias pruebas. */
export const readJson = <T>(path: string): T => JSON.parse(readText(path)) as T;

/** Lo que hay en una carpeta del repo, en orden. */
export const list = (path: string): string[] => readdirSync(join(root, path)).sort();
