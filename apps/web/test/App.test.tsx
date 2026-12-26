import { createApiClient } from "@cargo-3d/api-client";
import type { EngineInput, LoadPlan } from "@cargo-3d/types";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, onTestFinished, test, vi } from "vitest";
import { App } from "../src/App.tsx";
import { readJson } from "./repo.ts";

beforeEach(() => {
  // jsdom no dibuja en 3D: el visor muestra su aviso, que es lo que se busca aquí.
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  vi.stubGlobal("matchMedia", () => ({ addEventListener: () => {}, removeEventListener: () => {} }));
});
afterEach(() => {
  // Testing Library solo limpia sola si las funciones de Vitest son globales, y aquí se importan.
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

type Answer = (request: Request) => Promise<Response>;

/** Un cliente sin red: cada petición la contesta la siguiente respuesta de su ruta; la última se repite. */
function fakeApi({ health = [healthy("0.3.0")], optimize = [] }: { health?: Answer[]; optimize?: Answer[] }) {
  const sent: Request[] = [];
  const api = createApiClient({
    baseUrl: "http://api.test",
    fetch: (request) => {
      const answers = request.url.endsWith("/health") ? health : optimize;
      const count = sent.filter(({ url }) => url === request.url).length;
      sent.push(request);
      const answer = answers[count] ?? answers.at(-1);
      if (answer === undefined) throw new Error(`petición de más: ${request.url}`);
      return answer(request);
    },
  });
  return { api, sent, optimizeCalls: () => sent.filter(({ url }) => url.endsWith("/plans/optimize")) };
}

const healthy = (engineVersion: string) => async () => Response.json({ status: "ok", engineVersion });
const networkDown = async () => {
  throw new TypeError("fetch failed");
};
/** Nunca contesta; como fetch, falla cuando se cancela la petición. */
const hangs = (request: Request) =>
  new Promise<Response>((_, reject) => {
    request.signal.addEventListener("abort", () => reject(request.signal.reason));
  });
const fails = (status: number, body: unknown) => async () => Response.json(body, { status });

// Un plan de 3 tipos de pieza. `capture` solo captura el primero: el validador se queja, y a esas pruebas no les importa.
const plan = readJson<LoadPlan>("contracts/examples/maritime/dry/20dv-heavy/output.json");
const planned = async () => Response.json(plan);

const EXCEL = "Pieza\tDescripción\tLargo\tAncho\tAlto\tPeso\tCantidad\r\npieza-A\tCajón de acero\t1 400\t1 100\t1 000\t7 000\t5\r\n";
const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
const field = (name: string) => screen.getByLabelText<HTMLInputElement>(name);
/** El botón se marca con aria-disabled para no perder el foco. */
const isCalculating = () => button("Calcular plan").getAttribute("aria-disabled") === "true";
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });
const paste = (target: HTMLElement, text: string) => fireEvent.paste(target, { clipboardData: { getData: () => text } });

/** Elige equipo y pega una pieza: todo listo para calcular. */
function capture() {
  type("Tipo de equipo", "20dv");
  paste(screen.getByLabelText(/Pegar desde Excel/), EXCEL);
}

/** Un plan dañado a partir del bueno. */
const damaged = (breakIt: (copy: LoadPlan) => void) => {
  const copy = structuredClone(plan);
  breakIt(copy);
  return async () => Response.json(copy);
};
/** El mismo plan con el equipo del catálogo, que mide 2 mm más y aguanta un poco menos que el del ejemplo. */
const matching = { ...plan, containerId: "20dv", metrics: { ...plan.metrics } };
matching.metrics.weightUtilization = plan.metrics.loadedWeightKg / 28130;
matching.metrics.volumeUtilization = plan.metrics.loadedVolumeMm3 / (5900 * 2352 * 2395);
const EXAMPLE = readJson<EngineInput>("contracts/examples/maritime/dry/20dv-heavy/input.json");
function captureExample() {
  type("Tipo de equipo", "20dv");
  const rows = EXAMPLE.items.map((item) => [item.id, item.description, item.lengthMm, item.widthMm, item.heightMm, item.weightKg, item.quantity,
    item.allowedOrientations?.join(", ") ?? "", item.stackable === false ? "no" : "sí"]);
  const header = ["Pieza", "Descripción", "Largo (mm)", "Ancho (mm)", "Alto (mm)", "Peso (kg)", "Cantidad", "Giro", "Apilable"];
  paste(screen.getByLabelText(/Pegar desde Excel/), [header, ...rows].map((row) => row.join("\t")).join("\n"));
}

