# 26 dic 2026 · Equipos con varios tramos

**Sesión:** 2.1.6 · **Área:** motor, contratos, web, docs

## Qué se hizo

- Contrato 0.3.0, sin subir la versión: `sections` acepta hasta tres tramos. Código nuevo para la puerta con varios tramos en
  la API; dos ejemplos inválidos nuevos y `two-sections.json` pasó a ser `too-many-sections.json`.
- Un ejemplo válido de escalonada, doble caída, cama baja y RGN, calculados con el motor y revisados con el validador.
- Motor: cada pieza queda completa en un tramo, se llena de adelante hacia atrás, el apoyo usa el piso de cada tramo y cada
  tramo recorre su propia carga por los ejes.
- Validador: ids de tramo repetidos, tramos que comparten largo y puerta con varios tramos. Web: el texto de esos problemas.
- Los dibujos de los ejemplos saben pintar varios pisos. El banco al azar parte en tramos algunos equipos sin puerta.
- CS-029 es fixture (45 fixtures de 31 casos).
- [ADR-0037](../adr/0037-varios-tramos-uno-detras-de-otro.md), conceptos, casos y capítulos 02, 05 (§5, arreglos), 05b, 07 y
  08 de la guía de Go.
- `/revisar`: sin bloqueantes ni importantes; se corrigieron sus cinco hallazgos menores.

## Decisiones

Aprobadas por Benjamín, en el ADR-0037 (Aceptado).

- **Hasta tres tramos, uno detrás de otro a lo largo,** con posible hueco y en cualquier orden de entrada.
- **La nodriza queda fuera.**
- **Un equipo con puerta lleva un solo tramo.**
- **Cada pieza va completa en un tramo.**
- **Se llena de adelante hacia atrás.**
- **Cada tramo recorre su propia carga por los ejes,** empezando por el de atrás.

## Verificación

- `gofmt`, `go vet`, `go test -count=1`, `pnpm lint`, `pnpm test` y `pnpm build` sin errores; también `pnpm bank` (9 545
  planes) y `mdbook build docs`.
- Las 1 500 BR dan los mismos resultados que `engine/baseline/2026-12-25-br.csv`; el tiempo cambia entre −1,6 y +2,5 %.
- Once errores metidos a propósito en copias del código, todos detectados por las pruebas.
- En la API, el RGN de ejemplo carga 13 500 y 9 800 kg por apoyo, y los dos inválidos salen con su código.

## Pendientes

P-012 y P-073 cerrados. P-089, P-090 y P-091 nuevos. P-028, actualizado.
