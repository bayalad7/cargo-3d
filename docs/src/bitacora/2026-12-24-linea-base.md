# 24 dic 2026 · Benchmarks y línea base

**Sesión:** 1.4.4 · **Área:** motor, docs

## Qué se hizo

- **Benchmarks** en `backend/internal/engine/optimize_bench_test.go`: `BenchmarkOptimize` con cuatro tamaños de carga y
  `BenchmarkCandidates`.
- **Dos mejoras de tiempo que no cambian ningún plan:** recordar la pieza que no cupo (`packer.noFit`) y quitar
  candidatas repetidas sin un mapa.
- **Corte cuando todo cabe:** si una variante coloca todo sin rebasar, no se corren las demás. Tampoco cambia ningún plan.
- **Dos variantes nuevas por área de base:** la ocupación media de BR1 a BR15 sube de 79,22 a 79,83 %.
- **Reporte:** `go run ./backend/cmd/plans -report -random 1` mide todo el banco y escribe las tablas de abajo.

## Decisiones

- Cuatro variantes en lugar de dos (ADR-0025, ampliado): cuesta hasta el doble de tiempo.
  Son milisegundos en los casos y en las BR, pero 1 000 piezas todas distintas pasan de 1,0 a 2,0 s. Se aceptó por la
  ocupación, y el límite de tiempo queda pendiente (P-039).
- Los métodos de `CargoItem` siguen con receptor de valor: por puntero mejora la función aislada, no el plan completo.
- El detalle de las 1 500 instancias va en `engine/baseline/2026-12-24-br.csv`, sin tiempos: solo cambia si cambian los
  planes.

## Línea base

Go 1.27, Apple M4, macOS, con batería. Ocupación de volumen; en los casos puede ser baja porque la carga es poca o la
limita el peso, no porque el acomodo sea malo.

### Benchmarks

| Carga | Unidades | Antes (2 variantes) | Con las dos mejoras (2 variantes) | Final (4 variantes) | Ocupación: antes → final |
|---|---|---|---|---|---|
| CS-001 | 21 | 0,041 ms | 0,032 ms | 0,060 ms | 99,96 → 99,96 % |
| Sintética que cabe completa (20 tipos) | 100 | 7,9 ms | 3,5 ms | 3,5 ms | 17,63 → 17,63 % |
| BR7, problema 9 | 129 | 9,7 ms | 4,2 ms | 8,1 ms | 82,46 → 82,46 % |
| BR1, problema 65 | 476 | 98 ms | 33 ms | 55 ms | 84,39 → 86,80 % |
| Sintética, 100 tipos de 10 piezas | 1 000 | 692 ms | 132 ms | 338 ms | 85,97 → 85,97 % |
| Sintética, 1 000 piezas distintas | 1 000 | 995 ms | 840 ms | 2 039 ms | 78,64 → 78,64 % |

El menor de tres corridas de cada benchmark. «Con las dos mejoras» incluye también el corte cuando todo cabe.

### BR1 a BR15

100 instancias por conjunto. El tiempo de cada instancia es el menor de cinco corridas.

| Conjunto | Unidades (media) | Colocadas (media) | Ocupación media | Mínima | Máxima | Tiempo medio | Tiempo máximo |
|---|---|---|---|---|---|---|---|
| BR1 | 150,4 | 115,6 | 84,34 % | 74,20 % | 91,62 % | 4,45 ms | 57,48 ms |
| BR2 | 136,7 | 102,1 | 83,77 % | 76,03 % | 91,94 % | 4,21 ms | 23,34 ms |
| BR3 | 134,3 | 97,9 | 83,02 % | 75,43 % | 89,41 % | 5,71 ms | 26,45 ms |
| BR4 | 132,8 | 95,2 | 81,90 % | 74,75 % | 87,37 % | 6,42 ms | 24,50 ms |
| BR5 | 132,9 | 94,8 | 81,50 % | 73,93 % | 87,75 % | 7,08 ms | 26,18 ms |
| BR6 | 131,5 | 92,1 | 80,91 % | 72,63 % | 87,11 % | 7,14 ms | 18,41 ms |
| BR7 | 130,3 | 89,4 | 80,21 % | 72,98 % | 86,23 % | 7,71 ms | 15,85 ms |
| BR8 | 130,7 | 87,5 | 79,24 % | 72,68 % | 84,82 % | 8,97 ms | 17,83 ms |
| BR9 | 128,9 | 84,7 | 78,25 % | 73,35 % | 82,34 % | 9,80 ms | 20,45 ms |
| BR10 | 130,2 | 84,6 | 77,91 % | 72,35 % | 82,96 % | 11,04 ms | 18,26 ms |
| BR11 | 129,5 | 85,0 | 77,44 % | 72,59 % | 81,19 % | 12,32 ms | 19,45 ms |
| BR12 | 130,3 | 84,6 | 77,48 % | 73,43 % | 82,34 % | 12,82 ms | 19,65 ms |
| BR13 | 130,4 | 84,3 | 77,40 % | 73,09 % | 82,43 % | 13,48 ms | 21,82 ms |
| BR14 | 130,0 | 84,1 | 77,06 % | 73,16 % | 80,39 % | 14,38 ms | 22,03 ms |
| BR15 | 129,9 | 83,3 | 77,07 % | 73,07 % | 80,82 % | 15,21 ms | 21,07 ms |
| **Todas** | 132,6 | 91,0 | 79,83 % | 72,35 % | 91,94 % | 9,38 ms | 57,48 ms |

