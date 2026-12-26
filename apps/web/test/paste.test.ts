import type { EngineInput } from "@cargo-3d/types";
import { describe, expect, test } from "vitest";
import { MAX_PASTED_ROWS, parsePaste, splitCells } from "../src/paste.ts";
import { toCargoItem } from "../src/pieces.ts";
import { list, readJson, readText } from "./repo.ts";

/** Pega y exige que se haya podido. */
function paste(text: string) {
  const result = parsePaste(text);
  if ("error" in result) throw new Error(result.error);
  return result;
}
const tsv = (...rows: string[][]) => rows.map((row) => row.join("\t")).join("\r\n") + "\r\n";
const HEADER = ["Pieza", "Largo (mm)", "Ancho (mm)", "Alto (mm)", "Peso (kg)", "Cantidad"];

describe("los casos simulados se pueden pegar", () => {
  const cases = list("engine/fixtures/casos");

  test.each(cases)("la tabla de %s da las mismas piezas que su fixture", (name) => {
    const folder = `engine/fixtures/casos/${name}/`;
    const { doc } = readJson<{ doc: string }>(`${folder}input.expect.json`);
    // En CS-027 el documento trae la tabla de la carga ya medida, que es la otra variante.
    const { items } = readJson<EngineInput>(`${folder}${name === "cs-027" ? "input-medido" : "input"}.json`);
    // La tabla de piezas del documento, como la copia el navegador o Excel: celdas separadas por tabuladores.
    const table = readText(doc)
      .split("\n")
      .filter((line) => line.startsWith("|"));
    const start = table.findIndex((line) => line.startsWith("| Id | Descripción"));
    const rows = [table[start]!];
    for (const line of table.slice(start + 2)) {
      if (!line.startsWith("| `")) break;
      rows.push(line);
    }
    const cells = rows.map((line) => line.replaceAll("`", "").split("|").slice(1, -1).map((cell) => cell.trim()));

    const pasted = paste(tsv(...cells)).pieces.map((piece) => toCargoItem(piece));

    // deliverySequence, maxLoadOnTopKg e indivisible todavía no se capturan, y la descripción es solo para leer. Sin
    // stackable, el contrato supone true.
    type Item = EngineInput["items"][number];
    const relevant = ({ description: _, deliverySequence: __, maxLoadOnTopKg: ___, indivisible: ____, ...item }: Item) => ({
      stackable: true,
      ...item,
    });
    expect(pasted.map((result) => ("item" in result ? relevant(result.item) : result))).toEqual(items.map(relevant));
  });
});

test("las columnas se reconocen por su nombre, en cualquier orden, y avisa cuáles no usa", () => {
  const { pieces, notices } = paste(
    tsv(["Cliente", "CANTIDAD", "Alto (mm)", "Ancho mm", "largo_mm", "Peso (kg)", "Clave"], ["x", "4", "300", "200", "100", "5", "caja"]),
  );

  expect(pieces[0]).toMatchObject({ id: "caja", lengthMm: "100", widthMm: "200", heightMm: "300", weightKg: "5", quantity: "4" });
  expect(notices).toEqual(["Columnas que no se usan: Cliente."]);
});

test("avisa que el orden de entrega y el peso encima todavía no cuentan, solo si traen datos", () => {
  const header = [...HEADER, "Entrega", "peso_max_encima_kg"];

  expect(paste(tsv(header, ["a", "1", "1", "1", "1", "1", "2", "300"])).notices).toEqual([
    expect.stringContaining("orden de entrega"),
    expect.stringContaining("peso aguanta"),
  ]);
  expect(paste(tsv(header, ["a", "1", "1", "1", "1", "1", "—", ""])).notices).toEqual([]);
});

test("la plantilla de patio se puede pegar con sus sí y no", () => {
  const [header] = readText("docs/plantillas/patio/cargas-piezas.csv").split(/\r?\n/);
  const { pieces } = paste(
    tsv(
      header!.split(","),
      ["carga-01", "A", "Caja", "1200", "800", "600", "150", "10", "si", "si", "si", "300", "1", ""],
      ["carga-01", "B", "Caja", "1200", "800", "600", "150", "10", "sí", "no", "no", "", "", ""],
      ["carga-01", "C", "Caja", "1200", "800", "600", "150", "10", "no", "no", "", "", "", ""],
    ),
  );

  expect(pieces.map(({ turn, stackable }) => [turn, stackable])).toEqual([
    ["any", true],
    ["upright", false],
    ["fixed", true],
  ]);
});

test("sin encabezados usa el orden de la tabla y dice cuál es", () => {
  const { pieces, notices } = paste(tsv(["caja", "Caja chica", "100", "200", "300", "5", "4", "Este lado arriba", "no"]));

  expect(pieces).toEqual([
    { id: "caja", description: "Caja chica", lengthMm: "100", widthMm: "200", heightMm: "300", weightKg: "5", quantity: "4", turn: "upright", stackable: false },
  ]);
  expect(notices.join(" ")).toContain(
    "en este orden: Pieza, Descripción, Largo (mm), Ancho (mm), Alto (mm), Peso (kg), Cantidad, Giro, Apilable. Revisa",
  );
});

