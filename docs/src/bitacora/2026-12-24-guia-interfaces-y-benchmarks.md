# 24 dic 2026 · Capítulos de interfaces y benchmarks

**Sesión:** 1.4.5 · **Área:** docs, motor

## Qué se hizo

- **Capítulo 07, interfaces:** `error`, `io.Reader`, `io.Writer` y `testing.TB` con el código del repo; las estrategias
  de orden como interfaz (ejemplo que no está en el motor); función o interfaz, y sus trampas.
- **Capítulo 08, parte 2, benchmarks:** `testing.B`, `b.Loop`, cómo correr, leer y comparar, las tres lecciones de la
  1.4.4 y la línea base. La parte 1 no se reescribió.
- **Índices:** los dos capítulos marcados como terminados en la introducción y enlazados en el sitio.
- **Revisión (`/revisar`):** sin hallazgos bloqueantes; uno importante y cuatro menores, todos corregidos. El
  importante: el capítulo 07 decía que a cualquier tipo con nombre se le pueden poner métodos, y no es así si por dentro
  es un puntero o una interfaz.
- El capítulo 05b y el comentario de `byVolume` todavía decían que la fase 1 solo ordena por volumen; corregidos.

## Decisiones

- La estrategia como interfaz queda solo en el capítulo: en el motor sería código que nadie usa. `unitOrder` sigue
  siendo un tipo función.

## Verificación

- `gofmt -l backend` sin salida; `go vet ./backend/...` y `go test ./backend/...` sin errores; `mdbook build docs`
  compila. No se corrieron las pruebas de TypeScript ni el banco: en el código solo cambió un comentario.
- Lo que los capítulos dicen de Go, con sus mensajes del compilador y sus `panic`, se comprobó con programas aparte.

## Pendientes

P-031 cerrado.

## Cierre del sprint 1.4

**Sesión:** 1.4.5, cierre del sprint (`/cerrar-sprint 1.4`) · **Área:** motor, contratos, docs

Se revisó el checklist del sprint 1.4 (Validador independiente y banco de pruebas) contra el repositorio. Todas las
tareas tienen evidencia:

| Tarea | Evidencia |
|---|---|
| `packages/validator` en TypeScript | `validatePlan` en `packages/validator/src/validate-plan.ts`, con 136 pruebas en el paquete; tipos generados en `packages/types`; ADR-0026 y 0027 y `conceptos/validador.md` (sesiones 1.4.1 y 1.4.2) |
| Banco de pruebas con BR1 a BR15 y los casos simulados | 1 500 instancias en `engine/fixtures/br/`, `backend/cmd/plans` y `packages/validator/bank`; `pnpm bank` y el job `bank` de `ci.yml`; ADR-0028 (sesión 1.4.3) |
| Benchmarks y línea base en la bitácora | `optimize_bench_test.go`, [línea base](2026-12-24-linea-base.md) y `engine/baseline/2026-12-24-br.csv` (sesión 1.4.4) |
| Guía de Go: capítulos 07 y 08 | `07-interfaces.md` y las dos partes de `08-pruebas-de-tabla-y-fuzzing.md` (sesiones 1.2.3 y 1.4.5) |

### Mediciones

- **Pruebas de Go:** 97 de primer nivel, contando las de fuzzing, y 773 en total con subpruebas y semillas; todas pasan.
  Al cerrar el sprint 1.3 eran 79 y 711.
- **Pruebas de TypeScript:** 138 (2 de tipos y 136 del validador y del banco). Al cerrar el sprint 1.3 no había.
- **Cobertura:** `internal/engine` 97,5 % (97,4 % al cerrar el 1.3) y `cmd/plans` 87,4 %.
- **Banco de pruebas:** 9 536 planes (36 casos, 1 500 BR y 8 000 entradas al azar), todos aprobados por el validador.
- **Ocupación media de BR1 a BR15:** 79,83 %, con mínimo de 72,35 % y máximo de 91,94 %.
- **Tiempo por plan en BR:** 9,4 ms de media y 57 ms el más lento. Los casos simulados tardan menos de 1 ms; el peor
  caso medido, 1 000 piezas todas distintas, 2,0 s (Go 1.27, Apple M4).

### Decisiones del sprint

- ADR-0026 (tipos generados y Vitest), ADR-0027 (reglas del validador) y ADR-0028 (banco de pruebas).
- Contrato del motor 0.2.0, y ADR-0025 ampliado a cuatro variantes.
- El banco encontró un error real del motor, una pieza no apilable debajo de otra, y se corrigió en la 1.4.3.

### Verificación

- `gofmt -l backend` sin salida; `go vet ./backend/...` y `go test ./backend/...`, también con `-race`, sin errores.
- `pnpm test`, `pnpm lint` y `mdbook build docs` sin errores. La CI del último commit quedó en verde en GitHub.

### Revisión con Benjamín

- **Comodidad con Go:** cómodo. Prefiere mantener el nivel máximo de comentarios durante el sprint 1.5.
- **Ritmo:** el sprint se hizo el 23 y el 24 de diciembre, en cinco sesiones; el ritmo le parece realista y se sigue
  igual.

### Pendientes

- Ninguno nuevo. Siguen abiertos P-004, P-013, P-020 a P-024, P-028, P-032, P-034, P-035, P-039 y P-040; agendados P-012,
  P-015 y P-016. Para el sprint 1.5: P-034 (tope de unidades, 1.5.1) y P-039 (límite de tiempo, 1.5.2).
