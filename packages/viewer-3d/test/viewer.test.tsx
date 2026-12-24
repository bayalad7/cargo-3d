import { act, cleanup, render, renderHook, screen } from "@testing-library/react";
import { create } from "@react-three/test-renderer";
import { Color, Matrix4, Vector3, type InstancedMesh, type LineSegments } from "three";
import { useThree } from "@react-three/fiber";
import { useLayoutEffect } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { contractExamples } from "../example/examples.ts";
import { formatInteger, formatKg } from "../src/format.ts";
import { LoadPlanViewer } from "../src/index.ts";
import { PieceLabel } from "../src/PieceLabel.tsx";
import { PlanScene } from "../src/PlanScene.tsx";
import { SceneLabels } from "../src/SceneLabels.tsx";
import { buildScene } from "../src/scene.ts";
import { useThemeColors, type SceneColors } from "../src/useThemeColors.ts";

afterEach(cleanup);

const colors: SceneColors = {
  pieces: ["#000001", "#000002", "#000003", "#000004", "#000005", "#000006", "#000007", "#000008"],
  highlight: "#ffff00",
  edge: "#111111",
  equipment: "#222222",
  accentLine: "#333333",
};
const { input, plan } = contractExamples.find(({ name }) => name === "maritime/dry/20dv-heavy")!;

/** Dibuja la escena sin navegador ni tarjeta gráfica. */
async function renderScene(example = { input, plan }, highlightedIndex: number | null = null) {
  const onHover = vi.fn();
  const scene = buildScene(example.input, example.plan);
  const highlighted = highlightedIndex === null ? null : scene.pieces[highlightedIndex]!;
  const renderer = await create(
    <PlanScene scene={scene} colors={colors} showAxes={false} highlighted={highlighted} onHover={onHover} />,
  );
  const pieces = renderer.scene.findAll((node) => node.instance.name === "pieces")[0];
  return { renderer, pieces, onHover, scene };
}
const colorAt = (mesh: InstancedMesh, index: number) => {
  const color = new Color();
  mesh.getColorAt(index, color);
  return `#${color.getHexString()}`;
};

describe("la escena", () => {
  test.each(contractExamples.map((example) => [example.name, example] as const))(
    "dibuja todas las piezas de %s en su lugar",
    async (_, example) => {
      const { renderer, pieces, scene } = await renderScene(example);
      const mesh = pieces!.instance as InstancedMesh;

      expect(mesh.count).toBe(example.plan.placements.length);
      const matrix = new Matrix4();
      example.plan.placements.forEach((placement, index) => {
        mesh.getMatrixAt(index, matrix);
        const center = new Vector3().setFromMatrixPosition(matrix);
        const size = new Vector3().setFromMatrixScale(matrix);
        expect((center.x - size.x / 2) * 1000).toBeCloseTo(placement.xMm, 1);
        expect((center.y - size.y / 2) * 1000).toBeCloseTo(placement.yMm, 1);
        expect((center.z - size.z / 2) * 1000).toBeCloseTo(placement.zMm, 1);
        expect(size.y * 1000).toBeCloseTo(placement.dyMm, 1);
        expect(colorAt(mesh, index)).toBe(colors.pieces[scene.pieces[index]!.colorIndex]);
      });
      await renderer.unmount();
    },
  );

  test("un plan vacío dibuja el equipo y ninguna pieza", async () => {
    const { renderer, pieces } = await renderScene({ input, plan: { ...plan, placements: [] } });

    expect(pieces).toBeUndefined();
    expect(renderer.scene.findAll((node) => node.instance.name === "equipment")).toHaveLength(1);
  });

  test("al cambiar de plan, las líneas ocupan el lugar del equipo nuevo", async () => {
    // Los dos equipos tienen un tramo: la misma cantidad de líneas, en otro lugar.
    const longer = contractExamples.find(({ name }) => name === "road/dry-van/53dv-contract-coverage")!;
    const { renderer } = await renderScene();
    const equipment = () => renderer.scene.findAll((node) => node.instance.name === "equipment")[0]!.instance as LineSegments;
    // Es lo que hace Three.js al dibujar por primera vez: guarda la esfera y ya no la recalcula.
    equipment().geometry.computeBoundingSphere();

    const scene = buildScene(longer.input, longer.plan);
    await renderer.update(
      <PlanScene scene={scene} colors={colors} showAxes={false} highlighted={null} onHover={() => {}} />,
    );

    expect(equipment().geometry.boundingSphere!.center.x).toBeCloseTo(scene.sections[0]!.center[0], 4);
  });

  test("al pasar por una pieza avisa cuál es, y al salir avisa que ninguna", async () => {
    const { renderer, pieces, onHover, scene } = await renderScene();
    const pointer = { nativeEvent: { buttons: 0, clientX: 40, clientY: 50 }, stopPropagation: () => {} };

    await renderer.fireEvent(pieces!, "pointerMove", { ...pointer, instanceId: 2 });
    expect(onHover).toHaveBeenLastCalledWith({ piece: scene.pieces[2], clientX: 40, clientY: 50 });

    await renderer.fireEvent(pieces!, "pointerOut", pointer);
    expect(onHover).toHaveBeenLastCalledWith(null);
  });

  test("al girar la vista arrastrando no se muestra la etiqueta", async () => {
    const { renderer, pieces, onHover } = await renderScene();

    await renderer.fireEvent(pieces!, "pointerMove", { instanceId: 2, nativeEvent: { buttons: 1 }, stopPropagation: () => {} });

    expect(onHover).toHaveBeenLastCalledWith(null);
  });

  test("solo la pieza señalada cambia de color", async () => {
    const { pieces } = await renderScene({ input, plan }, 1);
    const mesh = pieces!.instance as InstancedMesh;

    expect([0, 1, 2, 3].map((index) => colorAt(mesh, index))).toEqual(["#000001", "#ffff00", "#000001", "#000001"]);
  });
});

