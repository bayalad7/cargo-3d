# 26 dic 2026 · Equipos con varios tramos; cierre del sprint 2.1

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

## Cierre del sprint 2.1

**Sesión:** 2.1.7, cierre del sprint (`/cerrar-sprint 2.1`) · **Área:** docs

Se revisó el checklist del sprint 2.1 (Restricciones del patio) contra el repositorio. Todas las tareas tienen evidencia:

| Tarea | Evidencia |
|---|---|
| Apoyo, apilabilidad y orden de descarga | `support.go`, `stacking.go` y `delivery.go`, con sus pruebas; `INSUFFICIENT_SUPPORT`, `TOP_LOAD_EXCEEDED` y `BLOCKS_DELIVERY` en el validador (2.1.2 a 2.1.4) |
| Peso por eje según la NOM-012 vigente | `axles.go` y `AXLE_OVERLOADED`; tablas A-2 y B-2 con su fuente y vigencia revisada el 2026-12-25 en `conceptos/equipos-y-normas.md`; fixture CS-023 (2.1.5) |
| Cada restricción es una interfaz intercambiable | `constraint` en `constraint.go`, con cuatro implementaciones; `conceptos/restricciones.md`, capítulo 07 de la guía y ADR-0035 |
| Margen solo para la carga indivisible, centrada | `overhang_test.go`, fixture CS-028 y ADR-0036 (2.1.5b) |
| Equipos con varios tramos | `sections_test.go`, cuatro ejemplos en `contracts/examples/road/`, fixture CS-029 y ADR-0037 (2.1.6) |

El motor recibe los límites por eje ya resueltos. Calcularlos desde el equipo y la NOM-012 es P-086 (sprint 2.3), y capturar los
apoyos en la web, P-082 (sprint 2.4).

### Mediciones

- **Ocupación media de las 1 500 BR:** 76,96 % (79,83 % al cerrar la fase 1). Todo el costo es del apoyo mínimo: BR no trae
  límites de apilado, paradas ni ejes.
- **Tiempo con 1 000 piezas distintas** (Apple M4): 2,0 s sin paradas, 3,3 s con tres paradas y 8,6 s con tres paradas y un
  tercio de frágiles (medido en la 2.1.4).
- **Lo más lento:** 2 000 cajas chicas con tres paradas, 13,5 s, y 19,4 s con frágiles; pasan de los 10 s de la API (P-041).
- **Pruebas:** 169 de Go y 494 de TypeScript. Banco: 9 545 planes sin errores.

### Para el sprint 2.2

La sesión 2.2.1 llega con P-041, P-070, P-075, P-080, P-088 y P-091. La línea base es `engine/baseline/2026-12-25-br.csv`.
