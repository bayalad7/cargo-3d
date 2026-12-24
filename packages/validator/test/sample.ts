import type { CargoItem, EngineInput, LoadPlan, Metrics, Placement } from "@cargo-3d/types";

/**
 * Entrada y plan correctos, chicos para poder comprobarlos a mano. Cada prueba parte de aquí y rompe una cosa.
 *
 * Tramo de 1 000 × 1 000 × 1 000 mm, máximo 100 kg:
 *
 * - `base` (500 × 400 × 300, 20 kg, dos unidades): en el piso, una junto a otra sobre x;
 * - `top` (500 × 400 × 200, 10 kg): encima de la primera `base`;
 * - `heavy` (100 × 100 × 100, 60 kg): sin colocar, porque ya van 50 kg.
 */
export function sampleInput(): EngineInput {
  return {
    schemaVersion: "0.2.0",
    container: {
      id: "c-1",
      maxPayloadKg: 100,
      sections: [{ id: "main", xMm: 0, yMm: 0, zMm: 0, lengthMm: 1000, widthMm: 1000, heightMm: 1000 }],
    },
    items: [item("base", 500, 400, 300, 20, 2), item("top", 500, 400, 200, 10, 1), item("heavy", 100, 100, 100, 60, 1)],
  };
}

/** El plan correcto para `sampleInput`. Regresa una copia nueva cada vez, para poder romperla sin afectar otras pruebas. */
export function samplePlan(): LoadPlan {
  return {
    schemaVersion: "0.2.0",
    containerId: "c-1",
    placements: [
      placement("base", 0, [0, 0, 0], [500, 300, 400]),
      placement("base", 1, [500, 0, 0], [500, 300, 400]),
      placement("top", 0, [0, 300, 0], [500, 200, 400]),
    ],
    unplaced: [{ itemId: "heavy", quantity: 1, reason: "WEIGHT_LIMIT_REACHED" }],
    metrics: {
      placedCount: 3,
      unplacedCount: 1,
      outOfGaugeCount: 0,
      loadedWeightKg: 50,
      loadedVolumeMm3: 160_000_000, // 60 + 60 + 40 millones
      volumeUtilization: 0.16,
      weightUtilization: 0.5,
    },
  };
}

/** Pieza con las seis orientaciones permitidas. Las medidas van en el orden largo, ancho, alto. */
export function item(
  id: string,
  lengthMm: number,
  widthMm: number,
  heightMm: number,
  weightKg: number,
  quantity: number,
): CargoItem {
  return { id, lengthMm, widthMm, heightMm, weightKg, quantity };
}

/** Colocación «como viene». La posición y las medidas van en el orden x, y, z. */
export function placement(
  itemId: string,
  instance: number,
  [xMm, yMm, zMm]: [number, number, number],
  [dxMm, dyMm, dzMm]: [number, number, number],
): Placement {
  return { itemId, instance, sectionId: "main", xMm, yMm, zMm, dxMm, dyMm, dzMm, orientation: "LWH" };
}

/** Cambia algunas métricas, para que una carga distinta no agregue un problema de métricas. */
export function setMetrics(plan: LoadPlan, changes: Partial<Metrics>): void {
  Object.assign(plan.metrics, changes);
}
