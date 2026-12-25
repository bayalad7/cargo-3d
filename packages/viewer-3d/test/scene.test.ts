import type { EngineInput, LoadPlan } from "@cargo-3d/types";
import { describe, expect, test } from "vitest";
import { contractExamples, type Example } from "../example/examples.ts";
import { buildScene, edgePositions, frameCamera, pieceColor, viewAxes, type SceneBox, type Vec3 } from "../src/scene.ts";

function example(name: string): Example {
  const found = contractExamples.find((candidate) => candidate.name === name);
  if (found === undefined) throw new Error(`no existe el ejemplo ${name}`);
  return found;
}

const expectVec = (actual: Vec3, expected: Vec3) => {
  expected.forEach((value, axis) => expect(actual[axis]).toBeCloseTo(value, 6));
};
/** Esquina mínima de una caja. */
const minCorner = ({ center, size }: SceneBox): Vec3 => [
  center[0] - size[0] / 2,
  center[1] - size[1] / 2,
  center[2] - size[2] / 2,
];

describe("buildScene", () => {
  test("pone cada pieza en metros y por su centro: el segundo cajón del ejemplo documentado", () => {
    const { input, plan } = example("maritime/dry/20dv-heavy");
    const { pieces, sections } = buildScene(input, plan);

    // sistema-coordenadas.md: esquina (0, 0, 1100) y medidas 1400 × 1000 × 1100 sobre x, y, z.
    expectVec(pieces[1]!.center, [0.7, 0.5, 1.65]);
    expectVec(pieces[1]!.size, [1.4, 1, 1.1]);
    // El tramo: largo sobre x, alto sobre y, ancho sobre z.
    expectVec(sections[0]!.size, [5.898, 2.393, 2.352]);
  });

  test("la etiqueta tiene el peso, la unidad contada desde 1 y las medidas ya giradas", () => {
    const { input, plan } = example("maritime/dry/20dv-heavy");

    expect(buildScene(input, plan).pieces[0]).toMatchObject({
      itemId: "pieza-A",
      unit: 1,
      quantity: 5,
      description: "Cajón de acero",
      weightKg: 7000,
      sizeMm: { length: 1400, width: 1100, height: 1000 },
    });
  });

  test("una pieza sobredimensionada con z negativa sobresale, y el encuadre la incluye", () => {
    const found = contractExamples.filter(({ plan }) => plan.placements.some((placement) => placement.zMm < 0));
    expect(found.length).toBeGreaterThan(0);
    for (const { input, plan } of found) {
      const scene = buildScene(input, plan);
      const lowest = Math.min(...plan.placements.map((placement) => placement.zMm)) / 1000;

      expect(Math.min(...scene.pieces.map((piece) => minCorner(piece)[2]))).toBeCloseTo(lowest, 6);
      expect(minCorner(scene.bounds)[2]).toBeCloseTo(lowest, 6);
      expect(scene.pieces.some((piece) => piece.outOfGauge)).toBe(true);
    }
  });

  test("un tramo que no empieza en el origen se dibuja en su lugar: open top por el techo", () => {
    const { input, plan } = example("maritime/special/20ot-roof");
    const section = input.container.sections[0]!;
    expect(section.xMm).toBeGreaterThan(0);

    expectVec(minCorner(buildScene(input, plan).sections[0]!), [
      section.xMm / 1000,
      section.yMm / 1000,
      section.zMm / 1000,
    ]);
  });

  test("la puerta queda en la x máxima, sobre el piso, centrada y sin salirse de la pared", () => {
    for (const { input, plan } of contractExamples) {
      const { door, sections } = buildScene(input, plan);
      if (input.container.door === undefined) {
        expect(door).toBeNull();
        continue;
      }
      const wall = sections[0]!;
      expect(door!.center[0]).toBeCloseTo(wall.center[0] + wall.size[0] / 2, 6);
      expect(minCorner(door!)[1]).toBeCloseTo(minCorner(wall)[1], 6);
      expect(door!.center[2]).toBeCloseTo(wall.center[2], 6);
      expect(door!.size[1]).toBeLessThanOrEqual(wall.size[1]);
      expect(door!.size[2]).toBeLessThanOrEqual(wall.size[2]);
    }
  });

  test("el color depende de la pieza y no del plan, y se repite después de 8 tipos", () => {
    const base = example("maritime/dry/20dv-heavy");
    const input: EngineInput = {
      ...base.input,
      items: Array.from({ length: 10 }, (_, index) => ({ ...base.input.items[0]!, id: `tipo-${index}` })),
    };
    const place = (ids: number[]): LoadPlan => ({
      ...base.plan,
      placements: ids.map((id) => ({ ...base.plan.placements[0]!, itemId: `tipo-${id}` })),
    });

    expect(buildScene(input, place([0, 1, 7, 8, 9])).pieces.map((piece) => piece.colorIndex)).toEqual([0, 1, 7, 0, 1]);
    // Sin las demás piezas en el plan, la 7 sigue con su color.
    expect(buildScene(input, place([7])).pieces[0]!.colorIndex).toBe(7);
  });

  test("pieceColor da el mismo color que el visor", () => {
    expect([0, 7, 8, 9].map(pieceColor)).toEqual(["var(--piece-1)", "var(--piece-8)", "var(--piece-1)", "var(--piece-2)"]);
  });

  test("un plan sin piezas dibuja solo el equipo", () => {
    const { input, plan } = example("maritime/dry/20dv-heavy");
    const scene = buildScene(input, { ...plan, placements: [] });

    expect(scene.pieces).toEqual([]);
    expect(scene.bounds).toEqual(scene.sections[0]);
  });

  test("una pieza que no está en la entrada se dibuja, sin inventarle peso", () => {
    const { input, plan } = example("maritime/dry/20dv-heavy");
    const placements = [{ ...plan.placements[0]!, itemId: "desconocida" }];

    expect(buildScene(input, { ...plan, placements }).pieces[0]).toMatchObject({ weightKg: null, quantity: null });
  });
});

