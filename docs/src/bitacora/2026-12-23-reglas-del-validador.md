# 23 dic 2026 · Reglas del validador y contrato 0.2.0

**Sesión:** 1.4.2 · **Área:** contratos, motor, docs

## Qué se hizo

- **`validatePlan(input, plan)`** en `packages/validator`: aplica el contrato completo y las reglas del plan sin usar
  código del motor, y regresa todos los problemas con código, ruta y mensaje en español.
- **Contrato del motor 0.2.0:** máximos en `Placement` (`xMm` 60 000, `yMm` 10 500, `zMm` 7 000, `dxMm`, `dyMm` y
  `dzMm` 30 000) y descripciones al día de `stackable` y `UnplacedReason`. Ejemplos, fixtures, tipos generados y
  `engine.Version` en la misma versión. El algoritmo no cambió.
- **Prueba en Go** `TestPlacementLimitsFitInRange`: los máximos son los que permiten tramo, margen y pieza, y caben en
  `Box.InRange`.
- **Script provisional retirado:** `check-examples.mjs` y `pnpm examples:check`; ahora los ejemplos los revisa
  `pnpm test`.
- **Documentación:** ADR-0027, concepto `conceptos/validador.md`, README del paquete con las ideas de TypeScript y
  README principal al día.
- **Revisión (`/revisar`):** sin hallazgos bloqueantes; uno importante y cinco menores, todos corregidos. El
  importante: con muchas piezas en el mismo lugar, un problema por pareja agotaba 2 GB de memoria.
- La sesión se pausó a la mitad por tokens y se retomó el mismo día.

## Decisiones

- ADR-0027: flotar es no tener ningún apoyo; `NO_SPACE_AVAILABLE` se acepta aunque al final no quede peso; nada encima
  de lo no apilable; `@cfworker/json-schema` para el esquema; un problema por pieza encimada, no por pareja.
- Si el contrato no se cumple no se revisa la geometría, salvo cuando solo fallan las métricas, para que un sobrepeso
  se vea como sobrepeso.
- La versión 0.2.0 es la del contrato; la primera versión del producto sigue siendo `v0.1.0`.

## Verificación

- `gofmt -l backend` sin salida; `go vet ./backend/...` y `go test ./backend/... -count=1` sin errores.
- `pnpm test` (131 pruebas: 2 de tipos y 129 del validador) y `pnpm lint` sin errores; `mdbook build docs` compila.
- Los 27 ejemplos válidos se aceptan y los 17 inválidos se rechazan.
- 336 planes del motor (36 fixtures y 300 al azar, con puertas y margen) pasan el validador sin problemas.
- En una copia, 36 errores metidos a propósito en el validador: las pruebas detectan los 36.
- «Terminada cuando»: cada regla tiene una prueba que la rompe y la detecta. Cumplido.

## Pendientes

P-010 y P-029 cerrados. P-036 y P-037 nuevos.
