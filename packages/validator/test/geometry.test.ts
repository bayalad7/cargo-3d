import { expect, test } from "vitest";
import { allOrientations, type Box, overlaps, rotatedSize } from "../src/geometry.ts";
import { item } from "./sample.ts";

const box = (x: number, y: number, z: number, dx: number, dy: number, dz: number): Box => ({ x, y, z, dx, dy, dz });

// Medidas distintas (largo 3, ancho 2, alto 1) para que se note cualquier eje cambiado.
// Escritas a mano desde el ADR-0015: 1.ª letra sobre x, 2.ª sobre z, 3.ª sobre y.
test("cada orientación pone cada medida en su eje", () => {
  const sizes = allOrientations.map((orientation) => {
    const { dx, dy, dz } = rotatedSize(item("a", 3, 2, 1, 1, 1), orientation);
    return `${orientation}: x${dx} z${dz} y${dy}`;
  });
  expect(sizes).toEqual([
    "LWH: x3 z2 y1",
    "WLH: x2 z3 y1",
    "LHW: x3 z1 y2",
    "HLW: x1 z3 y2",
    "WHL: x2 z1 y3",
    "HWL: x1 z2 y3",
  ]);
});

test.each<[string, Box, boolean]>([
  ["la misma caja", box(0, 0, 0, 10, 10, 10), true],
  ["encimada 1 mm", box(9, 9, 9, 10, 10, 10), true],
  ["cruzada en forma de +, sin esquinas adentro", box(-5, 4, 4, 20, 2, 2), true],
  ["pegada sobre x", box(10, 0, 0, 10, 10, 10), false],
  ["pegada sobre y", box(0, 10, 0, 10, 10, 10), false],
  ["pegada sobre z", box(0, 0, 10, 10, 10, 10), false],
  ["separada", box(50, 50, 50, 10, 10, 10), false],
])("traslape: %s", (_name, other, want) => {
  const base = box(0, 0, 0, 10, 10, 10);
  expect(overlaps(base, other)).toBe(want);
  expect(overlaps(other, base)).toBe(want);
});