### Casos simulados

| Entrada | Unidades | Colocadas | Ocupación de volumen | Tiempo |
|---|---|---|---|---|
| `cs-001/input.json` | 21 | 20 | 99,96 % | 0,062 ms |
| `cs-002/input.json` | 11 | 10 | 30,09 % | 0,034 ms |
| `cs-003/input.json` | 1 | 0 | 0,00 % | 0,001 ms |
| `cs-004/input-40dv.json` | 22 | 0 | 0,00 % | 0,005 ms |
| `cs-004/input.json` | 22 | 22 | 86,45 % | 0,050 ms |
| `cs-005/input.json` | 34 | 33 | 56,74 % | 0,181 ms |
| `cs-006/input.json` | 13 | 10 | 71,57 % | 0,029 ms |
| `cs-007/input-40rf.json` | 20 | 0 | 0,00 % | 0,004 ms |
| `cs-007/input.json` | 20 | 20 | 85,70 % | 0,042 ms |
| `cs-008/input.json` | 2 | 1 | 21,92 % | 0,004 ms |
| `cs-009/input-techo.json` | 1 | 1 | 50,19 % | 0,002 ms |
| `cs-009/input.json` | 1 | 0 | 0,00 % | 0,001 ms |
| `cs-010/input.json` | 3 | 2 | 80,46 % | 0,006 ms |
| `cs-011/input-camino-b.json` | 52 | 50 | 68,68 % | 0,331 ms |
| `cs-011/input.json` | 52 | 52 | 71,43 % | 0,091 ms |
| `cs-012/input.json` | 1 | 0 | 0,00 % | 0,001 ms |
| `cs-013/input.json` | 24 | 22 | 51,80 % | 0,097 ms |
| `cs-014/input.json` | 27 | 26 | 55,27 % | 0,133 ms |
| `cs-015/input.json` | 9 | 8 | 59,60 % | 0,020 ms |
| `cs-017/input.json` | 60 | 50 | 49,38 % | 0,337 ms |
| `cs-018/input.json` | 11 | 10 | 62,34 % | 0,030 ms |
| `cs-019/input-camino-d.json` | 14 | 8 | 23,62 % | 0,021 ms |
| `cs-019/input.json` | 14 | 14 | 41,33 % | 0,012 ms |
| `cs-020/input-8-llantas.json` | 12 | 9 | 17,85 % | 0,023 ms |
| `cs-020/input.json` | 12 | 11 | 21,81 % | 0,030 ms |
| `cs-021/input.json` | 40 | 40 | 54,94 % | 0,220 ms |
| `cs-022/input.json` | 24 | 24 | 40,19 % | 0,031 ms |
| `cs-024/input-6-orientaciones.json` | 1 | 1 | 11,79 % | 0,001 ms |
| `cs-024/input.json` | 1 | 0 | 0,00 % | 0,001 ms |
| `cs-025/input.json` | 24 | 24 | 48,87 % | 0,026 ms |
| `cs-026/input-caja-real.json` | 4 | 0 | 0,00 % | 0,002 ms |
| `cs-026/input.json` | 4 | 4 | 15,79 % | 0,003 ms |
| `cs-027/input-medido.json` | 40 | 40 | 81,97 % | 0,129 ms |
| `cs-027/input.json` | 40 | 40 | 81,74 % | 0,059 ms |
| `cs-028/input-con-permiso.json` | 3 | 3 | 93,68 % | 0,009 ms |
| `cs-028/input.json` | 3 | 2 | 2,28 % | 0,006 ms |

## Verificación

- `gofmt`, `go vet` y `go test ./backend/...` sin errores; `pnpm bank` completo: todos los planes pasan el validador.
- Los planes de los casos y de las BR fueron idénticos con y sin las dos mejoras de tiempo;
  `TestRememberingWhatDidNotFitNeverChangesThePlan` lo revisa también con las unidades revueltas, y
  `TestStoppingEarlyNeverChangesThePlan` revisa el corte.
- **Revisión (`/revisar`):** sin hallazgos bloqueantes; uno importante (el peor caso no se había medido) y tres menores,
  todos corregidos.
- Dos corridas del reporte dieron la misma ocupación en las 1 500 instancias.
- «Terminada cuando»: la línea base está en la bitácora. Cumplido.

La comparación de receptores por valor y por puntero se hizo en una copia temporal, fuera del repo.

## Pendientes

P-030, P-033 y P-038 cerrados. P-039 y P-040 nuevos.