describe("edgePositions", () => {
  test("da las 12 aristas de una caja, cada una con el largo de su eje", () => {
    const positions = edgePositions([{ center: [1, 2, 3], size: [2, 4, 6] }]);
    const lengths: number[] = [];
    const corners = new Set<string>();
    for (let i = 0; i < positions.length; i += 6) {
      const [a, b] = [positions.slice(i, i + 3), positions.slice(i + 3, i + 6)];
      lengths.push(Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!));
      corners.add(a.join()).add(b.join());
    }

    expect(lengths.sort()).toEqual([2, 2, 2, 2, 4, 4, 4, 4, 6, 6, 6, 6]);
    expect(corners.size).toBe(8);
    expect(corners).toContain("0,0,0");
    expect(corners).toContain("2,4,6");
  });
});

describe("vistas de sistema-coordenadas.md", () => {
  test("desde arriba: x a la derecha y z hacia abajo", () => {
    const { right, up } = viewAxes("top");
    expect(right[0]).toBeCloseTo(1, 3);
    expect(up[2]).toBeCloseTo(-1, 3);
  });

  test("de costado: x a la derecha, y hacia arriba y z sale de la hoja", () => {
    const { right, up, toCamera } = viewAxes("side");
    expectVec(right, [1, 0, 0]);
    expectVec(up, [0, 1, 0]);
    expectVec(toCamera, [0, 0, 1]);
  });

  test.each(["general", "top", "side"] as const)("en la vista %s todo el equipo cabe en pantalla", (view) => {
    const bounds: SceneBox = { center: [8, 1.3, 1.2], size: [16, 2.6, 2.4] };
    for (const aspect of [0.5, 1, 2.5]) {
      const { position, target } = frameCamera(bounds, view, 35, aspect);
      const { right, up, toCamera } = viewAxes(view);
      const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const tan = Math.tan((35 * Math.PI) / 360);
      let widest = 0;
      for (const sx of [-0.5, 0.5]) {
        for (const sy of [-0.5, 0.5]) {
          for (const sz of [-0.5, 0.5]) {
            const fromCamera: Vec3 = [
              target[0] + sx * 16 - position[0],
              target[1] + sy * 2.6 - position[1],
              target[2] + sz * 2.4 - position[2],
            ];
            const depth = -dot(fromCamera, toCamera);
            expect(depth).toBeGreaterThan(0);
            // 1 es la orilla de la pantalla.
            const x = Math.abs(dot(fromCamera, right)) / (depth * tan * aspect);
            const y = Math.abs(dot(fromCamera, up)) / (depth * tan);
            widest = Math.max(widest, x, y);
          }
        }
      }
      expect(widest).toBeLessThan(1);
      // Tampoco queda perdido a lo lejos.
      expect(widest).toBeGreaterThan(0.8);
    }
  });
});
