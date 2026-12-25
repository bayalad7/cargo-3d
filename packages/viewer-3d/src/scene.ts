import type { EngineInput, LoadPlan } from "@cargo-3d/types";

/**
 * Los cálculos del visor, sin nada de Three.js ni de React: de la entrada y el plan del motor a cajas en metros.
 *
 * **Por qué separado:** aquí se decide dónde queda cada pieza, y así se prueba con números, sin dibujar.
 *
 * Los ejes son los del contrato y los de Three.js a la vez (`x` hacia la puerta, `y` hacia arriba, `z` hacia la derecha):
 * solo cambia la escala. Ver docs/src/conceptos/sistema-coordenadas.md
 */

/** Tres números en el orden x, y, z. */
export type Vec3 = readonly [x: number, y: number, z: number];

/** Una caja alineada a los ejes, en metros. */
export interface SceneBox {
  /** El centro, no la esquina: Three.js dibuja las cajas centradas. */
  center: Vec3;
  /** Medidas sobre x, y, z. */
  size: Vec3;
}

/** Una unidad colocada, lista para dibujarse y para su etiqueta. */
export interface ScenePiece extends SceneBox {
  itemId: string;
  /** Qué unidad es, empezando en 1 (el contrato empieza en 0). */
  unit: number;
  /** Cuántas unidades de esta pieza pidió la entrada. `null` si la entrada no tiene la pieza. */
  quantity: number | null;
  description: string | null;
  /** Peso de una unidad. `null` si la entrada no tiene la pieza. */
  weightKg: number | null;
  /** Medidas ya girada, en milímetros, sobre x, z, y: largo, ancho y alto como se ven en el equipo. */
  sizeMm: { length: number; width: number; height: number };
  /** Posición del tipo de pieza en la paleta, de 0 a `PIECE_COLOR_COUNT` − 1. */
  colorIndex: number;
  outOfGauge: boolean;
}

/** Todo lo que se dibuja. */
export interface PlanSceneData {
  sections: SceneBox[];
  /** Hueco de la puerta, sin grosor sobre x. `null` en un equipo abierto. */
  door: SceneBox | null;
  pieces: ScenePiece[];
  /** La caja que encierra al equipo y a las piezas, incluidas las que sobresalen. Encuadra la cámara. */
  bounds: SceneBox;
}

/** Cuántos colores de pieza tiene el sistema de diseño (`--piece-1` a `--piece-8`). */
export const PIECE_COLOR_COUNT = 8;

/**
 * El color de un tipo de pieza en CSS, para una lista junto al visor: `var(--piece-3)`.
 *
 * @param index Posición de la pieza en `input.items`.
 */
export function pieceColor(index: number): string {
  return `var(--piece-${(index % PIECE_COLOR_COUNT) + 1})`;
}

const MM_PER_METER = 1000;

/** De esquina mínima y medidas en milímetros a centro y medidas en metros. */
function toBox(min: Vec3, size: Vec3): SceneBox {
  const center = (axis: 0 | 1 | 2) => (min[axis] + size[axis] / 2) / MM_PER_METER;
  return {
    center: [center(0), center(1), center(2)],
    size: [size[0] / MM_PER_METER, size[1] / MM_PER_METER, size[2] / MM_PER_METER],
  };
}

/** La caja más chica que encierra a todas. */
function enclose(boxes: readonly SceneBox[]): SceneBox {
  const axis = (i: 0 | 1 | 2) => {
    const min = Math.min(...boxes.map((box) => box.center[i] - box.size[i] / 2));
    const max = Math.max(...boxes.map((box) => box.center[i] + box.size[i] / 2));
    return { center: (min + max) / 2, size: max - min };
  };
  const [x, y, z] = [axis(0), axis(1), axis(2)];
  return { center: [x.center, y.center, z.center], size: [x.size, y.size, z.size] };
}

/**
 * Prepara la escena de un plan.
 *
 * **Cómo funciona:** el plan dice dónde quedó cada unidad; las medidas del equipo, el peso y la descripción solo están en
 * la entrada, y por eso hacen falta los dos. El color sale de la posición de la pieza en la entrada, así que un tipo
 * conserva su color aunque se calcule otro plan con la misma carga.
 */
export function buildScene(input: EngineInput, plan: LoadPlan): PlanSceneData {
  const items = new Map(input.items.map((item, index) => [item.id, { item, index }]));

  const sections = input.container.sections.map((section) =>
    toBox([section.xMm, section.yMm, section.zMm], [section.lengthMm, section.heightMm, section.widthMm]),
  );

  const pieces = plan.placements.map((placement): ScenePiece => {
    const found = items.get(placement.itemId);
    return {
      ...toBox([placement.xMm, placement.yMm, placement.zMm], [placement.dxMm, placement.dyMm, placement.dzMm]),
      itemId: placement.itemId,
      unit: placement.instance + 1,
      quantity: found?.item.quantity ?? null,
      description: found?.item.description ?? null,
      weightKg: found?.item.weightKg ?? null,
      sizeMm: { length: placement.dxMm, width: placement.dzMm, height: placement.dyMm },
      colorIndex: (found?.index ?? 0) % PIECE_COLOR_COUNT,
      outOfGauge: placement.outOfGauge === true,
    };
  });

  return { sections, door: buildDoor(input), pieces, bounds: enclose([...sections, ...pieces]) };
}

