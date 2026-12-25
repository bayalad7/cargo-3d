import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ErrorBoundary } from "../src/ErrorBoundary.tsx";

// React escribe en la consola cada error que atrapa una barrera; aquí es lo esperado.
beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function Plan({ broken }: { broken: boolean }) {
  if (broken) throw new Error("no se puede dibujar");
  return <p>plan</p>;
}
const page = (broken: boolean, resetKey: number) => (
  <>
    <input aria-label="captura" />
    <ErrorBoundary resetKey={resetKey} fallback={<p>falló</p>}>
      <Plan broken={broken} />
    </ErrorBoundary>
  </>
);

test("una falla al dibujar no se lleva lo demás, y con otro plan se vuelve a intentar", () => {
  const { rerender } = render(page(false, 1));
  const capture = screen.getByLabelText<HTMLInputElement>("captura");
  capture.value = "mis piezas";

  rerender(page(true, 2));
  expect(screen.getByText("falló")).toBeTruthy();
  expect(screen.getByLabelText<HTMLInputElement>("captura")).toBe(capture);
  expect(capture.value).toBe("mis piezas");

  // Sin plan nuevo no se intenta otra vez: fallaría igual.
  rerender(page(false, 2));
  expect(screen.getByText("falló")).toBeTruthy();

  rerender(page(false, 3));
  expect(screen.getByText("plan")).toBeTruthy();
});