test("al abrir muestra el nombre, la versión del motor y la captura vacía", async () => {
  const { api, sent } = fakeApi({});
  render(<App api={api} />);

  expect(screen.getByRole("heading", { level: 1, name: "Voxa" })).toBeTruthy();
  expect(await screen.findByText("0.3.0")).toBeTruthy();
  expect(screen.getByText("Conectado")).toBeTruthy();
  expect(field("Pieza, fila 1").value).toBe("");
  expect(screen.queryByRole("heading", { name: "Plan de carga" })).toBeNull();
  expect(sent.map((request) => request.url)).toEqual(["http://api.test/health"]);
});

test.each([
  ["la API está apagada", networkDown],
  ["contesta un proxy con 502", async () => new Response("", { status: 502 })],
  ["contesta otro servidor con una página", async () => new Response("<!doctype html>", { status: 200 })],
  ["contesta otro servidor con otro JSON", async () => Response.json({ hello: "world" })],
])("avisa que no hay conexión si %s", async (_, answer) => {
  render(<App api={fakeApi({ health: [answer] }).api} />);

  expect(await screen.findByText("Sin conexión")).toBeTruthy();
});

test("si la API no contesta a tiempo, deja de esperar", async () => {
  // El tiempo límite se vence cuando lo dice la prueba, sin esperar los segundos reales.
  const limit = new AbortController();
  const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(limit.signal);
  render(<App api={fakeApi({ health: [hangs] }).api} />);
  expect(screen.getByText("Consultando")).toBeTruthy();

  limit.abort(new DOMException("tiempo agotado", "TimeoutError"));

  expect(await screen.findByText("Sin conexión")).toBeTruthy();
  expect(timeout).toHaveBeenCalledWith(5_000);
});

test("«Comprobar conexión» vuelve a preguntar y se recupera", async () => {
  const { api, sent } = fakeApi({ health: [networkDown, healthy("0.3.0")] });
  render(<App api={api} />);

  fireEvent.click(await screen.findByRole("button", { name: "Comprobar conexión" }));
  // El botón desaparece: el foco queda en la píldora.
  expect(document.activeElement?.textContent).toBe("Consultando");

  expect(await screen.findByText("0.3.0")).toBeTruthy();
  expect(screen.queryByText("Sin conexión")).toBeNull();
  expect(sent).toHaveLength(2);
});

test("pegar desde Excel, calcular y ver el plan con sus métricas", async () => {
  const { api, optimizeCalls } = fakeApi({ optimize: [async () => Response.json(matching)] });
  render(<App api={api} />);
  captureExample();
  expect(field("Largo, fila 1").value).toBe("1400");
  expect(screen.getByText("Se agregaron 3 filas.")).toBeTruthy();

  fireEvent.click(button("Calcular plan"));

  const heading = await screen.findByRole("heading", { name: "Plan de carga" });
  expect(document.activeElement).toBe(heading);
  const result = within(heading.closest("section")!);
  expect(result.getByText("No cupieron 3 piezas")).toBeTruthy();
  expect(result.getByText("4 de 7")).toBeTruthy();
  expect(result.getByText("4 de 5")).toBeTruthy();
  expect(result.getByText("1: ya no alcanza el peso")).toBeTruthy();
  expect(result.getByText("18,53 %")).toBeTruthy();
  // El visor llega aparte, y la primera vez hay que cargar Three.js: puede tardar más que lo demás.
  expect(await result.findByText(/no puede mostrar la vista 3D/, undefined, { timeout: 5_000 })).toBeTruthy();
  expect(screen.queryByRole("alert")).toBeNull();

  const sent = (await optimizeCalls()[0]!.json()) as EngineInput;
  expect(sent.items).toEqual(EXAMPLE.items);
  expect(sent.container).toMatchObject({ id: "20dv", maxPayloadKg: 28130 });
}, 15_000); // más que la espera del visor, para que una falla diga qué faltó

// En el 3D se puede ver un hueco: el texto tiene que decir que le falta apoyo (CS-030).
test("una pieza sin lugar dice que falta un hueco con apoyo", async () => {
  const noRoom = structuredClone(matching);
  noRoom.unplaced.find(({ reason }) => reason === "WEIGHT_LIMIT_REACHED")!.reason = "NO_SPACE_AVAILABLE";
  render(<App api={fakeApi({ optimize: [async () => Response.json(noRoom)] }).api} />);
  captureExample();
  fireEvent.click(button("Calcular plan"));

  expect(await screen.findByText("1: no queda un hueco donde se pueda apoyar o apilar")).toBeTruthy();
});

