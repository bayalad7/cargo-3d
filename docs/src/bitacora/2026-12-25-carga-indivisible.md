# 25 dic 2026 · Carga indivisible y centrada

**Sesión:** 2.1.5b · **Área:** motor, contratos, web, docs

## Qué se hizo

- Contrato 0.3.0, sin subir la versión: campo opcional `indivisible` en cada pieza. Lo llevan los ejemplos `40fr-oog` y
  `40pf-wide-load` y los fixtures de CS-008, CS-010 y CS-028.
- Motor: `Section.spaceFor` da el margen solo a la pieza indivisible que no cabe sin él, y `Section.centeredZ` la centra. Se
  quitaron la esquina inicial del margen y los puntos gemelos.
- Se corrigió una falla anterior a la sesión: con el piso lleno, una pieza angosta podía quedar completa dentro del margen, en el
  aire, y el validador la aceptaba.
- Validador: la misma regla escrita aparte, con el código `OVERHANG_NOT_ALLOWED`. Web: el texto de ese problema.
- El banco al azar marca piezas indivisibles. La regla de CS-028 que era solo texto ya es prueba.
- [ADR-0036](../adr/0036-margen-solo-para-lo-indivisible.md), conceptos, casos y capítulos 02 (cuándo basta un `bool`), 05b y 06
  de la guía de Go.
- `/revisar`: sin bloqueantes ni importantes; se corrigieron sus cuatro hallazgos menores. La prueba nueva
  `TestSizesMatchTheGuide` compara los tamaños de los structs del capítulo 06 con los reales; tres ya estaban atrasados.

## Decisiones

Aprobadas por Benjamín, en el ADR-0036 (Aceptado).

- **Sin `indivisible`, la pieza no usa el margen.**
- **Cada margen vale solo en el sentido en que la pieza no cabe.**
- **La pieza más ancha que el tramo va centrada.**
- **El permiso llega a la API ya convertido en `overhang` e `indivisible`,** sin un objeto «permiso».

## Verificación

- `gofmt`, `go vet`, `go test -count=1`, `pnpm lint` y `pnpm test` sin errores; también `pnpm build`, `pnpm bank` (9 543 planes) y
  `mdbook build docs`.
- Las 1 500 BR dan los mismos resultados que `engine/baseline/2026-12-25-br.csv`.
- En CS-028 con permiso, el intercambiador queda en `z = −305` y las tarimas, dentro de la plataforma.
- Errores metidos a propósito en copias del motor y del validador; los que sobrevivieron quedaron con su prueba.
- Un plan completo tarda entre 0,5 y 3 % más que antes. Con todas las piezas indivisibles, cerca de 6 % más (500 distintas).

## Pendientes

P-023 y P-032 cerrados. P-087 y P-088 nuevos. P-054, actualizado.
