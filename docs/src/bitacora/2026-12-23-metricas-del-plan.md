# 23 dic 2026 · Métricas del plan y cierre del sprint 1.3

**Sesión:** 1.3.4 · **Área:** motor, docs

## Qué se hizo

- **`computeMetrics`** en `backend/internal/engine/metrics.go`: calcula `LoadPlan.Metrics` desde el plan final
  (colocadas, no colocadas como suma de cantidades, sobredimensionadas, peso y volumen cargados). `Optimize` la llama
  como último paso.
- **`fraction(part, whole)`**: las dos ocupaciones son fracciones, no porcentajes, como pide el contrato.
  `volumeUtilization` divide entre el volumen nominal de los tramos (puede pasar de 1 con carga sobredimensionada) y
  `weightUtilization` entre `maxPayloadKg`. Si el denominador no es positivo regresa 0, para no producir `NaN` ni
  `+Inf`, que `encoding/json` no puede escribir.
- **Pruebas** (`metrics_test.go`): los 27 ejemplos de salida del contrato; CS-001 contra la cuenta a mano (20
  colocadas, 1 no colocada, 10 000 kg, 33 221 059 200 mm³, volumen ≈ 0,99958, peso ≈ 0,35549); una prueba de tabla con el
  ejemplo de §7, el peso que se acaba antes que el espacio, nada colocado y carga que rebasa; y `fraction` con
  denominadores 0 y negativos. La prueba de los 36 fixtures ahora revisa también las métricas, con una cuenta
  independiente de volumen y de peso.
- **Guía de Go:** sección 2.1 del capítulo 02 (fracciones): división entera que trunca, `float64` exacto hasta 2⁵³,
  dividir entre 0 con enteros y con `float64`, `json.Marshal` ante `NaN` e `Inf`, y cuándo comparar con tolerancia.
  Fila nueva en la tabla de la introducción.
- `doc.go` y `puntos-extremos.md` dejan de decir que faltan las métricas.

## Decisiones

- Las métricas se calculan desde el plan y no desde las sumas del algoritmo, para que la misma función sirva con los
  ejemplos del contrato y no dependa de cómo se armó el plan.
- Un denominador no positivo da 0 y no un error: `Validate` ya lo impide y la función no debe depender de eso.

## Verificación

- `gofmt -l backend` sin archivos, `go vet ./backend/...` y `go test ./backend/...` sin errores; `mdbook build docs` sin
  avisos.
- Todas las afirmaciones de Go de la sección 2.1 se comprobaron con programas aparte.
- Comprobación de mutación: con el denominador del volumen cambiado en 1 %, fallan 29 de los 36 fixtures.
- `/revisar` dio 6 hallazgos (volumen sin revisar en los fixtures, regla de `==` demasiado estricta, división entre
  0 con constante, cota del volumen, nombre de una prueba, motivo de las no colocadas); se corrigieron todos.
- «Terminada cuando»: las métricas coinciden con el cálculo a mano en CS-001. Cumplido.

## Pendientes

Ninguno nuevo. Siguen P-030, P-033 (1.4.4) y P-034 (1.5.1).

## Cierre del sprint 1.3

**Sesión:** 1.3.5, cierre del sprint (`/cerrar-sprint 1.3`) · **Área:** motor, docs

Se revisó el checklist del sprint 1.3 (Primer algoritmo: puntos extremos) contra el repositorio. Todas las tareas
tienen evidencia:

| Tarea | Evidencia |
|---|---|
| Ordenamiento de piezas como estrategia intercambiable | `type unitOrder`, `byVolume`, `byBaseArea`, `byWeight`, `expandUnits` y `sortUnits` en `units.go`, con `units_test.go`; capítulo 05b de la guía (sesión 1.3.2) |
| Colocación por puntos extremos con la mejor posición y orientación | `Optimize` (`optimize.go`), con la pasada voraz `packer` en `extreme_points.go` y dos variantes; `TestOptimizeMatchesCaseFixtures` (36 fixtures), `TestOptimizeHandExampleMatchesDocument` y `TestOptimizeCS006SecondVariantWins` (sesión 1.3.3) |
| Restricción de peso máximo | `precheckItem` (`EXCEEDS_MAX_WEIGHT`, `precheck.go`) y `packer.pack` (`WEIGHT_LIMIT_REACHED`, `extreme_points.go`); `TestPackStopsWhenWeightRunsOut` y el caso «el peso se acaba antes que el espacio» en `metrics_test.go` (sesiones 1.3.3 y 1.3.4) |
| Métricas: ocupación de volumen y de peso, piezas que no cupieron | `computeMetrics` y `fraction` en `metrics.go`; `TestOptimizeMetricsMatchCS001ByHand`, `TestComputeMetricsMatchesContractExamples` (27 ejemplos) y las métricas revisadas en los 36 fixtures (sesión 1.3.4) |
| Concepto del algoritmo documentado con diagrama | `conceptos/puntos-extremos.md` (§1 a §8, con vistas en texto y el ejemplo a mano de 3 piezas) y ADR-0025 (sesión 1.3.1) |

### Mediciones

- **Pruebas:** 79 pruebas de primer nivel y 711 en total contando subpruebas y semillas de fuzzing, todas pasan
  (`go test ./backend/... -count=1 -v`). Al cerrar el sprint 1.2 eran 53 y 555.
- **Cobertura:** `internal/engine` 97,4 % (96,9 % al cerrar el sprint 1.2).
- **Código:** 36 archivos Go en `internal/engine` (17 de código y 19 de pruebas), unas 7 070 líneas con comentarios
  (nivel máximo).
- **Resultado del motor en los 36 fixtures de casos:** los 36 dan exactamente su `.expect.json`. Ocupación media
  de volumen 0,4271 y de peso 0,5197. Estas medias incluyen los 7 fixtures donde, a propósito, no cabe nada (puerta,
  dimensiones, peso por pieza), así que no son una línea base de calidad; esa la fija el banco de la 1.4.
  Ejemplos: CS-001 llega a 0,9996 de volumen; CS-028 con permiso, a 0,9368.
- **Tiempos:** los 36 fixtures juntos tardan 3,5 ms; el más lento es CS-021 (40 piezas), con 0,42 ms. La primera
  medición de la 1.3.3, con piezas al azar en un 53', dio 100 piezas en 5,3 ms, 300 en 77 ms y 1 000 en 0,48 s. Son
  corridas sueltas (Go 1.27, Apple M4), no benchmarks; los formales son los de la 1.4.4.

### Decisiones del sprint

- ADR-0025: puntos extremos con proyección, criterio fondo-abajo-izquierda, dos variantes deterministas en la fase 1
  (por CS-006) y «no apilable» respetado desde la fase 1.
- Las métricas se calculan desde el plan final (`computeMetrics`), no desde las sumas del algoritmo.
- P-026 se cerró con `checkAccounting` y `ErrPlanAccounting`.

### Verificación

- `gofmt -l backend` sin salida; `go vet ./backend/...` y `go test ./backend/... -count=1` sin errores.
- `pnpm --filter @cargo-3d/ui lint` (`tsc --noEmit`) sin errores. Ahora `node` y `pnpm` sí están instalados; pnpm
  instaló las dependencias en `node_modules/`, que git ignora. `packages/ui` no cambió en el sprint y no tiene pruebas.
- Las mediciones de ocupación y de tiempo se tomaron con una prueba temporal que se borró al terminar.

### Pendientes

- Ninguno nuevo. Siguen abiertos P-004, P-013, P-019 a P-024, P-028, P-030 y P-032 a P-034; agendados P-010, P-012,
  P-015, P-016, P-029 y P-031.
