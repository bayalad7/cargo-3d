import type { EngineInput, InvalidInputResponse } from "@cargo-3d/types";
import { describe, expect, test } from "vitest";
import { equipmentCatalog, findEquipment, toContainer, toEquipment } from "../src/equipment.ts";
import { buildInput, placeProblems, type Load } from "../src/load.ts";
import { initialLoadState, loadReducer, type LoadAction } from "../src/loadReducer.ts";
import { formatPercent, parseCount, parseNumber, parseRoundedUp } from "../src/numbers.ts";
import { EMPTY_PIECE, asSentence, type PieceData, type PieceRow } from "../src/pieces.ts";
import { readJson } from "./repo.ts";

const box: PieceData = { ...EMPTY_PIECE, id: "caja", lengthMm: "100", widthMm: "200", heightMm: "300", weightKg: "5", quantity: "4" };
const row = (key: number, change: Partial<PieceData> = {}): PieceRow => ({ ...box, key, ...change });
const load = (rows: PieceRow[], change: Partial<Load> = {}): Load => ({ equipmentId: "20dv", maxPayloadKg: "28130", rows, ...change });

describe("números", () => {
  test.each([
    ["1180", 1180],
    ["1 180", 1180],
    ["1\u00a0180", 1180],
    ["1,180", 1180],
    ["12,032.5", 12032.5],
    ["1180.5", 1180.5],
    ["0.125", 0.125],
    ["1 180 mm", 1180],
    ["0", 0],
    ["-5", -5],
  ])("«%s» se lee como %d", (text, value) => {
    expect(parseNumber(text, "mm")).toEqual({ value });
  });

  test.each(["", "  ", "1.180", "12.500", "1180,5", "1,18", "120 cm", "5 kg", "abc", "1e3", "1/2", "9".repeat(30)])(
    "«%s» no se adivina: es un error",
    (text) => {
      expect(parseNumber(text, "mm")).toEqual({ error: expect.any(String) });
    },
  );

  test("medidas y pesos se redondean hacia arriba; las cantidades no se redondean", () => {
    expect(parseRoundedUp("1180.1", "mm")).toEqual({ value: 1181 });
    expect(parseRoundedUp("0.4", "kg")).toEqual({ value: 1 });
    expect(parseCount("3")).toEqual({ value: 3 });
    expect(parseCount("2.5")).toEqual({ error: "debe ser un número entero" });
  });

  test.each([[0.9996, "99,96\u00a0%"], [0, "0,00\u00a0%"], [1, "100,00\u00a0%"]])("%d es %s", (fraction, text) => {
    expect(formatPercent(fraction)).toBe(text);
  });
});

test("la mayúscula inicial no cambia un id entre comillas", () => {
  expect(asSentence("falta el dato")).toBe("Falta el dato");
  expect(asSentence('"colima" ya se usó')).toBe('"colima" ya se usó');
  expect(asSentence(undefined)).toBeUndefined();
});

