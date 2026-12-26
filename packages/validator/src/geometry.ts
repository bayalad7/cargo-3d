import type { CargoItem, Orientation, Overhang, Section } from "@cargo-3d/types";

/** Medidas sobre cada eje: x = largo hacia la puerta, y = alto, z = ancho (ADR-0015). */
export interface Size {
  dx: number;
  dy: number;
  dz: number;
}

/** Caja alineada a los ejes: su esquina mínima y sus medidas, en milímetros. */
export interface Box extends Size {
  x: number;
  y: number;
  z: number;
}

/** Las seis orientaciones, que son las permitidas cuando la pieza no trae la lista. */
export const allOrientations: readonly Orientation[] = ["LWH", "WLH", "LHW", "HLW", "WHL", "HWL"];

/**
 * Medidas de una pieza ya girada.
 *
 * **Cómo funciona:** cada letra dice qué medida de la pieza queda sobre un eje, en el orden **x, z, y**
 * (la vertical al final). `HLW` = el alto sobre x, el largo sobre z y el ancho hacia arriba.
 */
export function rotatedSize(item: CargoItem, orientation: Orientation): Size {
  const { lengthMm: l, widthMm: w, heightMm: h } = item;
  switch (orientation) {
    case "LWH":
      return { dx: l, dz: w, dy: h };
    case "WLH":
      return { dx: w, dz: l, dy: h };
    case "LHW":
      return { dx: l, dz: h, dy: w };
    case "HLW":
      return { dx: h, dz: l, dy: w };
    case "WHL":
      return { dx: w, dz: h, dy: l };
    case "HWL":
      return { dx: h, dz: w, dy: l };
  }
}

/** Orientaciones permitidas de una pieza. */
export const orientationsOf = (item: CargoItem): readonly Orientation[] => item.allowedOrientations ?? allOrientations;

/** Espacio nominal de un tramo, sin margen. */
export const sectionBox = (section: Section): Box => ({
  x: section.xMm,
  y: section.yMm,
  z: section.zMm,
  dx: section.lengthMm,
  dy: section.heightMm,
  dz: section.widthMm,
});

/** Espacio de un tramo con su margen de sobredimensión: crece hacia arriba y a los lados, nunca al frente ni atrás. */
export function sectionBoxWithOverhang(section: Section): Box {
  const { topMm = 0, leftMm = 0, rightMm = 0 }: Overhang = section.overhang ?? {};
  const box = sectionBox(section);
  return { ...box, z: box.z - leftMm, dz: box.dz + leftMm + rightMm, dy: box.dy + topMm };
}

/**
 * El espacio donde puede quedar una pieza que ya girada mide `size`: el tramo nominal o, si le toca, con su margen.
 *
 * **Cómo funciona:** el margen es solo para la pieza indivisible, y cada uno en su sentido: los de los lados, si es más
 * ancha que el tramo; el de arriba, si es más alta (ADR-0036).
 */
export function spaceFor(section: Section, item: CargoItem, { dy, dz }: Size): Box {
  const nominal = sectionBox(section);
  if (!item.indivisible) return nominal;
  const wider = sectionBoxWithOverhang(section);
  return {
    ...nominal,
    ...(dz > nominal.dz ? { z: wider.z, dz: wider.dz } : {}),
    ...(dy > nominal.dy ? { dy: wider.dy } : {}),
  };
}

/** Dice si `inner` queda completa dentro de `outer`. Tocar la pared cuenta como dentro. */
export const isInside = (inner: Box, outer: Box): boolean =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.z >= outer.z &&
  inner.x + inner.dx <= outer.x + outer.dx &&
  inner.y + inner.dy <= outer.y + outer.dy &&
  inner.z + inner.dz <= outer.z + outer.dz;

/** Milímetros que comparten dos rangos; 0 si están separados o solo se tocan. */
const sharedLength = (aStart: number, aSize: number, bStart: number, bSize: number): number =>
  Math.max(0, Math.min(aStart + aSize, bStart + bSize) - Math.max(aStart, bStart));

/** Área en mm² que comparten dos cajas vistas desde arriba. */
export const sharedFootprint = (a: Box, b: Box): number =>
  sharedLength(a.x, a.dx, b.x, b.dx) * sharedLength(a.z, a.dz, b.z, b.dz);

/** Dice si dos cajas ocupan el mismo espacio. Tocarse por una cara no es encimarse. */
export const overlaps = (a: Box, b: Box): boolean =>
  sharedFootprint(a, b) > 0 && sharedLength(a.y, a.dy, b.y, b.dy) > 0;
