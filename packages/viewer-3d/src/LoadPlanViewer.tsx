import type { EngineInput, LoadPlan } from "@cargo-3d/types";
import { Button, cx } from "@cargo-3d/ui";
import { Canvas } from "@react-three/fiber";
import { useMemo, useRef, useState } from "react";
import { CameraControls, type ViewRequest } from "./CameraControls.tsx";
import { PieceLabel } from "./PieceLabel.tsx";
import type { HoveredPiece } from "./Pieces.tsx";
import { AXIS_LENGTH, PlanScene } from "./PlanScene.tsx";
import { SceneLabels, type SceneLabel } from "./SceneLabels.tsx";
import { buildScene, type PlanSceneData, type ViewName } from "./scene.ts";
import { useThemeColors } from "./useThemeColors.ts";
import { supportsWebGL } from "./webgl.ts";

const VIEW_BUTTONS: ReadonlyArray<{ name: ViewName; text: string }> = [
  { name: "general", text: "Ver todo" },
  { name: "top", text: "Ver desde arriba" },
  { name: "side", text: "Ver de costado" },
];

/** Separación entre el puntero y la etiqueta, en píxeles. */
const LABEL_GAP = 14;

/** Propiedades de `LoadPlanViewer`. */
export interface LoadPlanViewerProps {
  /** La carga que se mandó al motor: de aquí salen las medidas del equipo y el peso de las piezas. */
  input: EngineInput;
  /** El plan que respondió el motor para esa misma entrada. */
  plan: LoadPlan;
  /** Dibuja los ejes `x`, `y` y `z` desde el origen. Sirve para revisar coordenadas. */
  showAxes?: boolean;
  className?: string;
}

/** Los textos fijos de la escena: dónde está la puerta y, si se piden, el nombre de cada eje. */
function sceneLabels(scene: PlanSceneData, showAxes: boolean): SceneLabel[] {
  const labels: SceneLabel[] = [];
  if (scene.door !== null) {
    const [x, y, z] = scene.door.center;
    labels.push({ text: "Puerta", position: [x, y + scene.door.size[1] / 2, z] });
  }
  if (showAxes) {
    const end = AXIS_LENGTH + 0.2;
    labels.push({ text: "x", position: [end, 0, 0] });
    labels.push({ text: "y", position: [0, end, 0] });
    labels.push({ text: "z", position: [0, 0, end] });
  }
  return labels;
}

/**
 * Dibuja un plan de carga en 3D. Llena el elemento que lo contiene, que debe tener alto.
 *
 * ```tsx
 * <div className="h-96">
 *   <LoadPlanViewer input={input} plan={plan} />
 * </div>
 * ```
 *
 * **Cómo funciona:** `buildScene` convierte la entrada y el plan en cajas; `<Canvas>` es la escena de Three.js, y la
 * etiqueta y los botones son HTML encima de ella. Solo se dibuja cuando algo cambia (`frameloop="demand"`), para no gastar
 * batería con una escena quieta.
 *
 * **Por qué así:** solo muestra. No llama a la API ni revisa el plan; si las piezas se enciman, las dibuja encimadas.
 */
export function LoadPlanViewer({ input, plan, showAxes = false, className }: LoadPlanViewerProps) {
  const container = useRef<HTMLDivElement>(null);
  const labelLayer = useRef<HTMLDivElement>(null);
  const colors = useThemeColors(container);
  const scene = useMemo(() => buildScene(input, plan), [input, plan]);
  const labels = useMemo(() => sceneLabels(scene, showAxes), [scene, showAxes]);
  const [view, setView] = useState<ViewRequest>({ name: "general" });
  const [hovered, setHovered] = useState<HoveredPiece | null>(null);
  // Al cambiar de plan, la pieza señalada es de la escena anterior: entonces no hay etiqueta ni resaltado.
  const current = hovered !== null && scene.pieces.includes(hovered.piece) ? hovered : null;

  const equipment = input.container.description ?? input.container.id;
  const summary = `Vista 3D de ${equipment}: ${plan.metrics.placedCount} piezas colocadas y ${plan.metrics.unplacedCount} sin colocar`;

  return (
    <div ref={container} className={cx("relative h-full w-full overflow-hidden bg-canvas", className)}>
      {!supportsWebGL() ? (
        <p className="p-4">Este navegador no puede mostrar la vista 3D. Activa WebGL o prueba con otro navegador.</p>
      ) : (
        <>
          {/*
            Al empezar a girar se quita la etiqueta, que se quedaría lejos de su pieza: en una pantalla táctil no hay puntero
            que salga. Si solo fue un toque, el clic que sigue la vuelve a poner.
          */}
          <div role="img" aria-label={summary} className="absolute inset-0" onPointerDown={() => setHovered(null)}>
            {colors !== null && (
              // flat: sin la corrección de tono de Three.js, que cambiaría los colores del sistema de diseño.
              <Canvas flat frameloop="demand" camera={{ fov: 35, near: 0.05, far: 500 }} onPointerMissed={() => setHovered(null)}>
                <PlanScene
                  scene={scene}
                  colors={colors}
                  showAxes={showAxes}
                  highlighted={current?.piece ?? null}
                  onHover={setHovered}
                />
                <CameraControls bounds={scene.bounds} view={view} />
                <SceneLabels labels={labels} container={labelLayer} />
              </Canvas>
            )}
          </div>

          <div ref={labelLayer} aria-hidden className="pointer-events-none absolute inset-0">
            {labels.map(({ text }) => (
              <span key={text} className="absolute top-0 left-0 rounded-sm bg-card px-1 text-small text-ink">
                {text}
              </span>
            ))}
          </div>

          <div role="group" aria-label="Vistas" className="absolute top-3 left-3 flex flex-wrap gap-2">
            {VIEW_BUTTONS.map(({ name, text }) => (
              <Button
                key={name}
                size="sm"
                onClick={() => {
                  setView({ name });
                  setHovered(null);
                }}
              >
                {text}
              </Button>
            ))}
          </div>

          {current !== null && (
            <div className="pointer-events-none absolute" style={labelPosition(current, container.current)}>
              <PieceLabel piece={current.piece} />
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** Junto al puntero, hacia el lado donde hay más espacio, para que la etiqueta no se salga del visor. */
function labelPosition({ clientX, clientY }: HoveredPiece, container: HTMLElement | null) {
  if (container === null) return {};
  const box = container.getBoundingClientRect();
  const [x, y] = [clientX - box.left, clientY - box.top];
  return {
    ...(x < box.width / 2 ? { left: x + LABEL_GAP } : { right: box.width - x + LABEL_GAP }),
    ...(y < box.height / 2 ? { top: y + LABEL_GAP } : { bottom: box.height - y + LABEL_GAP }),
  };
}
