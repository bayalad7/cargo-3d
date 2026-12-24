import { useMemo } from "react";
import { Material, Vector3, type ArrowHelper } from "three";
import { Edges } from "./Edges.tsx";
import { Pieces, type PiecesProps } from "./Pieces.tsx";
import type { PlanSceneData } from "./scene.ts";
import type { SceneColors } from "./useThemeColors.ts";

/** Largo de las flechas de los ejes, en metros. */
export const AXIS_LENGTH = 1.5;

const ORIGIN = new Vector3(0, 0, 0);
const AXES = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)];

/** Dibuja la flecha encima de todo: el origen está en una esquina, y casi siempre hay una pieza que la taparía. */
function drawOnTop(arrow: ArrowHelper | null) {
  if (arrow === null) return;
  for (const part of [arrow.line, arrow.cone]) {
    part.renderOrder = 1;
    if (part.material instanceof Material) part.material.depthTest = false;
  }
}

/** Propiedades de `PlanScene`. */
export interface PlanSceneProps extends Pick<PiecesProps, "highlighted" | "onHover"> {
  scene: PlanSceneData;
  colors: SceneColors;
  /** Dibuja los tres ejes desde el origen. */
  showAxes: boolean;
}

/** Lo que se ve: luces, equipo, puerta, piezas y ejes. Va dentro de un `<Canvas>`. */
export function PlanScene({ scene, colors, showAxes, highlighted, onHover }: PlanSceneProps) {
  const doors = useMemo(() => (scene.door === null ? [] : [scene.door]), [scene.door]);

  return (
    <>
      {/*
        La luz ambiental llega igual a todas las caras; la direccional, más a la de arriba que a los costados, y por eso se
        distinguen. Three.js divide la luz entre π: con esa cuenta, la cara de arriba queda casi del color del token.
      */}
      <ambientLight intensity={Math.PI * 0.62} />
      <directionalLight intensity={Math.PI * 0.42} position={[4, 10, 6]} />

      <Edges name="equipment" boxes={scene.sections} color={colors.equipment} />
      {doors.length > 0 && <Edges name="door" boxes={doors} color={colors.accentLine} />}
      <Pieces pieces={scene.pieces} colors={colors} highlighted={highlighted} onHover={onHover} />

      {showAxes &&
        AXES.map((direction, index) => (
          <arrowHelper
            key={`${index}-${colors.accentLine}`}
            ref={drawOnTop}
            args={[direction, ORIGIN, AXIS_LENGTH, colors.accentLine, 0.25, 0.14]}
          />
        ))}
    </>
  );
}
