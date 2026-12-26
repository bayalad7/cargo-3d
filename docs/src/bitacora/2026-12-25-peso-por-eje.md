# 25 dic 2026 · Peso por eje

**Sesión:** 2.1.5 · **Área:** motor, contratos, web, docs

## Qué se hizo

- Fuentes: la NOM-012 sigue vigente y su modificación de 2026 está programada, sin publicar; la NOM-040 también sigue
  vigente. Detalle en [Equipos y normas](../conceptos/equipos-y-normas.md#vigencia-revisada-el-2026-12-25).
- Motor: la restricción `axleLimits` (`axles.go`) y la interfaz opcional `loadShifter`, que recorre la carga completa hacia
  la puerta lo mínimo necesario.
- Contrato 0.3.0, sin subir la versión: `axleSupports`, `axleLoads` y `AXLE_LIMIT_EXCEEDED`. Ejemplo nuevo `53dv-axle-limits`
  (ahora son 29) y dos inválidos. La API responde `INVALID_AXLE_SUPPORTS`.
- Catálogo: `axlePositions` en los seis equipos de carretera. Perno rey en `53dry` y `40fb`; los ejes traseros, en `null`.
- Validador: la misma regla escrita aparte, con los códigos `AXLE_OVERLOADED` e `INVALID_AXLE_SUPPORTS`.
- Web: textos del motivo y de los problemas nuevos. Todavía no captura los apoyos.
- [CS-023](../casos/restricciones/peso-por-eje/cs-023-rollos-de-acero-concentrados.md) ya es fixture, con el resultado corregido:
  los rollos se recorren juntos.
- El banco al azar agrega ejes. [Restricciones del patio](../conceptos/restricciones.md), ADR-0035 y los capítulos 02
  (dividir enteros negativos) y 07 (segunda interfaz opcional) de la guía de Go.
- Prompt nuevo de la sesión 2.1.5b en `prompts.md`.
- `/revisar`: sin bloqueantes; se corrigieron sus seis hallazgos (entre ellos, el máximo trasero: 15 040 kg y no 15 041).

## Decisiones

Aprobadas por Benjamín; quedan en una nota del ADR-0035, sin ADR nuevo.

- **La sesión se partió:** carga indivisible y centrado (P-023 y P-032) pasan a la 2.1.5b.
- **Sin carga mínima por apoyo** (parte de P-073): no hay fuente que la fije.
- **Los ejes del tracto cuentan como un solo apoyo** (P-084).
- **CS-023 con supuestos marcados:** ejes traseros en 13 000 mm y taras simuladas.
- En el catálogo el campo se llama `axlePositions`, distinto del `axleSupports` del motor.

## Verificación

- `gofmt`, `go vet`, `go test -count=1`, `pnpm lint`, `pnpm test`, `pnpm build`, `pnpm bank` (9 543 planes sin errores) y
  `mdbook build docs` sin errores.
- Las 1 500 BR dan los mismos resultados que `engine/baseline/2026-12-25-br.csv`.
- La cuenta del corrimiento coincide con probar cada milímetro en 3 000 cargas al azar.
- Errores metidos a propósito en una copia del motor; los que sobrevivieron quedaron con su prueba.
- Con ejes que rechazan piezas, el cálculo no se alarga. Una carga de 2 000 cajas chicas sin restricciones opcionales tardó
  30,5 s (P-041).

## Pendientes

P-072 cerrado. P-082 a P-086 nuevos. P-028, P-041 y P-073 siguen abiertos, actualizados. P-023 y P-032 pasan a la 2.1.5b.
