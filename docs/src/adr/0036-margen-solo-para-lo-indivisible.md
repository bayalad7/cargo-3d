# ADR-0036: El margen de sobredimensión es solo para la pieza indivisible

- **Estado:** Aceptado
- **Fecha:** 2026-12-25

## Contexto

El [ADR-0017](0017-carga-sobredimensionada-y-open-top.md) puso el margen de sobredimensión (`overhang`) en el tramo, así que
cualquier pieza podía usarlo. Eso falla de dos formas:

- **Es ilegal con permiso.** La NOM-040 da el permiso por un objeto **indivisible** (numeral 3). En el
  [CS-028](../casos/carretera/sobredimensionada/cs-028-plataforma-carga-ancha-con-permiso.md) lo tiene el intercambiador,
  no las tarimas de refacciones que viajan con él (P-023).
- **Deja piezas en el aire.** Con el piso lleno y 355 mm de margen, el motor ponía una caja de 350 mm entre `z = −355` y
  `z = −5`: completa a un lado de la plataforma, sin nada debajo. El validador lo aceptaba.

Además, la pieza más ancha que el tramo se colocaba desde la esquina del margen, con todo lo que rebasa cargado a la
izquierda. En el patio se centra (P-032).

## Decisión

1. **`CargoItem.indivisible`, opcional.** Si no viene, vale `false` y la pieza no usa el margen: la que no cabe en el
   tramo sale con `EXCEEDS_DIMENSIONS`.
2. **El margen es para la pieza que no cabe sin él, y solo en ese sentido.** El de los lados, para la más ancha que el
   tramo; el de arriba, para la más alta; siempre girada como va. Varias indivisibles que juntas no caben no lo pueden usar:
   el conjunto sí se divide.
3. **La pieza más ancha que el tramo va centrada.** Si los dos márgenes son distintos y centrada se sale de uno, queda lo
   más cerca del centro que se puede. El milímetro impar va a la derecha.
4. **El permiso llega ya resuelto.** Quien llama a la API convierte las medidas autorizadas en `overhang` y marca la pieza.
   No hay un objeto «permiso» en el contrato: el tipo de combinación de la NOM-040 depende del largo total y del equipo, que
   se guardan desde el sprint 2.3.

El validador revisa los puntos 1 y 2 con `OVERHANG_NOT_ALLOWED`. El 3 no: un plan sin centrar es válido, solo es peor.

## Alternativas consideradas

| Opción | A favor | En contra |
|---|---|---|
| **Sin el campo, no se usa el margen (elegida)** | Lo que se olvida marcar no da un plan ilegal | Hay que marcar también lo que rebasa sin necesitar permiso, como los módulos del CS-010 |
| Sin el campo, sí se usa | Las entradas de antes darían lo mismo | Olvidar el campo da un plan ilegal sin aviso |
| Un margen legal y otro del permiso en cada tramo | Distingue los 2 600 mm de la NOM-012 de lo que autoriza el permiso | Dos márgenes que explicar y capturar; se puede agregar después |
| La indivisible puede usar el margen siempre | Regla más corta | Deja piezas en el aire y usa el permiso con cargas que se pueden repartir |
| Centrar al final, como el corrimiento de los ejes | No toca la búsqueda | Al mover una pieza ya colocada puede chocar con otra |
| Objeto `permit` en la API desde ahora | La API calcularía el margen y los requisitos | Faltan los datos del vehículo; habría que rehacerlo en el 2.3 |

## Consecuencias

- **Positivas:** el margen del permiso no lo usa quien no debe, nada queda en el aire a un lado y el algoritmo se simplifica:
  ya no necesita puntos extremos en el margen.
- **Negativas / costos:** dos cajas indivisibles, una sobre otra, no pueden pasar del alto del tramo aunque la naviera lo
  aceptara. Lo que rebasa hay que marcarlo a mano, y la web todavía no captura ni el margen ni el campo (P-054).
- **Contrato:** entra en la versión 0.3.0, que no se ha publicado (la v0.1.0 usa la 0.2.0).
- **Qué tendríamos que hacer para revertirla:** quitar el campo y, en el motor, que `Section.spaceFor` dé el margen a todas.
