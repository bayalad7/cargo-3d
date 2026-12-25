import type { LoadPlanViewerProps } from "@cargo-3d/viewer-3d";
import { use } from "react";

type ViewerModule = typeof import("@cargo-3d/viewer-3d");

let viewer: Promise<ViewerModule> | null = null;
let failed = false;

/**
 * Descarga el visor 3D si todavía no se ha descargado. Si la vez anterior falló, lo intenta de nuevo.
 *
 * **Por qué así:** el visor trae Three.js, que pesa más que toda la captura. Se pide al calcular, para que la página abra
 * pronto y el visor llegue mientras la API contesta (ADR-0032).
 *
 * **Por qué no `React.lazy`:** guarda la primera falla para siempre. Con la red del patio, un corte de un segundo dejaría
 * la vista 3D rota hasta recargar la página, y recargar borra la captura.
 */
export function loadViewer(): Promise<ViewerModule> {
  if (viewer === null || failed) {
    failed = false;
    viewer = import("@cargo-3d/viewer-3d");
    // La falla se muestra donde se dibuja; aquí solo se anota para el siguiente intento.
    viewer.catch(() => (failed = true));
  }
  return viewer;
}

/**
 * El visor 3D. Va dentro de un `Suspense`, que muestra algo mientras se descarga, y de un `ErrorBoundary`, por si falla.
 *
 * `use` lee una promesa al dibujar: si no ha terminado, React espera; si falló, lanza su error. Se le da siempre la misma
 * promesa: con una nueva en cada dibujo, React puede no terminar, y tras una falla cada dibujo pediría el archivo otra vez.
 * Por eso aquí no se reintenta, solo en `loadViewer`.
 */
export function PlanViewer(props: LoadPlanViewerProps) {
  const { LoadPlanViewer } = use(viewer ?? loadViewer());
  return <LoadPlanViewer {...props} />;
}
