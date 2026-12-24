#!/usr/bin/env node
/**
 * Convierte las instancias BR1 a BR15 (Bischoff y Ratcliff) de `docs/datos/br/` en entradas del motor y las guarda en
 * `engine/fixtures/br/`: un archivo `.jsonl` por conjunto, con una entrada completa por línea.
 *
 * Cómo funciona: lee los números de cada archivo original en orden, revisa que tengan sentido y arma un `EngineInput`
 * por problema. El formato original y las reglas de la conversión están en `engine/fixtures/README.md`.
 *
 * Por qué así: los archivos originales no se suben a git, así que esta conversión se corre a mano, no en cada prueba.
 * Se detiene al primer dato raro: un fixture mal convertido daría por bueno algo que no se probó.
 *
 * Uso: `node scripts/banco/convert-br.mjs`. Vuelve a correrlo cuando cambie `schemaVersion` en el contrato.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..", "..");
const SOURCE = join(ROOT, "docs", "datos", "br");
const TARGET = join(ROOT, "engine", "fixtures", "br");

const CONTRACT = JSON.parse(readFileSync(join(ROOT, "contracts", "engine.schema.json"), "utf8"));
const SCHEMA_VERSION = CONTRACT.$defs.EngineInput.properties.schemaVersion.const;
/** El máximo del contrato: con 1 kg por pieza nunca se alcanza, así que solo limita el espacio. */
const MAX_PAYLOAD_KG = CONTRACT.$defs.Container.properties.maxPayloadKg.maximum;

const PROBLEMS_PER_SET = 100;
/** Cuántos tipos de caja tiene cada problema, de BR1 a BR15. */
const BOX_TYPES = [3, 5, 8, 10, 12, 15, 20, 30, 40, 50, 60, 70, 80, 90, 100];
const CONTAINER_CM = [587, 233, 220];

/** Orientaciones en el orden del contrato. La tercera letra es la medida que queda en vertical. */
const ORIENTATIONS = ["LWH", "WLH", "LHW", "HLW", "WHL", "HWL"];

/** Detiene la conversión si el archivo original no dice lo que se espera. */
function check(condition, message) {
  if (!condition) throw new Error(message);
}

/** Arma la pieza de una línea original: tipo, largo, 0/1, ancho, 0/1, alto, 0/1, cantidad. */
function toItem([type, length, lengthUp, width, widthUp, height, heightUp, quantity], where) {
  const flags = { L: lengthUp, W: widthUp, H: heightUp };
  check(Object.values(flags).every((flag) => flag === 0 || flag === 1), `${where}: un indicador no es 0 ni 1`);
  check(Math.min(length, width, height, quantity) >= 1, `${where}: una medida o la cantidad es menor que 1`);

  const allowed = ORIENTATIONS.filter((orientation) => flags[orientation[2]] === 1);
  check(allowed.length > 0, `${where}: ninguna medida puede quedar en vertical`);

  return {
    id: `box-${type}`,
    lengthMm: length * 10,
    widthMm: width * 10,
    heightMm: height * 10,
    weightKg: 1,
    quantity,
    // Las seis son el valor por omisión del contrato: no se escriben.
    ...(allowed.length < ORIENTATIONS.length && { allowedOrientations: allowed }),
  };
}

/** Convierte un archivo completo en una lista de entradas. */
function convertSet(set, text) {
  const numbers = text.trim().split(/\s+/).map(Number);
  check(numbers.every(Number.isInteger), `BR${set}: hay algo que no es un entero`);

  let position = 0;
  const take = (count) => numbers.slice(position, (position += count));

  const [problems] = take(1);
  check(problems === PROBLEMS_PER_SET, `BR${set}: dice tener ${problems} problemas`);

  const inputs = [];
  for (let problem = 1; problem <= problems; problem++) {
    const where = `BR${set}, problema ${problem}`;
    // El segundo número es la semilla con que se generó el problema: no cabe en el contrato y no se conserva.
    const [number, , length, width, height, types] = take(6);
    check(number === problem, `${where}: viene con el número ${number}`);
    check([length, width, height].join() === CONTAINER_CM.join(), `${where}: el contenedor no es ${CONTAINER_CM}`);
    check(types === BOX_TYPES[set - 1], `${where}: tiene ${types} tipos de caja`);

    const items = [];
    for (let type = 1; type <= types; type++) {
      const row = take(8);
      check(row.length === 8 && row[0] === type, `${where}: la línea del tipo ${type} no está completa o en orden`);
      items.push(toItem(row, `${where}, tipo ${type}`));
    }

    inputs.push({
      schemaVersion: SCHEMA_VERSION,
      container: {
        id: `br${set}-${String(problem).padStart(3, "0")}`,
        description: `BR${set}, problema ${problem}`,
        sections: [
          { id: "main", xMm: 0, yMm: 0, zMm: 0, lengthMm: length * 10, widthMm: width * 10, heightMm: height * 10 },
        ],
        maxPayloadKg: MAX_PAYLOAD_KG,
      },
      items,
    });
  }
  check(position === numbers.length, `BR${set}: sobran números al final`);
  return inputs;
}

mkdirSync(TARGET, { recursive: true });
// Primero se convierte todo y al final se escribe: un error no deja la carpeta a medias.
const sets = BOX_TYPES.map((_, index) => convertSet(index + 1, readFileSync(join(SOURCE, `br${index + 1}.txt`), "utf8")));
for (const [index, inputs] of sets.entries()) {
  writeFileSync(join(TARGET, `br${index + 1}.jsonl`), inputs.map((input) => `${JSON.stringify(input)}\n`).join(""));
}
console.log(`${sets.flat().length} entradas en ${sets.length} archivos de engine/fixtures/br/`);
