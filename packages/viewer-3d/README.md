# @cargo-3d/viewer-3d — Visor 3D

Dibuja un plan de carga con React Three Fiber. Lo usarán la web y el escritorio.
Decisión: [ADR-0032](../../docs/src/adr/0032-visor-3d.md). Cómo funciona por dentro:
[El visor 3D](../../docs/src/aprendizaje/web/02-visor-3d.md).

```css
@import "@cargo-3d/ui/styles.css";
@import "@cargo-3d/viewer-3d/styles.css"; /* después de los del sistema de diseño */
```

```tsx
import { LoadPlanViewer } from "@cargo-3d/viewer-3d";

<div className="h-96">
  <LoadPlanViewer input={input} plan={plan} />
</div>
```

`input` es la carga que se mandó al motor y `plan`, su respuesta. El visor llena el elemento que lo contiene, que debe
tener alto. Con `showAxes` dibuja los ejes.

Esta entrada trae Three.js: conviene cargarla con `import()`, como en `apps/web/src/viewer.tsx`. Los formatos y los colores
están en `@cargo-3d/viewer-3d/light`, que no lo trae.

```bash
pnpm --filter @cargo-3d/viewer-3d example   # página de ejemplo en http://localhost:5174
pnpm --filter @cargo-3d/viewer-3d test      # pruebas, sin navegador
```

| Archivo | Qué es |
|---|---|
| `src/scene.ts` | Las cuentas: de milímetros a metros, aristas, colores y encuadre |
| `src/light.ts` | La entrada ligera: `formatInteger`, `formatKg` y `pieceColor` |
| `src/LoadPlanViewer.tsx` | El componente público: escena, textos, botones y etiqueta |
| `src/PlanScene.tsx`, `Pieces.tsx`, `Edges.tsx` | Lo que se dibuja |
| `src/CameraControls.tsx`, `SceneLabels.tsx` | La cámara y los textos que siguen a un punto |
| `src/useThemeColors.ts` | Lee los tokens de Voxa; los vuelve a leer si cambia el tema o termina de cargar una hoja de estilos |
| `example/` | Los 27 ejemplos del contrato y una carga de 2 000 cajas |
