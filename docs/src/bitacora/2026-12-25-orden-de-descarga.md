# 25 dic 2026 · Orden de descarga por destino

**Sesión:** 2.1.4 · **Área:** motor, contratos, web, docs

## Qué se hizo

- Motor: la restricción `delivery` (`delivery.go`). Al llegar a una parada, su carga sale sin mover la de las siguientes.
  Solo entra si hay al menos dos paradas.
- Motor: la interfaz opcional `unitSorter` coloca primero lo que baja al último. Con paradas y piezas frágiles se prueban
  ocho variantes en vez de cuatro (`variantsFor`).
- Contrato 0.3.0, sin subir la versión: `deliverySequence` deja de estar reservado y entra el motivo
  `DELIVERY_ORDER_BLOCKED`. Ejemplo nuevo `53dv-two-stops` (ahora son 28).
- Validador: la misma regla escrita aparte, con el código `BLOCKS_DELIVERY`, y rechaza el motivo nuevo si toda la carga
  baja en la misma parada.
- Web: textos del motivo y del problema nuevos. La tabla todavía no captura la parada.
- Caso [CS-032](../casos/restricciones/multidestino/cs-032-salida-tapada-por-otra-entrega.md) con dos fixtures. La regla de
  CS-022 pasa de texto a prueba.
- El banco al azar agrega paradas.
- [Restricciones del patio](../conceptos/restricciones.md), [puntos extremos](../conceptos/puntos-extremos.md),
  [validador](../conceptos/validador.md), ADR-0035, el [capítulo 05b de Go](../aprendizaje/go/05b-funciones-como-valores.md)
  (combinar dos órdenes) y la §8 del [capítulo 07](../aprendizaje/go/07-interfaces.md) (interfaz opcional).
- `/revisar`: sin bloqueantes; se atendieron sus cuatro hallazgos (dos como límite y nota en pendientes, dos corregidos).

## Decisiones

Aprobadas por Benjamín; quedan en una nota del ADR-0035, sin ADR nuevo.

- **Estorbar:** estar apoyada en la otra pieza, o en su salida contada desde el piso.
- **Sin puerta,** basta un lado libre. Una pieza sin `deliverySequence` baja después de todas.
- **Lo frágil y las paradas (P-077):** ningún orden gana siempre, así que se prueban los dos.
- **Carga ajena por delante:** lo que está debajo de la pieza no estorba, aunque se asome. Queda como límite (P-078).

## Verificación

- `gofmt`, `go vet`, `go test -count=1`, `pnpm test`, `pnpm lint`, `pnpm build`, `pnpm bank` (9 542 planes sin errores) y
  `mdbook build docs` sin errores.
- Las 1 500 BR dan los mismos resultados que `engine/baseline/2026-12-25-br.csv` (no traen paradas).
- Errores metidos a propósito en una copia del motor: los siete de la revisión los detectaron las pruebas, y dos que
  estorban entregas los detectó el banco.
- Tiempos con 3 paradas: 1 000 piezas distintas, 3,3 s (8,6 s con un tercio de frágiles); 2 000 cajas chicas, 13,5 s
  (19,4 s), más que los 10 s de la API (P-041).

## Pendientes

P-077 cerrado. P-078 a P-081 nuevos. P-028, P-041 y P-075 siguen abiertos, actualizados.