test("si falta algo no llama a la API: lo dice arriba y en cada celda", async () => {
  const { api, optimizeCalls } = fakeApi({});
  render(<App api={api} />);
  type("Pieza, fila 1", "caja");

  fireEvent.click(button("Calcular plan"));

  const alert = screen.getByRole("alert");
  expect(alert.textContent).toContain("Equipo: elige un equipo");
  expect(alert.textContent).toContain("Fila 1, Peso: falta el dato");
  expect(document.activeElement).toBe(alert);
  expect(field("Peso, fila 1").getAttribute("aria-invalid")).toBe("true");
  expect(screen.getAllByText("Falta el dato")).toHaveLength(5);
  expect(optimizeCalls()).toHaveLength(0);

  type("Peso, fila 1", "5");
  expect(field("Peso, fila 1").getAttribute("aria-invalid")).toBeNull();
  expect(field("Largo, fila 1").getAttribute("aria-invalid")).toBe("true");
});

test("un error 400 marca la celda que lo causó y se quita al corregirlo", async () => {
  const problem = { path: "items[0].weightKg", code: "OUT_OF_RANGE", message: "es 0 y debe estar entre 1 y 100000" };
  const { api } = fakeApi({
    optimize: [fails(400, { code: "INVALID_INPUT", message: "La entrada tiene 1 problema", problems: [problem], problemCount: 1 }), planned],
  });
  render(<App api={api} />);
  capture();
  type("Peso, fila 1", "0");

  fireEvent.click(button("Calcular plan"));

  expect((await screen.findByRole("alert")).textContent).toContain("Fila 1, Peso: es 0 y debe estar entre 1 y 100000");
  expect(field("Peso, fila 1").getAttribute("aria-invalid")).toBe("true");

  type("Peso, fila 1", "7000");
  fireEvent.click(button("Calcular plan"));
  expect(await screen.findByRole("heading", { name: "Plan de carga" })).toBeTruthy();
  expect(screen.queryByText("Corrige estos datos para calcular")).toBeNull();
});

test.each([
  ["413", fails(413, { code: "TOO_MANY_UNITS", message: "La carga tiene 3000 unidades y el máximo es 2000" }), "La carga tiene 3000 unidades"],
  ["504", fails(504, { code: "TIME_LIMIT_EXCEEDED", message: "El cálculo pasó del máximo de 10 segundos" }), "10 segundos"],
  ["503", fails(503, { code: "SERVER_BUSY", message: "El servidor está calculando otros planes" }), "Vuelve a calcular en un momento"],
  ["500", fails(500, { code: "INTERNAL_ERROR", message: "No se pudo calcular el plan" }), "No es un problema de tu captura"],
  ["sin red", networkDown, "No hay conexión con el servidor"],
  ["un proxy caído", async () => new Response("", { status: 502 }), "No hay conexión con el servidor"],
  ["un proxy que contesta un error en JSON", fails(429, { message: "Too many requests" }), "No hay conexión con el servidor"],
  ["200 de otro servidor", async () => Response.json({ hello: "world" }), "No hay conexión con el servidor"],
])("explica la falla si la respuesta es %s, y conserva la captura", async (_, answer, text) => {
  render(<App api={fakeApi({ optimize: [answer] }).api} />);
  capture();

  fireEvent.click(button("Calcular plan"));

  expect((await screen.findByRole("alert")).textContent).toContain(text);
  expect(field("Pieza, fila 1").value).toBe("pieza-A");
  expect(isCalculating()).toBe(false);
});

test("mientras calcula no se puede pedir otro, y «Cancelar» corta la petición", async () => {
  const { api, optimizeCalls } = fakeApi({ optimize: [hangs] });
  render(<App api={api} />);
  capture();
  fireEvent.click(button("Calcular plan"));
  expect(isCalculating()).toBe(true);
  expect(screen.getByText("Calculando")).toBeTruthy();

  // Otro clic mientras calcula no hace otra petición.
  fireEvent.click(button("Calcular plan"));
  expect(optimizeCalls()).toHaveLength(1);

  fireEvent.click(button("Cancelar"));
  expect(document.activeElement).toBe(button("Calcular plan"));

  await waitFor(() => expect(isCalculating()).toBe(false));
  expect(optimizeCalls()[0]!.signal.aborted).toBe(true);
  expect(screen.queryByRole("alert")).toBeNull();
});

