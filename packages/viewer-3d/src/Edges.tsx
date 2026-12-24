import { useLayoutEffect, useMemo, useRef } from "react";
import type { BufferGeometry } from "three";
import { edgePositions, type SceneBox } from "./scene.ts";

/** Las aristas de una lista de cajas, en un solo objeto de líneas. */
export function Edges({ boxes, color, name }: { boxes: readonly SceneBox[]; color: string; name: string }) {
  const geometry = useRef<BufferGeometry>(null);
  const positions = useMemo(() => edgePositions(boxes), [boxes]);

  // Three.js guarda la esfera que encierra a las líneas y no las dibuja si queda fuera de la vista. Al cambiar de plan hay
  // que recalcularla: con la del plan anterior, las líneas nuevas desaparecían al acercarse.
  useLayoutEffect(() => geometry.current?.computeBoundingSphere(), [positions]);

  return (
    // El tamaño de un buffer no puede cambiar: con otra cantidad de líneas, `key` hace que React cree otro objeto.
    <lineSegments name={name} key={positions.length}>
      <bufferGeometry ref={geometry}>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <lineBasicMaterial color={color} />
    </lineSegments>
  );
}