test("los textos de la escena quedan en su lugar desde el primer cuadro, aunque la cámara se acabe de mover", async () => {
  function MoveCamera() {
    const camera = useThree((state) => state.camera);
    useLayoutEffect(() => {
      camera.position.set(100, 0, 5);
      camera.rotation.set(0, 0, 0);
    }, [camera]);
    return null;
  }
  const layer = document.createElement("div");
  layer.innerHTML = "<span>frente a la cámara</span><span>detrás</span>";
  const labels = [
    { text: "frente a la cámara", position: [100, 0, 0] as const },
    { text: "detrás", position: [100, 0, 10] as const },
  ];

  const renderer = await create(
    <>
      <MoveCamera />
      <SceneLabels labels={labels} container={{ current: layer }} />
    </>,
    { width: 800, height: 600, frameloop: "never" },
  );
  await renderer.advanceFrames(1, 0.016);

  const [front, behind] = [...layer.children] as [HTMLElement, HTMLElement];
  expect(front.style.visibility).toBe("visible");
  expect(front.style.transform).toContain("translate(400px, 300px)");
  expect(behind.style.visibility).toBe("hidden");
});

// Firefox no aplica la hoja de estilos hasta que responden las fuentes que importa: la primera lectura salía negra.
test.each(["load", "error"])("vuelve a leer los colores cuando una hoja de estilos termina con «%s»", (eventName) => {
  let color = "rgb(0, 0, 0)";
  vi.stubGlobal("matchMedia", () => ({ addEventListener: () => {}, removeEventListener: () => {} }));
  vi.stubGlobal("getComputedStyle", () => ({ color }));
  const sheet = document.head.appendChild(document.createElement("style"));
  try {
    const container = { current: document.body };
    const { result } = renderHook(() => useThemeColors(container));
    expect(result.current?.pieces[0]).toBe("rgb(0, 0, 0)");

    color = "rgb(63, 139, 188)";
    act(() => void sheet.dispatchEvent(new Event(eventName)));

    expect(result.current?.pieces[0]).toBe("rgb(63, 139, 188)");
  } finally {
    sheet.remove();
    vi.unstubAllGlobals();
  }
});

describe("la etiqueta", () => {
  test("dice el id, la unidad, el peso y las medidas", () => {
    render(<PieceLabel piece={buildScene(input, plan).pieces[3]!} />);

    expect(screen.getByText(/pieza-A/).textContent).toBe("pieza-A · unidad 4 de 5");
    // getByText convierte el espacio que no se parte en uno normal; textContent, no.
    expect(screen.getByText("7 000 kg").textContent).toBe(formatKg(7000));
    expect(document.body.textContent).toContain(`${formatInteger(1400)} × ${formatInteger(1100)} × ${formatInteger(1000)} mm`);
  });
});

test.each([
  [0, "0"],
  [999, "999"],
  [1000, "1\u00a0000"],
  [24310, "24\u00a0310"],
  [1234567, "1\u00a0234\u00a0567"],
])("separa los miles de %i con un espacio que no se parte", (value, expected) => {
  expect(formatInteger(value)).toBe(expected);
});

test("sin WebGL avisa, en lugar de tirar la página", () => {
  // jsdom no dibuja en 3D: es el mismo caso que un navegador con WebGL desactivado.
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  vi.stubGlobal("matchMedia", () => ({ addEventListener: () => {}, removeEventListener: () => {} }));

  render(<LoadPlanViewer input={input} plan={plan} />);

  expect(screen.getByText(/no puede mostrar la vista 3D/)).toBeTruthy();
});
