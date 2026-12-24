import { existsSync, globSync, readFileSync } from "node:fs";
import { join, sep } from "node:path";
import { validatePlan } from "../src/index.ts";

/** Un grupo de entradas del banco. */
interface Source {
  name: string;
  /** Patrón de archivos, desde la raíz del repo. */
  pattern: string;
  /** Una entrada por línea (`.jsonl`) o el archivo completo es una entrada. */
  perLine: boolean;
}

/**
 * Los grupos del banco. `backend/cmd/plans/bank.go` tiene su propia lista **a propósito**: si allá se olvidara un
 * grupo, aquí aparecerían entradas sin plan.
 */
const sources: Source[] = [
  { name: "casos simulados", pattern: "engine/fixtures/casos/cs-*/input*.json", perLine: false },
  { name: "BR1 a BR15", pattern: "engine/fixtures/br/br*.jsonl", perLine: true },
  { name: "al azar", pattern: "build/bank/random.jsonl", perLine: true },
];

/** Dónde deja los planes el programa en Go. */
const plansFile = "build/bank/plans.jsonl";

/** Una línea de `plans.jsonl`: el plan y de qué entrada salió. */
interface PlanRecord {
  file: string;
  line: number;
  plan: unknown;
}

/** Lo que encontró la revisión. */
export interface BankReport {
  /** Cuántos planes se revisaron por grupo. */
  checked: { name: string; count: number }[];
  /** Un texto por problema, con el archivo y la línea de la entrada. Vacía = todo el banco pasa. */
  problems: string[];
}

/**
 * Revisa todos los planes del banco contra su entrada original.
 *
 * **Cómo funciona:** arma la lista de entradas leyendo los fixtures por su cuenta, busca el plan de cada una y le
 * aplica `validatePlan`. También es un problema que falte un plan, que sobre, que venga dos veces o que un grupo
 * esté vacío.
 *
 * **Por qué así:** el motor solo dice de qué archivo y línea salió cada plan. Si la entrada viniera de él, un campo
 * mal leído pasaría inadvertido.
 */
export function checkBank(root: string): BankReport {
  if (!existsSync(join(root, plansFile))) {
    return { checked: [], problems: [`no existe ${plansFile}: el motor no ha generado los planes`] };
  }

  const problems: string[] = [];
  const plans = new Map<string, unknown>();
  for (const line of readLines(join(root, plansFile))) {
    const { file, line: number, plan } = JSON.parse(line) as PlanRecord;
    const key = `${file}:${number}`;
    if (plans.has(key)) problems.push(`${key}: tiene dos planes`);
    plans.set(key, plan);
  }

  const checked = sources.map(({ name, pattern, perLine }) => {
    let count = 0;
    for (const [key, text] of readInputs(root, pattern, perLine)) {
      count++;
      if (!plans.has(key)) {
        problems.push(`${key}: no tiene plan`);
        continue;
      }
      for (const { code, source, path, message } of validatePlan(JSON.parse(text), plans.get(key))) {
        problems.push(`${key}: ${code} en ${source}${path}: ${message}`);
      }
      plans.delete(key);
    }
    if (count === 0) problems.push(`${name}: no hay entradas en ${pattern}`);
    return { name, count };
  });

  // Los que quedan no corresponden a ninguna entrada.
  for (const key of plans.keys()) problems.push(`${key}: hay un plan, pero no la entrada`);
  return { checked, problems };
}

/** Las entradas de un grupo: su lugar (`archivo:línea`) y su texto. */
function readInputs(root: string, pattern: string, perLine: boolean): [key: string, text: string][] {
  return globSync(pattern, { cwd: root })
    .filter((path) => !path.endsWith(".expect.json"))
    .sort()
    .flatMap((path) => {
      const texts = perLine ? readLines(join(root, path)) : [readFileSync(join(root, path), "utf8")];
      // En Windows las rutas usan "\"; el motor siempre las escribe con "/".
      const file = path.split(sep).join("/");
      return texts.map((text, index): [string, string] => [`${file}:${index + 1}`, text]);
    });
}

/** Las líneas de un archivo. Solo se descarta el texto vacío después del último salto de línea. */
function readLines(path: string): string[] {
  const lines = readFileSync(path, "utf8").split("\n");
  if (lines.at(-1) === "") lines.pop();
  return lines;
}
