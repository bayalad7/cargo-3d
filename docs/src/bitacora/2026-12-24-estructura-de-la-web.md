# 24 dic 2026 · Estructura de la web

**Sesión:** 1.6.1 · **Área:** web, ui, infra, docs

## Qué se hizo

- **`apps/web`:** Vite, React y TypeScript estricto. Una pantalla con el logo, el nombre del producto y la versión del
  motor que responde `GET /health`, con los estados «Consultando», «Conectado» y «Sin conexión» y el botón «Comprobar
  conexión». Usa los estilos y componentes de `@cargo-3d/ui` (P-015).
- **Conexión con la API:** `VITE_API_URL` y, en desarrollo, un proxy de Vite de `/api` al puerto `API_PORT`. El backend y
  el contrato no cambiaron.
- **`packages/ui`** pasó a TypeScript 7.1 (P-035).
- **Documentación:** ADR-0031, guía [Estructura de una app de React](../aprendizaje/web/01-estructura-de-react.md), cómo
  levantar la web en la guía de servicios y ADR-0011.
- **Revisión (`/revisar`):** sin hallazgos bloqueantes; uno importante y uno menor, corregidos. El importante: `pnpm build`
  reutilizaba el resultado anterior aunque cambiara `VITE_API_URL` en `.env`.

## Decisiones

- ADR-0031: proxy de desarrollo en lugar de CORS por ahora, y Testing Library con jsdom para probar pantallas (dos
  dependencias nuevas de desarrollo, aprobadas en el plan).
- El proxy apunta a `localhost` y no a `127.0.0.1`.

## Verificación

- `gofmt -l backend` sin salida; `go vet ./backend/...` y `go test ./backend/...`, `pnpm lint`, `pnpm test` (174 pruebas,
  10 de la web) y la vista previa de `ui` sin errores. No se corrió `pnpm bank`: no cambiaron el motor ni el validador.
- En Firefox sin ventana, con una herramienta temporal fuera del repo: claro, oscuro y 340 px de ancho, API apagada y de
  regreso.
- Durante las pruebas, la API de otro proyecto ocupaba `127.0.0.1:8090` y la de Cargo 3D arrancó en el mismo puerto sin
  dar error (P-049).
- «Terminada cuando»: la web muestra la versión del motor que responde la API. Cumplido.

## Pendientes

P-015 y P-035 cerrados. P-048 y P-049 nuevos.
