# 24 dic 2026 · Contrato de POST /plans/optimize

**Sesión:** 1.5.1 · **Área:** contratos, docs

## Qué se hizo

- **`POST /plans/optimize`** en `contracts/openapi.yaml` (API 0.2.0): recibe un `EngineInput` y devuelve un `LoadPlan`,
  enlazados a `engine.schema.json`; respuestas 200, 400, 413, 500 y 504 con ejemplos. El contrato del motor no cambió.
- **`contracts/README.md`:** sección sobre la API.
- **ADR-0029:** topes y errores del endpoint.
- **Medición:** el peor caso del motor es mucho mayor de lo anotado. Con cajas chicas de 30 tipos parecidos en una caja
  de 53' (Apple M4), 1 020 unidades tardan 3,8 s y 3 000, 77 s; con 5 000 la medición se cortó por tiempo.

## Decisiones

- ADR-0029: topes en la API (1 MiB, 2 000 unidades, 10 s por defecto); 504 sin plan parcial; una sola forma de error,
  incluido el 500.

## Verificación

- `gofmt -l backend` sin salida; `go vet ./backend/...`, `go test ./backend/...` y `pnpm test` sin errores.
- Con herramientas temporales, fuera del repo: el documento es OpenAPI válido, sus ocho ejemplos cumplen su esquema y
  se generan tipos de TypeScript que compilan.
- Los mensajes del ejemplo 400 son los que da el motor con esas entradas.
- «Terminada cuando»: `openapi.yaml` describe el endpoint con ejemplos. Cumplido.

## Pendientes

P-034 y P-039 actualizados. P-041, P-042 y P-043 nuevos.
