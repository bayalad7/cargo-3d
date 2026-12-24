import { createApiClient } from "@cargo-3d/api-client";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { App } from "../src/App.tsx";

afterEach(() => {
  // Testing Library solo limpia sola si las funciones de Vitest son globales, y aquí se importan.
  cleanup();
  vi.restoreAllMocks();
});

/** Un cliente sin red: cada petición la contesta la siguiente respuesta de la lista. */
function fakeApi(...answers: Array<(request: Request) => Promise<Response>>) {
  const sent: Request[] = [];
  const api = createApiClient({
    baseUrl: "http://api.test",
    fetch: (request) => {
      sent.push(request);
      const answer = answers[sent.length - 1];
      if (answer === undefined) throw new Error(`petición de más: ${request.url}`);
      return answer(request);
    },
  });
  return { api, sent };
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

test("muestra el nombre del producto y la versión que responde la API", async () => {
  const { api, sent } = fakeApi(healthy("0.2.0"));
  render(<App api={api} />);

  expect(screen.getByRole("heading", { level: 1, name: "Voxa" })).toBeTruthy();
  expect(await screen.findByText("0.2.0")).toBeTruthy();
  expect(screen.getByRole("status").textContent).toBe("Conectado");
  expect(sent.map((request) => request.url)).toEqual(["http://api.test/health"]);
});

test("mientras no hay respuesta dice que está consultando", () => {
  render(<App api={fakeApi(hangs).api} />);

  expect(screen.getByRole("status").textContent).toBe("Consultando");
});

test.each([
  ["la API está apagada", networkDown],
  ["contesta un proxy con 502", async () => new Response("", { status: 502 })],
  ["contesta otro servidor con una página", async () => new Response("<!doctype html>", { status: 200 })],
  ["contesta otro servidor con otro JSON", async () => Response.json({ hello: "world" })],
])("avisa que no hay conexión si %s", async (_, answer) => {
  render(<App api={fakeApi(answer).api} />);

  expect(await screen.findByText(/No hay conexión con la API/)).toBeTruthy();
  expect(screen.getByRole("status").textContent).toBe("Sin conexión");
});

test("si la API no contesta a tiempo, deja de esperar", async () => {
  // El tiempo límite se vence cuando lo dice la prueba, sin esperar los segundos reales.
  const limit = new AbortController();
  const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(limit.signal);
  render(<App api={fakeApi(hangs).api} />);
  expect(screen.getByRole("status").textContent).toBe("Consultando");

  limit.abort(new DOMException("tiempo agotado", "TimeoutError"));

  expect(await screen.findByText(/No hay conexión con la API/)).toBeTruthy();
  expect(timeout).toHaveBeenCalledWith(5_000);
});

test("«Comprobar conexión» vuelve a preguntar y se recupera", async () => {
  const { api, sent } = fakeApi(networkDown, healthy("0.2.0"));
  render(<App api={api} />);
  await screen.findByText(/No hay conexión con la API/);

  fireEvent.click(screen.getByRole("button", { name: "Comprobar conexión" }));

  expect(await screen.findByText("0.2.0")).toBeTruthy();
  expect(screen.queryByText(/No hay conexión con la API/)).toBeNull();
  expect(sent).toHaveLength(2);
});

test("comprobar otra vez cancela la consulta en curso, que ya no cambia la pantalla", async () => {
  const { api, sent } = fakeApi(hangs, healthy("0.2.0"));
  render(<App api={api} />);

  fireEvent.click(screen.getByRole("button", { name: "Comprobar conexión" }));

  expect(await screen.findByText("0.2.0")).toBeTruthy();
  expect(sent[0]!.signal.aborted).toBe(true);
  expect(screen.getByRole("status").textContent).toBe("Conectado");
});

test("al quitar la pantalla se cancela la petición", () => {
  const { api, sent } = fakeApi(hangs);
  const { unmount } = render(<App api={api} />);
  expect(sent[0]!.signal.aborted).toBe(false);

  unmount();

  expect(sent[0]!.signal.aborted).toBe(true);
});
