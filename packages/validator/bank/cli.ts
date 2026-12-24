/**
 * Revisa los planes que generó `go run ./backend/cmd/plans`. Se usa con `pnpm bank`, que corre los dos pasos.
 * Termina con código 1 si hay algún problema: así la terminal y la CI saben que el banco falló.
 */
import { join } from "node:path";
import { checkBank } from "./bank.ts";

/** Con un error grave habría miles de renglones; los primeros bastan para saber qué pasa. */
const maxShown = 20;

const { checked, problems } = checkBank(join(import.meta.dirname, "..", "..", ".."));

for (const { name, count } of checked) console.log(`Validador: ${count} entradas · ${name}`);

if (problems.length > 0) {
  for (const problem of problems.slice(0, maxShown)) console.error(`  ${problem}`);
  if (problems.length > maxShown) console.error(`  … y ${problems.length - maxShown} más`);
  console.error(`El banco falló: ${problems.length} problemas`);
  // exitCode, y no exit(): deja que termine de escribirse lo anterior.
  process.exitCode = 1;
} else {
  console.log("Todos los planes del banco pasan el validador");
}