test("si la API no contesta el plan a tiempo, lo dice", async () => {
  const limit = new AbortController();
  render(<App api={fakeApi({ optimize: [hangs] }).api} />);
  capture();
  vi.spyOn(AbortSignal, "timeout").mockReturnValue(limit.signal);
  fireEvent.click(button("Calcular plan"));

  limit.abort(new DOMException("tiempo agotado", "TimeoutError"));

  expect((await screen.findByRole("alert")).textContent).toContain("tardó demasiado");
});

test("si la carga cambia después de calcular, el plan sigue a la vista con un aviso", async () => {
  render(<App api={fakeApi({ optimize: [planned] }).api} />);
  capture();
  fireEvent.click(button("Calcular plan"));
  await screen.findByRole("heading", { name: "Plan de carga" });
  expect(screen.queryByText(/Cambiaste la carga/)).toBeNull();

  type("Cantidad, fila 1", "6");

  expect(screen.getByText(/Cambiaste la carga/)).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Plan de carga" })).toBeTruthy();
});

test("escribir después de una falla no pierde el foco del campo", async () => {
  render(<App api={fakeApi({ optimize: [networkDown] }).api} />);
  capture();
  fireEvent.click(button("Calcular plan"));
  await screen.findByRole("alert");

  field("Peso, fila 1").focus();
  type("Peso, fila 1", "8");

  expect(document.activeElement).toBe(field("Peso, fila 1"));
});

test("pegar una celda en un campo es un pegado normal; pegar varias agrega filas", () => {
  render(<App api={fakeApi({}).api} />);

  // fireEvent regresa false si alguien llamó a preventDefault.
  expect(paste(field("Pieza, fila 1"), "caja\r\n")).toBe(true);
  expect(paste(field("Pieza, fila 1"), EXCEL)).toBe(false);

  expect(field("Pieza, fila 1").value).toBe("pieza-A");
  fireEvent.click(button("Deshacer pegado"));
  expect(field("Pieza, fila 1").value).toBe("");
});

test("la región de avisos existe desde el inicio, para que un lector de pantalla anuncie lo que llega", () => {
  render(<App api={fakeApi({}).api} />);
  const piezas = within(screen.getByRole("heading", { name: "Piezas" }).closest("section")!);
  const region = piezas.getByRole("status");
  expect(region.textContent).toBe("");

  paste(screen.getByLabelText(/Pegar desde Excel/), EXCEL);

  expect(piezas.getByRole("status")).toBe(region);
  expect(region.textContent).toContain("Se agregó 1 fila.");
});

test("al quitar filas el foco no se pierde, y la fila se puede recuperar", () => {
  render(<App api={fakeApi({}).api} />);
  type("Pieza, fila 1", "a");
  fireEvent.click(button("Agregar fila"));
  type("Pieza, fila 2", "b");
  const remove = (number: number) => {
    button(`Quitar fila ${number}`).focus();
    fireEvent.click(button(`Quitar fila ${number}`));
  };

  remove(1);
  expect(field("Pieza, fila 1").value).toBe("b");
  expect(document.activeElement).toBe(button("Quitar fila 1"));

  fireEvent.click(button("Recuperar fila"));
  expect(field("Pieza, fila 1").value).toBe("a");
  expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Piezas" }));

  // La última no tiene siguiente: el foco pasa a la anterior.
  remove(2);
  expect(document.activeElement).toBe(button("Quitar fila 1"));
  // La única se vacía en su lugar.
  remove(1);
  expect(field("Pieza, fila 1").value).toBe("");
  expect(document.activeElement).toBe(button("Quitar fila 1"));
});

test("una carga máxima mayor que la del equipo se marca y no se calcula", () => {
  const { api, optimizeCalls } = fakeApi({});
  render(<App api={api} />);
  capture();
  type("Carga máxima (kg)", "281300");

  fireEvent.click(button("Calcular plan"));

  expect(screen.getByRole("alert").textContent).toMatch(/Carga máxima: el máximo de este equipo es 28\s130 kg/);
  expect(field("Carga máxima (kg)").getAttribute("aria-invalid")).toBe("true");
  expect(optimizeCalls()).toHaveLength(0);
});

test("pegar algo que no se reconoce lo dice y no toca la tabla", () => {
  render(<App api={fakeApi({}).api} />);
  type("Pieza, fila 1", "mia");

  paste(screen.getByLabelText(/Pegar desde Excel/), "hola");

  expect(screen.getByText(/No se reconocieron las columnas/)).toBeTruthy();
  expect(field("Pieza, fila 1").value).toBe("mia");
});

