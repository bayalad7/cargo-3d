import type { EngineInput, LoadPlan } from "@cargo-3d/types";
import { act, cleanup, render, screen } from "@testing-library/react";
import { Suspense } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ErrorBoundary } from "../src/ErrorBoundary.tsx";
import { list, readJson, readText } from "./repo.ts";

const input = readJson<EngineInput>("contracts/examples/maritime/dry/20dv-heavy/input.json");
const plan = readJson<LoadPlan>("contracts/examples/maritime/dry/20dv-heavy/output.json");

// El módulo recuerda la descarga: cada prueba empieza con uno nuevo.
beforeEach(() => void vi.resetModules());
afterEach(() => {
  cleanup();
  vi.doUnmock("@cargo-3d/viewer-3d");
  vi.restoreAllMocks();
});

test("mientras el visor se descarga lo dice, y después lo dibuja", async () => {
  let arrive = () => {};
  let requested = false;
  vi.doMock("@cargo-3d/viewer-3d", async () => {
    requested = true;
    await new Promise<void>((resolve) => (arrive = resolve));
    return { LoadPlanViewer: () => <p>dibujo</p> };
  });
  const { PlanViewer } = await import("../src/viewer.tsx");
  // act con await: deja que React termine de esperar la promesa que lee `use`.
  await act(async () =>
    render(
      <Suspense fallback="cargando">
        <PlanViewer input={input} plan={plan} />
      </Suspense>,
    ),
  );
  expect(screen.getByText("cargando")).toBeTruthy();

  await vi.waitFor(() => expect(requested).toBe(true));
  await act(async () => arrive());
  expect(await screen.findByText("dibujo")).toBeTruthy();
});

test("si la descarga falla se avisa, y el siguiente cálculo la intenta de nuevo", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  let attempts = 0;
  vi.doMock("@cargo-3d/viewer-3d", () => {
    attempts++;
    if (attempts === 1) throw new TypeError("se cortó la red");
    return { LoadPlanViewer: () => <p>dibujo</p> };
  });
  const { PlanViewer, loadViewer } = await import("../src/viewer.tsx");
  const show = (resetKey: number) => (
    <ErrorBoundary resetKey={resetKey} fallback="no se pudo">
      <Suspense fallback="cargando">
        <PlanViewer input={input} plan={plan} />
      </Suspense>
    </ErrorBoundary>
  );
  // act con await: deja que React termine de esperar la promesa que lee `use`.
  const { rerender } = await act(async () => render(show(1)));

  expect(await screen.findByText("no se pudo")).toBeTruthy();
  expect(attempts).toBe(1);

  await loadViewer(); // lo que hace «Calcular plan»
  await act(async () => rerender(show(2)));
  expect(await screen.findByText("dibujo")).toBeTruthy();
  expect(attempts).toBe(2);
});

test("solo viewer.tsx importa el visor completo: otro import lo regresaría al archivo principal", () => {
  const importers = list("apps/web/src").filter((file) => /["']@cargo-3d\/viewer-3d["']/.test(readText(`apps/web/src/${file}`)));

  expect(importers).toEqual(["viewer.tsx"]);
});
