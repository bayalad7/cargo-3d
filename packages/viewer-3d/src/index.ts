/**
 * @cargo-3d/viewer-3d — Visor 3D de planes de carga, para la web y el escritorio (ADR-0032).
 *
 * Los estilos se importan aparte, después de los del sistema de diseño: `@import "@cargo-3d/viewer-3d/styles.css";`.
 */
export { LoadPlanViewer, type LoadPlanViewerProps } from "./LoadPlanViewer.tsx";
export { formatInteger, formatKg } from "./format.ts";
export { pieceColor } from "./scene.ts";
