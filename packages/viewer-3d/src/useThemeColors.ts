import { useEffect, useState, type RefObject } from "react";
import { PIECE_COLOR_COUNT } from "./scene.ts";

/** Los colores de la escena, como los entiende Three.js (`rgb(…)` o hex). */
export interface SceneColors {
  /** Un color por tipo de pieza, en orden. */
  pieces: readonly string[];
  /** La pieza señalada. */
  highlight: string;
  /** Aristas de las piezas. */
  edge: string;
  /** Alambre del equipo. */
  equipment: string;
  /** Puerta y ejes. */
  accentLine: string;
}

/**
 * Lee los tokens de Voxa que usa la escena.
 *
 * **Cómo funciona:** el valor de un token es texto como `light-dark(#111111, #f4f4ef)`, que Three.js no entiende. Se le
 * pone a un elemento de prueba y se lee el color que el navegador ya resolvió para el tema de ese lugar de la página.
 */
function readColors(container: HTMLElement): SceneColors {
  const probe = document.createElement("span");
  probe.hidden = true;
  container.append(probe);
  const token = (name: string) => {
    probe.style.color = `var(--${name})`;
    return getComputedStyle(probe).color;
  };
  const colors: SceneColors = {
    pieces: Array.from({ length: PIECE_COLOR_COUNT }, (_, index) => token(`piece-${index + 1}`)),
    highlight: token("accent"),
    edge: token("ink"),
    equipment: token("ink-muted"),
    accentLine: token("accent-line"),
  };
  probe.remove();
  return colors;
}

/**
 * Los colores del tema actual, que se vuelven a leer cuando cambia el tema o termina de cargar una hoja de estilos.
 *
 * **Por qué así:** lo que se dibuja dentro del `<canvas>` no sigue al CSS. El tema cambia por dos caminos: la preferencia
 * del sistema operativo y el atributo `data-theme`. Y la primera lectura puede llegar antes que los tokens: Firefox no
 * aplica una hoja de estilos hasta que responden sus `@import`, y la del sistema de diseño importa las fuentes de internet.
 *
 * @returns `null` hasta que el contenedor está en la página.
 */
export function useThemeColors(container: RefObject<HTMLElement | null>): SceneColors | null {
  const [colors, setColors] = useState<SceneColors | null>(null);

  useEffect(() => {
    const update = () => {
      if (container.current !== null) setColors(readColors(container.current));
    };
    update();

    const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");
    systemTheme.addEventListener("change", update);
    // data-theme puede estar en <html> o en cualquier elemento que contenga al visor.
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"], subtree: true });
    const onResource = ({ target }: Event) => {
      if (target instanceof HTMLStyleElement || target instanceof HTMLLinkElement) update();
    };
    // Estos eventos no suben por la página, por eso se escuchan en la captura (`true`). Sin internet llega `error`, y el
    // resto de la hoja se aplica igual.
    document.addEventListener("load", onResource, true);
    document.addEventListener("error", onResource, true);
    return () => {
      document.removeEventListener("load", onResource, true);
      document.removeEventListener("error", onResource, true);
      systemTheme.removeEventListener("change", update);
      observer.disconnect();
    };
  }, [container]);

  return colors;
}
