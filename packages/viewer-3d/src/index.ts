/**
 * @cargo-3d/viewer-3d — Visor 3D de planes de carga, para la web y el escritorio (ADR-0032).
 *
 * Trae Three.js: conviene cargarlo con `import()`. Los formatos y colores están en `@cargo-3d/viewer-3d/light`.
 *
 * Los estilos se importan aparte, después de los del sistema de diseño: `@import "@cargo-3d/viewer-3d/styles.css";`.
 */
export { LoadPlanViewer, type LoadPlanViewerProps } from "./LoadPlanViewer.tsx";
