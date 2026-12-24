import { useThree, type ThreeEvent } from "@react-three/fiber";
import { useLayoutEffect, useRef } from "react";
import { Color, Matrix4, type InstancedMesh } from "three";
import { Edges } from "./Edges.tsx";
import type { ScenePiece } from "./scene.ts";
import type { SceneColors } from "./useThemeColors.ts";

/** Qué pieza se señala y en qué punto de la ventana está el puntero, en píxeles. */
export interface HoveredPiece {
  piece: ScenePiece;
  clientX: number;
  clientY: number;
}

/** Propiedades de `Pieces`. */
export interface PiecesProps {
  pieces: readonly ScenePiece[];
  colors: SceneColors;
  /** La pieza que se dibuja resaltada. */
  highlighted: ScenePiece | null;
  /** Se llama al pasar el puntero o tocar una pieza, y con `null` al salir. */
  onHover: (hovered: HoveredPiece | null) => void;
}

/**
 * Las piezas del plan como cajas sólidas.
 *
 * **Cómo funciona:** es una sola caja de 1 × 1 × 1 que la tarjeta gráfica repite una vez por pieza (`InstancedMesh`). Cada
 * repetición tiene su matriz, que la mueve y la estira, y su color.
 *
 * **Por qué así:** la API acepta hasta 2 000 unidades. Con un objeto por pieza habría que mandar miles de órdenes de
 * dibujo en cada cuadro; así son dos, las cajas y sus aristas (ADR-0032).
 */
export function Pieces({ pieces, colors, highlighted, onHover }: PiecesProps) {
  const mesh = useRef<InstancedMesh>(null);
  const invalidate = useThree((state) => state.invalidate);

  // useLayoutEffect y no useEffect: corre antes de que se dibuje, y nunca se ven las cajas sin acomodar.
  useLayoutEffect(() => {
    if (mesh.current === null) return;
    const matrix = new Matrix4();
    pieces.forEach(({ center, size }, index) => {
      matrix.makeScale(...size).setPosition(...center);
      mesh.current?.setMatrixAt(index, matrix);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
    // Three.js guarda la esfera que encierra a todas para saber si el puntero pasa cerca: hay que recalcularla.
    mesh.current.computeBoundingSphere();
    invalidate();
  }, [pieces, invalidate]);

  useLayoutEffect(() => {
    if (mesh.current === null) return;
    const color = new Color();
    pieces.forEach((piece, index) => {
      color.set(piece === highlighted ? colors.highlight : (colors.pieces[piece.colorIndex] ?? colors.edge));
      mesh.current?.setColorAt(index, color);
    });
    if (mesh.current.instanceColor !== null) mesh.current.instanceColor.needsUpdate = true;
    invalidate();
  }, [pieces, colors, highlighted, invalidate]);

  if (pieces.length === 0) return null;

  function report(event: ThreeEvent<PointerEvent | MouseEvent>) {
    // El rayo atraviesa todas las piezas; sin esto también avisarían las de atrás.
    event.stopPropagation();
    const piece = event.instanceId === undefined ? undefined : pieces[event.instanceId];
    if (piece === undefined) return;
    onHover({ piece, clientX: event.nativeEvent.clientX, clientY: event.nativeEvent.clientY });
  }

  return (
    <>
      <instancedMesh
        name="pieces"
        key={pieces.length}
        ref={mesh}
        args={[undefined, undefined, pieces.length]}
        // Con un botón oprimido se está girando la vista: la etiqueta estorbaría.
        onPointerMove={(event) => (event.nativeEvent.buttons ? onHover(null) : report(event))}
        onPointerOut={() => onHover(null)}
        // En una pantalla táctil no hay «pasar por encima»: se toca.
        onClick={report}
      >
        <boxGeometry />
        {/* polygonOffset aleja un poco las caras para que las aristas, que están en el mismo plano, se vean enteras. */}
        <meshLambertMaterial polygonOffset polygonOffsetFactor={1} polygonOffsetUnits={1} />
      </instancedMesh>
      <Edges name="piece-edges" boxes={pieces} color={colors.edge} />
    </>
  );
}
