import { createApiClient } from "@cargo-3d/api-client";
import type { LoadPlan } from "@cargo-3d/types";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "../src/App.tsx";
import { readJson } from "./repo.ts";

// Qué parte del resultado falla al dibujarse. `vi.hoisted` porque Vitest mueve `vi.mock` al inicio del archivo.
const broken = vi.hoisted(() => ({ part: "" }));
const failIf = vi.hoisted(() => (part: string) => {
  if (broken.part === part) throw new Error(`falla provocada: ${part}`);
});
vi.mock("@cargo-3d/viewer-3d", () => ({ LoadPlanViewer: () => (failIf("viewer"), (<p>dibujo</p>)) }));
vi.mock("@cargo-3d/viewer-3d/light", async (importOriginal) => {
  const original = await importOriginal<typeof import("@cargo-3d/viewer-3d/light")>();
  return {
    ...original,
    // Solo la usan las métricas.
    formatKg: (value: number) => (failIf("details"), original.formatKg(value)),
  };
});

// React escribe en la consola cada error que atrapa una barrera; aquí es lo esperado.
beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const plan = readJson<LoadPlan>("contracts/examples/maritime/dry/20dv-heavy/output.json");

/** Captura una pieza y calcula. El plan no corresponde a la captura, así que siempre trae la alerta del validador. */
async function calculateWith(part: string) {
  broken.part = part;
  const api = createApiClient({
    baseUrl: "http://api.test",
    fetch: async ({ url }) => Response.json(url.endsWith("/health") ? { status: "ok", engineVersion: "0.3.0" } : plan),
  });
  render(<App api={api} />);
  fireEvent.change(screen.getByLabelText("Tipo de equipo"), { target: { value: "20dv" } });
  const text = "Pieza\tLargo (mm)\tAncho (mm)\tAlto (mm)\tPeso (kg)\tCantidad\npieza-A\t1400\t1100\t1000\t7000\t5";
  fireEvent.paste(screen.getByLabelText(/Pegar desde Excel/), { clipboardData: { getData: () => text } });
  fireEvent.click(screen.getByRole("button", { name: "Calcular plan" }));
  await screen.findByText("No uses este plan para cargar");
}

const capturedPiece = () => screen.getByLabelText<HTMLInputElement>("Pieza, fila 1").value;

test("sin fallas se ven el dibujo y la lista", async () => {
  await calculateWith("");

  expect(await screen.findByText("dibujo")).toBeTruthy();
  expect(screen.getByRole("region", { name: "Piezas del plan" })).toBeTruthy();
});

test("si falla el dibujo, siguen la lista, la alerta y la captura", async () => {
  await calculateWith("viewer");

  expect(await screen.findByText(/No se pudo mostrar la vista 3D/)).toBeTruthy();
  expect(screen.getByRole("region", { name: "Piezas del plan" })).toBeTruthy();
  expect(capturedPiece()).toBe("pieza-A");
});

test("si fallan los detalles, siguen la alerta y la captura, y se puede volver a calcular", async () => {
  await calculateWith("details");

  expect(screen.getByText(/No se pudo mostrar el contenido del plan/)).toBeTruthy();
  expect(screen.getByText("No uses este plan para cargar")).toBeTruthy();
  expect(capturedPiece()).toBe("pieza-A");

  broken.part = "";
  fireEvent.click(screen.getByRole("button", { name: "Calcular plan" }));
  expect(await screen.findByText("dibujo")).toBeTruthy();
});