test("un plan con errores se muestra con una alerta, y el siguiente bueno la quita", async () => {
  const bad = damaged((copy) => {
    Object.assign(copy, structuredClone(matching));
    const { xMm, yMm, zMm } = copy.placements[0]!;
    Object.assign(copy.placements[1]!, { xMm, yMm, zMm });
  });
  render(<App api={fakeApi({ optimize: [bad, async () => Response.json(matching)] }).api} />);
  captureExample();
  fireEvent.click(button("Calcular plan"));

  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toContain("No uses este plan para cargar");
  expect(alert.textContent).toContain("Piezas encimadas: pieza-A (unidad 1) se encima con pieza-A (unidad 2)");
  expect(screen.getByText("Plan con errores")).toBeTruthy();
  expect(screen.queryByText(/No cupieron 3 piezas/)).toBeNull();
  expect(screen.getByText("Volumen ocupado")).toBeTruthy();

  fireEvent.click(button("Calcular plan"));
  await screen.findByText(/No cupieron 3 piezas/);
  expect(screen.queryByRole("alert")).toBeNull();
});

test.each([
  ["le falta una lista", damaged((copy) => Reflect.deleteProperty(copy, "unplaced"))],
  ["trae una pieza nula", damaged((copy) => copy.placements.splice(0, 1, null as never))],
  ["no trae métricas", damaged((copy) => Reflect.deleteProperty(copy, "metrics"))],
])("si el plan %s, avisa sin dibujarlo y conserva la captura", async (_, answer) => {
  render(<App api={fakeApi({ optimize: [answer] }).api} />);
  capture();
  fireEvent.click(button("Calcular plan"));

  expect((await screen.findByRole("alert")).textContent).toContain("El plan llegó incompleto");
  expect(screen.queryByText("Volumen ocupado")).toBeNull();
  expect(field("Pieza, fila 1").value).toBe("pieza-A");
});

test("«Descargar reporte» lleva la versión del motor que hizo el plan, no la de cuando se abrió la página", async () => {
  const blobs: Blob[] = [];
  // jsdom no tiene estas dos funciones: se ponen solo para esta prueba.
  Object.assign(URL, { createObjectURL: (blob: Blob) => (blobs.push(blob), "blob:x"), revokeObjectURL: () => {} });
  onTestFinished(() => ["createObjectURL", "revokeObjectURL"].forEach((name) => Reflect.deleteProperty(URL, name)));
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  // El motor se actualizó con la página abierta y después el servidor se cayó.
  const health = [healthy("0.3.0"), healthy("0.4.0"), networkDown];
  render(<App api={fakeApi({ health, optimize: [damaged((copy) => (copy.metrics.loadedWeightKg = 1))] }).api} />);
  await screen.findByText("Conectado");
  capture();
  fireEvent.click(button("Calcular plan"));

  fireEvent.click(await screen.findByRole("button", { name: "Descargar reporte" }));

  await waitFor(() => expect(click).toHaveBeenCalledOnce());
  const report = JSON.parse(await blobs[0]!.text());
  expect(report).toMatchObject({ engineVersion: "0.4.0", input: { container: { id: "20dv" } }, plan: { metrics: { loadedWeightKg: 1 } } });
  expect(report.issues).toContainEqual(expect.objectContaining({ code: "WRONG_METRIC", path: "/metrics/loadedWeightKg" }));
});

test("la píldora de conexión se corrige con lo que pasa al calcular", async () => {
  render(<App api={fakeApi({ health: [healthy("0.3.0"), networkDown, healthy("0.3.0")], optimize: [networkDown, planned] }).api} />);
  await screen.findByText("Conectado");
  capture();

  fireEvent.click(button("Calcular plan"));
  expect(await screen.findByText("Sin conexión")).toBeTruthy();

  fireEvent.click(button("Calcular plan"));
  expect(await screen.findByText("Conectado")).toBeTruthy();
});

test("la región que anuncia «Calculando» existe antes de calcular", () => {
  render(<App api={fakeApi({ optimize: [hangs] }).api} />);
  capture();
  const regions = screen.getAllByRole("status");

  fireEvent.click(button("Calcular plan"));

  expect(regions).toContain(screen.getByText("Calculando").closest('[role="status"]'));
});

test("al quitar la pantalla se cancelan las peticiones", async () => {
  const { api, sent } = fakeApi({ health: [hangs], optimize: [hangs] });
  const { unmount } = render(<App api={api} />);
  capture();
  fireEvent.click(button("Calcular plan"));
  await waitFor(() => expect(sent).toHaveLength(2));

  unmount();

  expect(sent.map((request) => request.signal.aborted)).toEqual([true, true]);
});