/**
 * El hueco de la puerta: en el extremo de `x` máxima, sobre el piso y centrado a lo ancho.
 *
 * El contrato solo da su ancho y su alto. Si es más grande que el interior (pasa en los refrigerados), se dibuja recortado
 * a la pared, porque ahí no limita.
 */
function buildDoor(input: EngineInput): SceneBox | null {
  const { door, sections } = input.container;
  if (door === undefined) return null;
  const last = sections.reduce((a, b) => (b.xMm + b.lengthMm > a.xMm + a.lengthMm ? b : a));
  const width = Math.min(door.widthMm, last.widthMm);
  const height = Math.min(door.heightMm, last.heightMm);
  return toBox([last.xMm + last.lengthMm, last.yMm, last.zMm + (last.widthMm - width) / 2], [0, height, width]);
}

/**
 * Las 12 aristas de cada caja como parejas de puntos, en una sola lista de números: x, y, z, x, y, z…
 *
 * **Por qué así:** Three.js dibuja de una vez todas las líneas que vengan en la misma lista. Con un objeto por caja serían
 * miles de órdenes a la tarjeta gráfica.
 */
export function edgePositions(boxes: readonly SceneBox[]): Float32Array {
  const positions = new Float32Array(boxes.length * 12 * 2 * 3);
  let offset = 0;
  for (const { center, size } of boxes) {
    for (const along of [0, 1, 2] as const) {
      const [u, v] = [(along + 1) % 3, (along + 2) % 3] as [0 | 1 | 2, 0 | 1 | 2];
      // Las 4 aristas paralelas a este eje: una por cada combinación de lados de los otros dos.
      for (const [su, sv] of [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const) {
        for (const end of [-1, 1]) {
          const point = [0, 0, 0];
          point[along] = center[along] + (end * size[along]) / 2;
          point[u] = center[u] + (su * size[u]) / 2;
          point[v] = center[v] + (sv * size[v]) / 2;
          positions.set(point, offset);
          offset += 3;
        }
      }
    }
  }
  return positions;
}

/** Desde dónde se mira: en general, desde arriba, o de costado (el lado de `z` máxima). */
export type ViewName = "general" | "top" | "side";

/**
 * Hacia dónde está la cámara vista desde el centro, sin normalizar.
 *
 * - `top`: `x` queda hacia la derecha y `z` hacia abajo. La `z` mínima no se nota, pero hace falta: mirando exacto hacia
 *   abajo no se sabe qué lado va arriba en la pantalla.
 * - `side`: `x` queda hacia la derecha y `y` hacia arriba. Son las dos vistas de sistema-coordenadas.md.
 */
const VIEW_DIRECTIONS: Readonly<Record<ViewName, Vec3>> = {
  general: [1, 0.9, 1.4],
  top: [0, 1, 0.0001],
  side: [0, 0, 1],
};

const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const normalize = (a: Vec3): Vec3 => {
  const length = Math.hypot(...a);
  return [a[0] / length, a[1] / length, a[2] / length];
};

/** Los ejes de la pantalla en una vista: qué dirección del equipo apunta a la derecha, arriba y hacia quien mira. */
export function viewAxes(view: ViewName): { right: Vec3; up: Vec3; toCamera: Vec3 } {
  const toCamera = normalize(VIEW_DIRECTIONS[view]);
  const right = normalize(cross([0, 1, 0], toCamera));
  return { right, up: cross(toCamera, right), toCamera };
}

/** Aire alrededor del equipo: 1 lo dejaría pegado a la orilla. */
const FRAME_MARGIN = 1.15;

/**
 * Dónde poner la cámara para que `bounds` quepa completo.
 *
 * **Cómo funciona:** una esquina cabe si su distancia al centro de la pantalla no pasa de lo que la cámara alcanza a ver a
 * esa profundidad. Se calcula la distancia que necesita cada una de las 8 esquinas y se toma la mayor.
 *
 * @param fovDegrees Ángulo vertical que abarca la cámara.
 * @param aspect Ancho entre alto del dibujo.
 */
export function frameCamera(
  bounds: SceneBox,
  view: ViewName,
  fovDegrees: number,
  aspect: number,
): { position: Vec3; target: Vec3 } {
  const { right, up, toCamera } = viewAxes(view);
  const tanVertical = Math.tan((fovDegrees * Math.PI) / 360);
  const tanHorizontal = tanVertical * aspect;

  let distance = 0;
  for (const sx of [-0.5, 0.5]) {
    for (const sy of [-0.5, 0.5]) {
      for (const sz of [-0.5, 0.5]) {
        const corner: Vec3 = [sx * bounds.size[0], sy * bounds.size[1], sz * bounds.size[2]];
        const depth = dot(corner, toCamera);
        distance = Math.max(
          distance,
          depth + (Math.abs(dot(corner, right)) * FRAME_MARGIN) / tanHorizontal,
          depth + (Math.abs(dot(corner, up)) * FRAME_MARGIN) / tanVertical,
        );
      }
    }
  }

  const [x, y, z] = bounds.center;
  return {
    position: [x + toCamera[0] * distance, y + toCamera[1] * distance, z + toCamera[2] * distance],
    target: bounds.center,
  };
}
