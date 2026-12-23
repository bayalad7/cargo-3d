# 23 dic 2026 · Colocación por puntos extremos

**Sesión:** 1.3.3 · **Área:** motor, docs

## Qué se hizo

- **`Optimize(in EngineInput) (LoadPlan, error)`** en `backend/internal/engine/optimize.go`: valida la entrada, revisa
  cada pieza una vez, corre las dos variantes de ADR-0025 (orientaciones de la pieza y al revés), se queda con el mejor
  plan (más volumen, menos unidades que rebasan, más peso, primera variante) y revisa las cuentas.
- **`extreme_points.go`**: la pasada voraz.
  - Puntos iniciales (con la esquina del margen izquierdo), proyección de las tres esquinas de cada pieza colocada,
    punto gemelo dentro del tramo y descarte de puntos repetidos, fuera del espacio o tapados.
  - Se elige la primera candidata normal válida; si no hay, la primera que rebasa.
  - Reglas: sin traslape, nada flotando y nada encima de una pieza no apilable.
  - Límite de peso (`WEIGHT_LIMIT_REACHED`) y `NO_SPACE_AVAILABLE`.
- **`precheck.go`**: revisión previa por pieza (`EXCEEDS_DIMENSIONS`, `EXCEEDS_DOOR`, `EXCEEDS_MAX_WEIGHT`) y
  orientaciones útiles.
- **Cambios chicos:** `CargoItem.candidatesIn` (recibe las orientaciones en el orden de la variante; `Candidates` sigue
  igual por fuera), `Section.marginBox`, `Box.containsPoint` y el error `ErrPlanAccounting`.
- **P-026:** en lugar de un `bool` en `AddUnplaced`, `checkAccounting` revisa al final que cada unidad aparezca
  exactamente una vez; si no, `Optimize` regresa `ErrPlanAccounting`. Atrapa cualquier pérdida, venga de donde venga.
- **Pruebas:**
  - Los **36 fixtures** de `engine/fixtures/casos/` dan su `.expect.json`, y cada plan pasa revisiones físicas
    escritas aparte del algoritmo. También la regla de CS-024.
  - El ejemplo de 3 piezas de §7 da exactamente el plan del documento, y la variante 2 también.
  - Pruebas de tabla de la revisión previa, la proyección, la validez de candidatas, los puntos, el margen, el límite de
    peso, la revisión de cuentas, las entradas inválidas y el determinismo con empates.
  - Se comprobó que detectan errores: sin la segunda variante fallan 5 fixtures, sin «no apilable» falla CS-002 y sin
    el desempate por id falla el determinismo.
- **Guía de Go:** secciones nuevas en el capítulo 05 (`slices.Compact` y `slices.DeleteFunc`, con la trampa de que
  reusan el arreglo de fondo) y en el 05b (campos de tipo función, valores método y salir de dos ciclos con una función
  aparte). Cada afirmación se probó con un programa aparte.
- **Concepto `puntos-extremos.md`:** «Cómo se verá en el código» pasó a «Dónde está en el código», con los nombres
  reales, y §6 trae la primera medición.
- **Primera medición** (una corrida, Go 1.27, Apple M4, piezas al azar en un 53'): 100 piezas en 5,3 ms, 300 en 77 ms y
  1 000 en 0,48 s. No es un benchmark; el formal es el de la 1.4.4.
- **Revisión (`/revisar`):** cinco hallazgos menores, todos corregidos: la prueba de determinismo ahora cubre empates,
  se revisa el `ok` de `RotatedDimensions`, §6 trae la medición, P-030 apunta a `candidatesIn` y `packer.best`, y
  `hardReason` queda documentada como revisión independiente.

## Decisiones

- **Se exigen los 36 fixtures**, no solo los 29 de fase 1: el prototipo de la 1.3.1 ya había mostrado que los de fases
  posteriores también dan su resultado.
- **P-026 se resuelve con revisión de cuentas** y no con un `bool` en `AddUnplaced`; `AddUnplaced` no cambia.
- **El límite de peso va en esta sesión** (lo esperan 7 fixtures); la 1.3.4 queda con las métricas. Las métricas del
  plan salen en cero hasta entonces.
- Sin ADR nuevo: sigue lo decidido en el ADR-0025.

## Verificación

- `gofmt -l backend` sin salida; `go vet ./backend/...` y `go test ./backend/... -count=1` sin errores.
- `mdbook build docs` sin errores.
- No cambió el contrato ni la API.

## Pendientes

- P-026 cerrado.
- Siguen P-030 (1.4.4; ahora sobre `candidatesIn` y `packer.best`), P-033 (1.4.4) y P-034 (antes de la 1.5.1).
