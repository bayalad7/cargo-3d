# 23 dic 2026 · Diseño del algoritmo de puntos extremos

**Sesión:** 1.3.1 · **Área:** docs, motor

## Qué se hizo

- **Concepto nuevo** `conceptos/puntos-extremos.md`, con las secciones §1 a §8 que enlazará el código de la 1.3.3:
  generación y proyección de puntos (con dibujo), criterio de «mejor» punto, ordenamiento, dos pasadas, motivos de no
  colocación, complejidad estimada para 100, 300 y 1 000 piezas, ejemplo a mano de 3 piezas y lo que queda fuera de la
  fase 1.
- **ADR-0025** (algoritmo de puntos extremos de la fase 1), con las alternativas descartadas.
- **Prototipo desechable** en el scratchpad de la sesión (fuera del repo): se escribió antes del documento para
  comprobar el diseño. Con las reglas del documento, los **29 fixtures de fase 1** dan exactamente su `.expect.json`.
  Quitando reglas una por una se vio cuáles hacen falta:
  - con una sola pasada fallan CS-004, CS-006 y CS-007 (en CS-006 salen 8 pallets y no 10);
  - sin el punto gemelo dentro del tramo falla CS-028 con permiso;
  - sin «normal antes que sobredimensionada» fallan las dos entradas de CS-028;
  - sin «nada encima de lo no apilable» las cuentas cuadran, pero el plan pone cajones sobre cajones no apilables
    (CS-002 y CS-021).
- **Medición aparte** (programa de Go desechable, fuera del repo): una revisión `Intersects` contra 400 cajas tarda
  unos 0,8 µs (≈ 2 ns por caja) en Go 1.27, Apple M4. Con eso y las revisiones que contó el prototipo se estimaron los
  tiempos de §6. Son estimaciones; la medición real es la de la 1.4.4.
- **Enlaces y prompts:** `SUMMARY.md`, `problema-bin-packing.md` y los prompts 1.3.2 a 1.3.4.
- **Revisión (`/revisar`):** cinco hallazgos, todos corregidos:
  - el límite de peso (`WEIGHT_LIMIT_REACHED`) pasó de la 1.3.4 a la 1.3.3, porque 7 fixtures lo esperan;
  - la fila de `CargoItem.Candidates` ya no dice que se reutiliza sin cambios: no filtra la puerta ni sigue el orden
    de la variante;
  - el prompt de la 1.3.4 usaba un motivo «peso» que no existe en el contrato;
  - el diagrama general omitía la esquina del margen;
  - los pendientes nuevos solo estaban en el documento (P-032 y P-033).
- No se tocó código Go, `contracts/` ni fixtures.

## Decisiones

- **Varias pasadas** (decidido con Benjamín): `Optimize` corre dos variantes deterministas, orden de orientaciones de
  la pieza y el mismo al revés, y se queda con el mejor plan. Una sola pasada no resuelve CS-004, CS-006 ni CS-007.
- **Criterio fondo-abajo-izquierda** con desempates: normal antes que sobredimensionada, luego `x`, `y`, `z`.
- **«No apilable» se respeta desde la fase 1**, y nada puede flotar del todo; el apoyo por porcentaje y
  `maxLoadOnTopKg` quedan para el sprint 2.1.
- **El límite de peso va en la 1.3.3**; la 1.3.4 queda solo con las métricas (se renombró «Métricas del plan»).

## Verificación

- `gofmt -l backend` sin salida; `go vet ./backend/...` y `go test ./backend/...` sin errores.
- `mdbook build docs` sin errores.
- Prototipo: 29 de 29 fixtures de fase 1 coinciden con su `.expect.json`; el ejemplo de 3 piezas, la cuenta de
  CS-006 (8 contra 10) y los números de los criterios (b) y (c) se recalcularon con scripts.

## Pendientes

- P-032 (2.1.5): centrar la pieza sobredimensionada.
- P-033 (1.4.4): medir la variante por área de base y «recordar las piezas que no cupieron».
- Siguen agendados P-026 (1.3.3, ahora junto con el límite de peso), P-030 (1.4.4), P-029 y P-010 (1.4.2).
