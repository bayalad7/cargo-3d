import { useFrame } from "@react-three/fiber";
import { useMemo, type RefObject } from "react";
import { Vector3 } from "three";
import type { Vec3 } from "./scene.ts";

/** Un texto que sigue a un punto de la escena. */
export interface SceneLabel {
  text: string;
  position: Vec3;
}

/**
 * Coloca cada texto encima de su punto en cada cuadro. Va dentro del `<Canvas>`; los textos, fuera.
 *
 * **Por qué así:** el texto es HTML normal, nítido y con la tipografía del sistema. Se mueve cambiando su estilo directo y
 * no con estado de React, porque girar la vista volvería a ejecutar los componentes en cada cuadro.
 *
 * @param container El elemento cuyos hijos son los textos, en el mismo orden que `labels`.
 */
export function SceneLabels({
  labels,
  container,
}: {
  labels: readonly SceneLabel[];
  container: RefObject<HTMLElement | null>;
}) {
  const point = useMemo(() => new Vector3(), []);

  useFrame(({ camera, size }) => {
    // Esto corre antes de dibujar, y Three.js actualiza la cámara al dibujar: sin esta línea se usaría la posición del
    // cuadro anterior. Como solo se dibuja cuando algo cambia, el error se quedaría a la vista.
    camera.updateMatrixWorld();
    labels.forEach(({ position }, index) => {
      const element = container.current?.children[index];
      if (!(element instanceof HTMLElement)) return;
      // project() da la posición en la pantalla de −1 a 1; z mayor que 1 es detrás de la cámara.
      point.set(...position).project(camera);
      element.style.visibility = point.z > 1 ? "hidden" : "visible";
      const x = ((point.x + 1) / 2) * size.width;
      const y = ((1 - point.y) / 2) * size.height;
      element.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
    });
  });

  return null;
}
