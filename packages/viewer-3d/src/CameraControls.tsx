import { useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useRef } from "react";
import { PerspectiveCamera } from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { frameCamera, type SceneBox, type ViewName } from "./scene.ts";

/** Una vista pedida. Es un objeto nuevo en cada clic, así que pedir la misma otra vez vuelve a encuadrar. */
export interface ViewRequest {
  name: ViewName;
}

/**
 * Mueve la cámara: girar arrastrando, acercar con la rueda y mover con el botón derecho (en pantallas táctiles: un dedo
 * gira; dos acercan y mueven).
 *
 * **Cómo funciona:** `OrbitControls` es de Three.js y no sabe de React. Se crea en un efecto, se conecta al `<canvas>` y se
 * desconecta en la limpieza. Avisa cuando la cámara se movió, y solo entonces se pide otro cuadro.
 */
export function CameraControls({ bounds, view }: { bounds: SceneBox; view: ViewRequest }) {
  const controls = useRef<OrbitControls>(null);
  const camera = useThree((state) => state.camera);
  const canvas = useThree((state) => state.gl.domElement);
  const invalidate = useThree((state) => state.invalidate);
  const get = useThree((state) => state.get);

  useLayoutEffect(() => {
    const orbit = new OrbitControls(camera, canvas);
    const redraw = () => invalidate();
    orbit.addEventListener("change", redraw);
    controls.current = orbit;
    return () => {
      orbit.removeEventListener("change", redraw);
      orbit.dispose();
      controls.current = null;
    };
  }, [camera, canvas, invalidate]);

  // Encuadra al abrir, al cambiar de plan y al pedir una vista. No al cambiar de tamaño la ventana: movería la cámara
  // que la persona ya acomodó. Por eso el tamaño se lee con get() y no es una dependencia.
  useEffect(() => {
    if (!(camera instanceof PerspectiveCamera) || controls.current === null) return;
    const { width, height } = get().size;
    const { position, target } = frameCamera(bounds, view.name, camera.fov, width / height);
    camera.position.set(...position);
    controls.current.target.set(...target);
    const reach = Math.hypot(...bounds.size);
    controls.current.minDistance = reach * 0.05;
    controls.current.maxDistance = reach * 6;
    controls.current.update();
    invalidate();
  }, [bounds, view, camera, get, invalidate]);

  return null;
}