test("sin encabezados solo nombra las columnas que se pegaron", () => {
  expect(paste(tsv(["caja", "Caja", "10", "1200", "800", "600", "150"])).notices.join(" ")).toContain("Peso (kg), Cantidad. Revisa");
  expect(paste(tsv(["caja", "Caja", "1200 x 800 x 600", "15", "10"])).notices.join(" ")).toContain(
    "Pieza, Descripción, Medidas (mm), Peso (kg), Cantidad. Revisa",
  );
});

describe("medidas sin unidad", () => {
  const noUnits = ["Pieza", "Largo", "Ancho", "Alto", "Peso", "Cantidad"];

  test("avisa que se tomaron en milímetros y kilogramos", () => {
    expect(paste(tsv(noUnits, ["caja", "1200", "800", "600", "15", "10"])).notices).toEqual([
      "Las medidas no traen unidad: se tomaron en milímetros.",
      "El peso no trae unidad: se tomó en kilogramos.",
    ]);
  });

  test("si todas son muy chicas, lo primero que pregunta es si son centímetros", () => {
    const { notices } = paste(tsv(noUnits, ["caja", "120", "80", "60", "15", "10"], ["otra", "40", "30", "20", "5", "10"]));

    expect(notices[0]).toMatch(/^¿Tus medidas están en centímetros\?.*la más grande es de 120 mm/);
  });

  test("no avisa si la unidad viene en el encabezado o en cada celda", () => {
    expect(paste(tsv(HEADER, ["caja", "120", "80", "60", "15", "10"])).notices).toEqual([]);
    expect(paste(tsv(noUnits, ["caja", "120 mm", "80mm", "60 MM", "15 kg", "10"])).notices).toEqual([]);
  });
});

test("sin encabezados y sin descripción pide los encabezados, en lugar de correr las medidas", () => {
  expect(parsePaste(tsv(["caja", "100", "200", "300", "5", "4"]))).toEqual({ error: expect.stringContaining("encabezados") });
});

test.each(["Largo (cm)", "Largo cm", "Largo (m)", 'Largo (")', "Largo (pulgadas)"])("«%s» no se lee como milímetros", (name) => {
  expect(parsePaste(tsv([name, ...HEADER], ["1", "caja", "1", "1", "1", "1", "1"]))).toEqual({ error: expect.stringContaining("mm o kg") });
});

test("un peso en libras no se lee como kilos", () => {
  expect(parsePaste(tsv(["Pieza", "Peso (lb)"], ["caja", "10"]))).toEqual({ error: expect.stringContaining("Peso (lb)") });
});

test("«Peso total» no se toma como el peso de una pieza", () => {
  const { pieces, notices } = paste(tsv(["Pieza", "Largo (mm)", "Ancho (mm)", "Alto (mm)", "Peso total (kg)", "Cantidad"], ["caja", "1", "1", "1", "900", "9"]));

  expect(pieces[0]!.weightKg).toBe("");
  expect(notices).toEqual(["Columnas que no se usan: Peso total (kg).", "No se encontraron estas columnas: Peso."]);
});

test("ajusta los nombres que el contrato no acepta y conserva el original como descripción", () => {
  const { pieces, notices } = paste(tsv(HEADER, ["Cajón núm. 1", "1", "1", "1", "1", "1"], ["", "1", "1", "1", "1", "1"]));

  expect(pieces.map(({ id, description }) => [id, description])).toEqual([
    ["Cajon-num.-1", "Cajón núm. 1"],
    // Sin nombre: se lo pone loadReducer.
    ["", ""],
  ]);
  expect(notices).toHaveLength(2);
});

test("si no entiende el giro o el apilado, deja lo más seguro y dice en qué filas", () => {
  const { pieces, notices } = paste(
    tsv([...HEADER, "Giro", "Apilable"], ["a", "1", "1", "1", "1", "1", "quién sabe", "sí"], ["b", "1", "1", "1", "1", "1", "", "depende"]),
  );

  expect(pieces.map(({ turn, stackable }) => [turn, stackable])).toEqual([
    ["upright", true],
    ["any", false],
  ]);
  expect(notices[0]).toContain("2 filas (1, 2)");
});

test("un dato que no se entiende llega a la tabla como se escribió", () => {
  expect(paste(tsv(HEADER, ["caja", "120 cm", "1", "1", "1", "1"])).pieces[0]!.lengthMm).toBe("120 cm");
});

test.each([
  ["nada", ""],
  ["solo espacios", " \t \n"],
  ["solo encabezados", tsv(HEADER)],
  ["una frase", "hola"],
  ["demasiadas filas", tsv(HEADER, ...Array.from({ length: MAX_PASTED_ROWS + 1 }, () => ["a", "1", "1", "1", "1", "1"]))],
])("pegar %s da un error claro", (_, text) => {
  expect(parsePaste(text)).toEqual({ error: expect.any(String) });
});

test.each([
  ["tabuladores y saltos de Windows", "a\tb\r\nc\td\r\n", [["a", "b"], ["c", "d"]]],
  ["un salto y comillas dentro de una celda", '"uno\ndos"\t"3"" de alto"\n', [["uno\ndos", '3" de alto']]],
  ["comillas que son parte del texto", '"este lado arriba" (LWH, WLH)\tno', [['"este lado arriba" (LWH, WLH)', "no"]]],
  ["una comilla que nunca cierra", '"roto\tb', [['"roto', "b"]]],
  ["renglones vacíos en medio", "a\tb\n\t\nc\td", [["a", "b"], ["c", "d"]]],
])("separa celdas con %s", (_, text, expected) => {
  expect(splitCells(text)).toEqual(expected);
});
