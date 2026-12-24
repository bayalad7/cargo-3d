import { readFile } from "node:fs/promises";
import type { EngineInput, InvalidInputResponse, LoadPlan } from "@cargo-3d/types";
import { expect, expectTypeOf, test } from "vitest";
import { createApiClient, UnexpectedResponseError } from "../src/index.ts";

const exampleDir = new URL("../../../contracts/examples/maritime/dry/20dv-heavy/", import.meta.url);
const readExample = async (name: string) => JSON.parse(await readFile(new URL(name, exampleDir), "utf8"));
const input: EngineInput = await readExample("input.json");
const plan: LoadPlan = await readExample("output.json");

/** Un cliente que no usa la red: guarda lo que se envió y contesta siempre lo mismo. */
function fakeApi(status: number, body: unknown) {
  const sent: Request[] = [];
  const api = createApiClient({
    baseUrl: "http://api.test",
    fetch: async (request) => {
      sent.push(request);
      return Response.json(body, { status });
    },
  });
  return { api, sent };
}

test("manda la carga en JSON a la ruta del contrato", async () => {
  const { api, sent } = fakeApi(200, plan);

  await api.POST("/plans/optimize", { body: input });

  expect(sent).toHaveLength(1);
  expect(sent[0]!.method).toBe("POST");
  expect(sent[0]!.url).toBe("http://api.test/plans/optimize");
  expect(sent[0]!.headers.get("content-type")).toBe("application/json");
  expect(await sent[0]!.json()).toEqual(input);
});

test("un 200 llega en data, con el tipo del plan", async () => {
  const { data, error } = await fakeApi(200, plan).api.POST("/plans/optimize", { body: input });

  expect(data).toEqual(plan);
  expect(error).toBeUndefined();
  expectTypeOf(data).toEqualTypeOf<LoadPlan | undefined>();
});

test("un error de la API llega en error, sin lanzar una excepción", async () => {
  const answer: InvalidInputResponse = {
    code: "INVALID_INPUT",
    message: "La entrada tiene 1 problema",
    problemCount: 1,
    problems: [{ path: "items[0].weightKg", code: "OUT_OF_RANGE", message: "es 0 y debe estar entre 1 y 100000" }],
  };

  const { data, error, response } = await fakeApi(400, answer).api.POST("/plans/optimize", { body: input });

  expect(data).toBeUndefined();
  expect(response.status).toBe(400);
  // "problems" in error separa la respuesta 400 de las demás: después, el compilador ya conoce sus campos.
  if (error === undefined || !("problems" in error)) throw new Error("se esperaba la lista de problemas");
  expect(error.problems[0]?.path).toBe("items[0].weightKg");
});

test("sin respuesta de la API, la promesa se rechaza", async () => {
  const api = createApiClient({ baseUrl: "http://api.test", fetch: () => Promise.reject(new TypeError("sin red")) });

  await expect(api.POST("/plans/optimize", { body: input })).rejects.toThrow("sin red");
});

// Detrás de un proxy, el error puede ser suyo y no de la API. Sin esto, `data` y `error` llegarían vacíos.
test.each([
  ["sin cuerpo", 502, new Response(null, { status: 502, headers: { "content-length": "0" } })],
  ["una página HTML", 502, new Response("<html>Bad Gateway</html>", { status: 502 })],
  ["JSON con otra forma", 503, Response.json({ error: "ocupado" }, { status: 503 })],
  ["texto del enrutador", 405, new Response("Method Not Allowed\n", { status: 405 })],
])("un error que no es de la API rechaza la promesa: %s", async (_name, status, response) => {
  const api = createApiClient({ baseUrl: "http://api.test", fetch: async () => response });

  const failure = await api.POST("/plans/optimize", { body: input }).catch((error: unknown) => error);

  expect(failure).toBeInstanceOf(UnexpectedResponseError);
  expect(failure).toMatchObject({ status });
});

// No se ejecuta: la revisa `pnpm lint`. Cada @ts-expect-error exige que la línea siguiente NO compile; si un cambio
// hiciera que el cliente aceptara esto, el compilador avisaría.
export function wrongUsesDoNotCompile(): void {
  const { api } = fakeApi(200, plan);
  // @ts-expect-error faltan el equipo y las piezas
  void api.POST("/plans/optimize", { body: { schemaVersion: "0.2.0" } });
  // @ts-expect-error esa ruta no está en el contrato
  void api.POST("/plans/optimise", { body: input });
  // @ts-expect-error /plans/optimize solo acepta POST
  void api.GET("/plans/optimize");
}