describe("catálogo de equipos", () => {
  test("están los 26, y solo faltan medidas en los que ninguna fuente las publica", () => {
    expect(equipmentCatalog).toHaveLength(26);
    expect(equipmentCatalog.filter(({ unavailable }) => unavailable !== null).map(({ id }) => id).sort()).toEqual([
      "20pf",
      "40fb",
      "40pf",
      "48rv",
    ]);
  });

  test("ninguno queda en un grupo sin nombre", () => {
    expect(equipmentCatalog.filter(({ group }) => group === "Otros")).toEqual([]);
  });

  test("el 20' estándar da el mismo equipo que el fixture CS-001", () => {
    const fixture = readJson<EngineInput>("engine/fixtures/casos/cs-001/input.json");
    const { id: _, description: __, tareKg: ___, ...container } = toContainer(findEquipment("20dv")!, 28130);
    const { id: ____, description: _____, tareKg: ______, ...expected } = fixture.container;

    expect(container).toEqual(expected);
  });

  test.each([
    ["53dry", /No se conoce la medida de la puerta/],
    ["53dry", /NOM-012/],
    ["40fr", /no deja que ninguna pieza sobresalga/],
    ["48fb", /no deja que ninguna pieza sobresalga/],
    ["20ot", /por la puerta, no por el techo/],
    ["40rf", /No se conoce la línea roja/],
    ["45pw-reefer", /No se conoce la línea roja/],
    ["53rv", /No se conoce la línea roja/],
    ["40rh", /llega a la línea roja de carga, no al techo/],
    ["48fb", /Si la tuya es de 53'/],
  ])("%s avisa: %s", (id, notice) => {
    expect(findEquipment(id)!.notices.join(" ")).toMatch(notice);
  });

  test("en un refrigerado la carga no pasa de la línea roja, aunque el techo esté más arriba", () => {
    expect(toContainer(findEquipment("40rh")!, 1).sections[0]!.heightMm).toBe(2415);
    // En el 20' la línea publicada queda arriba del alto interior: manda el menor.
    expect(toContainer(findEquipment("20rf")!, 1).sections[0]!.heightMm).toBe(2159);
  });

  test("los equipos abiertos son los flat racks y las plataformas del catálogo", () => {
    const { equipment } = readJson<{ equipment: Array<{ id: string; name: string }> }>("contracts/equipment.json");
    const expected = equipment.filter(({ name }) => /flatrack|platform|plataforma/i.test(name)).map(({ id }) => id);
    const open = equipmentCatalog.filter(({ notices }) => notices.some((notice) => notice.startsWith("Equipo abierto")));

    expect(open.map(({ id }) => id)).toEqual(expected);
  });

  test("un equipo no es abierto solo porque su id lleve «fr»", () => {
    const interiorMm = { lengthMm: 1, widthMm: 1, heightMm: 1 };
    const entry = { id: "20frozen", name: "x", category: "special", mode: "maritime", interiorMm, doorMm: null, loadLineMm: null, maxPayloadKg: 1, tareKg: 1 };

    expect(toEquipment(entry).notices).toEqual([expect.stringContaining("No se conoce la medida de la puerta")]);
  });

  test("el 20' estándar no necesita avisos", () => {
    expect(findEquipment("20dv")!.notices).toEqual([]);
  });
});

describe("buildInput", () => {
  test("arma la entrada y no manda los renglones vacíos", () => {
    const built = buildInput(load([row(7), { ...EMPTY_PIECE, key: 8 }, row(9, { id: "otra", turn: "upright", stackable: false })]));

    expect(built).toMatchObject({
      rowKeys: [7, 9],
      input: {
        schemaVersion: "0.3.0",
        container: { id: "20dv", maxPayloadKg: 28130 },
        items: [
          { id: "caja", lengthMm: 100, widthMm: 200, heightMm: 300, weightKg: 5, quantity: 4 },
          { id: "otra", allowedOrientations: ["LWH", "WLH"], stackable: false },
        ],
      },
    });
  });

  test("la carga máxima se redondea hacia abajo", () => {
    expect(buildInput(load([row(1)], { maxPayloadKg: "1,000.9" }))).toMatchObject({ input: { container: { maxPayloadKg: 1000 } } });
  });

  test.each([
    ["20dv", "28130", true],
    ["20dv", "28130.9", true],
    ["20dv", "20000", true],
    ["20dv", "28131", false],
    ["20dv", "281300", false],
    // El catálogo no publica la de este equipo: no hay con qué comparar.
    ["20hc", "99999", true],
  ])("con %s, una carga máxima de %s se acepta: %s", (equipmentId, maxPayloadKg, accepted) => {
    const built = buildInput(load([row(1)], { equipmentId, maxPayloadKg }));

    expect("input" in built).toBe(accepted);
    if ("errors" in built) expect(built.errors.maxPayloadKg).toMatch(/^el máximo de este equipo es 28\s130 kg$/);
  });

  test("dice todo lo que falta de una vez, cada cosa en su lugar", () => {
    const built = buildInput(load([row(1), row(2, { weightKg: "", quantity: "dos" })], { maxPayloadKg: "" }));

    expect(built).toEqual({
      errors: {
        maxPayloadKg: "falta el dato",
        rows: { 2: { weightKg: "falta el dato", quantity: "«dos» no es un número" } },
        summary: ["Carga máxima: falta el dato", "Fila 2, Peso: falta el dato", "Fila 2, Cantidad: «dos» no es un número"],
      },
    });
  });

  test("sin equipo ni piezas pide las dos cosas", () => {
    expect(buildInput(initialLoadState.load)).toMatchObject({
      errors: { summary: ["Equipo: elige un equipo", "Piezas: captura o pega al menos una"] },
    });
  });
});

describe("placeProblems", () => {
  const response = (problems: Array<[path: string, message: string]>, problemCount = problems.length): InvalidInputResponse => ({
    code: "INVALID_INPUT",
    message: "La entrada tiene problemas",
    problems: problems.map(([path, message]) => ({ path, message, code: "X" })),
    problemCount,
  });
  // Entre las dos piezas hay un renglón vacío, que no se mandó: items[1] es la fila 3.
  const rows = [row(4), { ...EMPTY_PIECE, key: 5 }, row(6)];

  test("pone cada problema en su celda, contando las filas que se ven", () => {
    const errors = placeProblems(response([["items[1].weightKg", "es 0"], ["items[1].allowedOrientations[0]", "no existe"]]), [4, 6], rows);

    expect(errors.rows).toEqual({ 6: { weightKg: "es 0", turn: "no existe" } });
    expect(errors.summary).toEqual(["Fila 3, Peso: es 0", "Fila 3, Giro: no existe"]);
  });

  test("un id repetido nombra la otra fila como se ve en la tabla", () => {
    expect(placeProblems(response([["items[1].id", '"caja" ya se usó en items[0]']]), [4, 6], rows).summary).toEqual([
      'Fila 3, Pieza: "caja" ya se usó en la fila 1',
    ]);
  });

  test("lo del equipo, lo del documento y lo que no cupo en la respuesta también se dice", () => {
    const errors = placeProblems(
      response([["container.maxPayloadKg", "es 0"], ["container.sections[0].lengthMm", "es 0"], ["", "el JSON está vacío"], ["nuevo.campo", "raro"]], 9),
      [4, 6],
      rows,
    );

    expect(errors).toMatchObject({ maxPayloadKg: "es 0", equipment: "es 0" });
    expect(errors.summary).toEqual([
      "Carga máxima: es 0",
      "Equipo: es 0",
      "el JSON está vacío",
      "nuevo.campo: raro",
      "Y 5 problemas más, que aparecerán al corregir estos.",
    ]);
  });
});

test("un solo problema que no cupo se dice en singular", () => {
  const response: InvalidInputResponse = { code: "INVALID_INPUT", message: "", problems: [{ path: "", message: "a", code: "X" }], problemCount: 2 };

  expect(placeProblems(response, [], []).summary[1]).toBe("Y 1 problema más, que aparecerá al corregir estos.");
});

describe("loadReducer", () => {
  const run = (...actions: LoadAction[]) => actions.reduce(loadReducer, initialLoadState);

  test("elegir equipo pone su carga máxima, y vacía si el catálogo no la tiene", () => {
    expect(run({ type: "chooseEquipment", id: "20dv" }).load.maxPayloadKg).toBe("28130");
    expect(run({ type: "chooseEquipment", id: "20dv" }, { type: "chooseEquipment", id: "20hc" }).load.maxPayloadKg).toBe("");
  });

  test("pegar conserva lo escrito, quita los renglones vacíos y se puede deshacer", () => {
    const before = run({ type: "editPiece", key: 0, change: { id: "mia" } }, { type: "addRow" });
    const pasted = loadReducer(before, { type: "paste", pieces: [box, box], notices: ["aviso"] });

    expect(pasted.load.rows.map(({ id }) => id)).toEqual(["mia", "caja", "caja"]);
    expect(new Set(pasted.load.rows.map(({ key }) => key)).size).toBe(3);
    expect(pasted.notices).toEqual(["Se agregaron 2 filas.", "aviso"]);
    expect(loadReducer(pasted, { type: "undo" }).load.rows).toEqual(before.load.rows);
  });

  test("después de editar ya no se deshace: se perdería lo editado", () => {
    const state = run({ type: "clearRows" }, { type: "addRow" });
    expect(state.undo).toBeNull();
    expect(loadReducer(state, { type: "undo" })).toBe(state);
  });

  test("corregir una celda quita su error y deja los demás", () => {
    const errors = { rows: { 0: { weightKg: "falta", quantity: "falta" } }, summary: ["…"] };
    const state = run({ type: "showErrors", errors }, { type: "editPiece", key: 0, change: { weightKg: "5" } });

    expect(state.errors).toEqual({ rows: { 0: { quantity: "falta" } }, summary: [] });
  });

  test("al quitar el único renglón queda uno vacío con el mismo key, para no perder el foco", () => {
    const state = run({ type: "editPiece", key: 0, change: { id: "mia" } }, { type: "removeRow", key: 0 });

    expect(state.load.rows).toEqual([{ ...EMPTY_PIECE, key: 0 }]);
    expect(loadReducer(state, { type: "undo" }).load.rows).toEqual([{ ...EMPTY_PIECE, id: "mia", key: 0 }]);
  });

  test("quitar un renglón se puede deshacer, dice cuál era y conserva los errores de los demás", () => {
    const pasted = run({ type: "paste", pieces: [box, { ...box, id: "otra" }], notices: [] });
    const [first, second] = pasted.load.rows.map(({ key }) => key) as [number, number];
    const errors = { rows: { [first]: { weightKg: "falta" }, [second]: { weightKg: "falta" } }, summary: [] };
    const state = [{ type: "showErrors", errors } as const, { type: "removeRow", key: second } as const].reduce(loadReducer, pasted);

    expect(state.load.rows.map(({ id }) => id)).toEqual(["caja"]);
    expect(state.notices).toEqual(["Se quitó la fila 2."]);
    expect(state.errors.rows).toEqual({ [first]: { weightKg: "falta" } });
    expect(loadReducer(state, { type: "undo" }).load.rows).toBe(pasted.load.rows);
  });

  test("pegar dos veces piezas sin nombre no repite nombres, ni usa uno que ya está", () => {
    const unnamed = { ...box, id: "" };
    const state = run(
      { type: "paste", pieces: [unnamed, { ...box, id: "pieza-2" }, unnamed], notices: [] },
      { type: "paste", pieces: [unnamed], notices: [] },
    );

    expect(state.load.rows.map(({ id }) => id)).toEqual(["pieza-1", "pieza-2", "pieza-3", "pieza-4"]);
  });

  test("un pegado fallido no quita la opción de deshacer el anterior", () => {
    const pasted = run({ type: "paste", pieces: [box], notices: [] });
    const failed = loadReducer(pasted, { type: "pasteFailed", error: "no se entendió" });

    expect(failed.notices).toEqual(["no se entendió"]);
    expect(failed.undo).toBe(pasted.undo);
    expect(failed.load).toBe(pasted.load);
  });
});
