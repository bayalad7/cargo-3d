# 24 dic 2026 · Capítulo de HTTP y JSON

**Sesión:** 1.5.4 · **Área:** docs, api

## Qué se hizo

- **Capítulo 10 de la guía de Go:** `POST /plans/optimize` de principio a fin, con enrutador, handlers, leer y escribir
  JSON, códigos de estado, `recoverPanics`, `context`, tiempos del servidor y pruebas sin red. Enlazado en el sitio y
  marcado como terminado.
- **Prueba corregida:** `decodeBody` leía `rec.Header()`, que incluye los encabezados escritos tarde; ahora lee
  `rec.Result().Header` y detecta un `Content-Type` puesto después del estado.
- **Comentarios corregidos** en `errors.go` y `router.go`, que decían cosas falsas de `net/http`.
- **Revisión (`/revisar`):** sin hallazgos bloqueantes; uno importante y tres menores, todos corregidos. El importante:
  decía que cada petición tiene su goroutine, y es cada conexión.

## Decisiones

- Ninguna nueva. El funcionamiento de la API no cambió.

## Verificación

- `gofmt -l backend` sin salida; `go vet ./backend/...` y `go test ./backend/...` sin errores; `mdbook build docs`
  compila. No se corrieron las pruebas de TypeScript: no cambió nada de eso.
- Lo que el capítulo dice de Go se comprobó con programas aparte, y se hicieron tres de sus ejercicios.

## Pendientes

Ninguno nuevo ni cerrado.

## Cierre del sprint 1.5

**Sesión:** 1.5.4, cierre del sprint (`/cerrar-sprint 1.5`) · **Área:** api, contratos, docs

Se revisó el checklist del sprint 1.5 (Endpoint de optimización) contra el repositorio. Todas las tareas tienen evidencia:

| Tarea | Evidencia |
|---|---|
| `POST /plans/optimize`, primero en el contrato y luego en `httpapi` | `contracts/openapi.yaml` 0.2.0 (sesión 1.5.1) y `internal/httpapi/optimize.go` (sesión 1.5.2), en commits separados; `optimize_test.go` cubre 200, 400, 413, 500 y 504 |
| Límites de entrada y tiempo máximo con `context` | `cmd/api/config.go` (1 MiB, 2 000 unidades y 10 s), `Optimize(ctx, in)`, `TestOptimizeRejectsTooMuch`, `TestOptimizeStopsAtTheTimeLimit` y `TestOptimizeStopsInTheMiddleOfAPass`; ADR-0029 |
| `packages/types` y `packages/api-client` desde los contratos | `packages/types/src/generated/api.ts`, `packages/codegen` y `createApiClient`; las pruebas fallan si los tipos no están al día; ADR-0030 (sesión 1.5.3) |
| Guía de Go: capítulo 10 | `10-http-y-json.md` (sesión 1.5.4) |

### Mediciones

- **Pruebas de Go:** 118 de primer nivel, contando las de fuzzing, y 825 en total con subpruebas y semillas; todas pasan.
  Al cerrar el sprint 1.4 eran 97 y 773.
- **Pruebas de TypeScript:** 164 (2 de tipos, 18 del generador y el contrato, 8 del cliente y 136 del validador y el banco).
  Al cerrar el 1.4 eran 138.
- **Cobertura:** `internal/engine` 97,6 %, `internal/httpapi` 91,8 %, `cmd/plans` 87,4 % y `cmd/api` 53,7 % (`main` solo
  se prueba levantando la API).
- **Banco de pruebas:** 9 536 planes, todos aprobados por el validador.
- **La API completa,** medida con `curl` en la misma computadora (Apple M4, mediana de 20 peticiones): CS-001 en 0,4 ms,
  CS-021 en 0,6 ms y la instancia BR más grande, de 476 piezas, en 56 ms.
- **Ocupación:** sin cambios; el algoritmo da los mismos planes que en la línea base de la 1.4.4.

### Decisiones del sprint

- ADR-0029 (límites y errores de la API) y ADR-0030 (tipos y cliente generados).
- La API usa el puerto 8090 en la computadora.
- La revisión de la 1.5.2 encontró que una petición con miles de tramos podía agotar la memoria; se corrigió antes de subirla.

### Verificación

- `gofmt -l backend` sin salida; `go vet ./backend/...` y `go test ./backend/...`, también con `-race`, sin errores.
- `pnpm test`, `pnpm lint`, `pnpm bank` y `mdbook build docs` sin errores. La CI del último commit quedó en verde.
- `-race` y `-cover` juntos hacen que `TestRememberingWhatDidNotFitNeverChangesThePlan` pase de 3 minutos; la prueba se
  interrumpió y se corrieron por separado (11 s y 5 s). La CI usa solo `-race`.

### Pendientes

- Ninguno nuevo. Siguen abiertos P-004, P-013, P-020 a P-024, P-028, P-032, P-035, P-040, P-041 y P-044 a P-047;
  agendados P-012, P-015 y P-016. Para el sprint 1.6: P-015 y P-035 (los dos en la 1.6.1).
