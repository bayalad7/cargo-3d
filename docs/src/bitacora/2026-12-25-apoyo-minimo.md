# 25 dic 2026 · Apoyo mínimo de las piezas

**Sesión:** 2.1.2 · **Área:** motor, contratos, web, docs

## Qué se hizo

- Contrato 0.3.0 con `minSupportPercent` (opcional, de 1 a 100, 70 si no viene); la API sube a 0.4.0.
- Motor: la interfaz `constraint` (`constraint.go`) y el apoyo mínimo (`support.go`). El motivo de una pieza que no se
  coloca es el de la candidata que llegó más lejos.
- Validador: el mismo límite, con el código `INSUFFICIENT_SUPPORT`; `FLOATING` queda para lo que no tiene nada debajo.
- Web: título del problema nuevo y, para `NO_SPACE_AVAILABLE`, «no queda un hueco con apoyo suficiente».
- Caso [CS-030](../casos/restricciones/apoyo/cs-030-perfiles-que-vuelan-sobre-su-base.md) con dos fixtures.
- Línea base `engine/baseline/2026-12-25-br.csv`.
- [Restricciones del patio](../conceptos/restricciones.md), [puntos extremos](../conceptos/puntos-extremos.md),
  [validador](../conceptos/validador.md) y la §7 del [capítulo 07 de Go](../aprendizaje/go/07-interfaces.md).
- `/revisar`: sin bloqueantes; se corrigieron sus tres hallazgos (faltaba una prueba del piso del tramo, el texto de la
  web y una frase vieja de geometría).

## Decisiones

- Nivel medio de comentarios de Go para el código nuevo, elegido por Benjamín.
- Lo no apilable sigue dentro del algoritmo hasta la 2.1.3.
- El prompt 2.2.2 y el plan comparan contra la línea base más reciente, no contra la de la fase 1.

## Verificación

- `gofmt`, `go vet`, `go test -count=1`, `pnpm test`, `pnpm lint`, `pnpm build`, `pnpm bank` (9 538 planes sin errores) y
  `mdbook build docs` sin errores.
- Ocupación media de las 1 500 BR: de 79,83 a 76,96 %. En BR15, de 77,07 a 71,12 %.
- 1 000 piezas distintas: ocupación de 78,64 a 69,48 % y tiempo de 2,03 a 2,15 s.
- Por HTTP, `minSupportPercent` en `null`, 0, 101, 70,5 y `"70"` responde 400.

## Pendientes

P-074 y P-075 nuevos. P-071 sigue abierto.
