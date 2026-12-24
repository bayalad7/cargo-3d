import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { contractExamples } from "../example/examples.ts";
import { LoadPlanViewer } from "../src/index.ts";
import type { PlanSceneProps } from "../src/PlanScene.tsx";

/*
 * Cuándo se quita la etiqueta. jsdom no dibuja en 3D, así que la escena se cambia por un botón que señala la cuarta pieza y
 * muestra cuál está resaltada; lo demás es el componente real.
 */
vi.mock("@react-three/fiber", () => ({ Canvas: ({ children }: { children: ReactNode }) => children }));
vi.mock("../src/webgl.ts", () => ({ supportsWebGL: () => true }));
vi.mock("../src/CameraControls.tsx", () => ({ CameraControls: () => null }));
vi.mock("../src/SceneLabels.tsx", () => ({ SceneLabels: () => null }));
vi.mock("../src/PlanScene.tsx", () => ({
  AXIS_LENGTH: 1.5,
  PlanScene: ({ scene, highlighted, onHover }: PlanSceneProps) => (
    <>
      <button onClick={() => onHover({ piece: scene.pieces[3]!, clientX: 10, clientY: 10 })}>señalar</button>
      <output>{highlighted?.itemId ?? "ninguna"}</output>
    </>
  ),
}));

const find = (name: string) => contractExamples.find((example) => example.name === name)!;
const first = find("maritime/dry/20dv-heavy");
const second = find("road/dry-van/53dv-contract-coverage");

beforeEach(() => vi.stubGlobal("matchMedia", () => ({ addEventListener: () => {}, removeEventListener: () => {} })));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Dibuja el visor con la cuarta pieza señalada, como después de un toque. */
function renderHovered() {
  const view = render(<LoadPlanViewer input={first.input} plan={first.plan} />);
  fireEvent.click(screen.getByText("señalar"));
  expect(screen.getByText(/unidad 4 de 5/)).toBeTruthy();
  expect(screen.getByRole("status").textContent).toBe("pieza-A");
  return view;
}

function expectNothingHovered() {
  expect(screen.queryByText(/unidad/)).toBeNull();
  expect(screen.getByRole("status").textContent).toBe("ninguna");
}

test("al cambiar de plan se quita la etiqueta, aunque el plan nuevo tenga una pieza en la misma posición", () => {
  const { rerender } = renderHovered();
  expect(second.plan.placements.length).toBeGreaterThan(3);

  rerender(<LoadPlanViewer input={second.input} plan={second.plan} />);

  expectNothingHovered();
});

test.each(["Ver todo", "Ver desde arriba", "Ver de costado"])("«%s» quita la etiqueta", (button) => {
  renderHovered();

  fireEvent.click(screen.getByText(button));

  expectNothingHovered();
});

test("al empezar a girar se quita la etiqueta", () => {
  renderHovered();

  fireEvent.pointerDown(screen.getByRole("img"));

  expectNothingHovered();
});
