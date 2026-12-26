import type { EngineInput, LoadPlan } from "@cargo-3d/types";

/** Una carga con su plan. */
export interface Example {
  name: string;
  input: EngineInput;
  plan: LoadPlan;
}

/** Los archivos de `contracts/examples/`, sin los inválidos. Vite los incluye al compilar. */
const inputs = import.meta.glob<EngineInput>("../../../contracts/examples/{maritime,road}/**/input.json", {
  eager: true,
  import: "default",
});
const plans = import.meta.glob<LoadPlan>("../../../contracts/examples/{maritime,road}/**/output.json", {
  eager: true,
  import: "default",
});

/** Los ejemplos del contrato, por nombre: `maritime/dry/20dv-heavy`. */
export const contractExamples: Example[] = Object.entries(inputs).flatMap(([path, input]) => {
  const plan = plans[path.replace("input.json", "output.json")];
  const name = path.replace("../../../contracts/examples/", "").replace("/input.json", "");
  return plan === undefined ? [] : [{ name, input, plan }];
});

/**
 * Una carga inventada de 2 000 cajas, el tope de la API, para revisar que el visor siga fluido. No la calculó el motor:
 * son 10 tipos acomodados en una cuadrícula.
 */
export function heavyExample(): Example {
  const [columns, rows, layers] = [50, 8, 5];
  const count = columns * rows * layers;
  const types = 10;
  const size = { lengthMm: 300, widthMm: 280, heightMm: 400 };
  return {
    name: "2 000 cajas (inventada)",
    input: {
      schemaVersion: "0.3.0",
      container: {
        id: "caja-53",
        description: "Caja seca de 53'",
        sections: [{ id: "main", xMm: 0, yMm: 0, zMm: 0, lengthMm: 16000, widthMm: 2500, heightMm: 2700 }],
        maxPayloadKg: 20000,
      },
      items: Array.from({ length: types }, (_, index) => ({
        id: `tipo-${index + 1}`,
        ...size,
        weightKg: 5 + index,
        quantity: count / types,
      })),
    },
    plan: {
      schemaVersion: "0.3.0",
      containerId: "caja-53",
      placements: Array.from({ length: count }, (_, index) => ({
        itemId: `tipo-${(index % types) + 1}`,
        instance: Math.floor(index / types),
        sectionId: "main",
        xMm: (index % columns) * size.lengthMm,
        yMm: Math.floor(index / (columns * rows)) * size.heightMm,
        zMm: (Math.floor(index / columns) % rows) * size.widthMm,
        dxMm: size.lengthMm,
        dyMm: size.heightMm,
        dzMm: size.widthMm,
        orientation: "LWH" as const,
      })),
      unplaced: [],
      metrics: {
        placedCount: count,
        unplacedCount: 0,
        outOfGaugeCount: 0,
        loadedWeightKg: 19000,
        loadedVolumeMm3: count * 300 * 280 * 400,
        volumeUtilization: 0.6222,
        weightUtilization: 0.95,
      },
    },
  };
}
