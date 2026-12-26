# ADR-0035: Cómo entran las restricciones del patio al motor

- **Estado:** Aceptado
- **Fecha:** 2026-12-25
- **Nota (2026-12-26):** con varios tramos, cada uno recorre su propia carga ([ADR-0037](0037-varios-tramos-uno-detras-de-otro.md)).

## Contexto

El sprint 2.1 agrega cuatro reglas al motor: apoyo mínimo, peso que aguanta cada pieza, orden de descarga y peso por eje.
Hoy las reglas viven dentro de `packer.valid`; con cuatro más, cada cambio tocaría el algoritmo, y la metaheurística del
sprint 2.2 tendría que cargar con todas.

Un prototipo desechable mostró que rechazar lugares no basta: así, CS-022 (tres entregas) coloca 8 de 24 tarimas y CS-023
(rollos de acero) 2 de 3 rollos. En los dos casos cabe todo.

## Decisión

El diseño completo está en [Restricciones del patio](../conceptos/restricciones.md).

1. **Una interfaz de un método, sin memoria:** `Check(load, next)` regresa el motivo del rechazo, o `""`. Se consulta
   cuando la candidata ya cabe sin encimarse.
2. **Dos interfaces opcionales:** una restricción puede dar el orden de colocación (entrega) o recorrer la carga completa
   hacia la puerta (ejes). Recorrerla puede dejar un hueco en la nariz, que se calza en el patio.
3. **Apoyo mínimo configurable, 70 % si no se indica.** Con más de 50 %, una pieza con el peso parejo no se voltea al
   ponerla. El 70 es un supuesto por validar en el periodo de pruebas.
4. **El peso encima se acumula** y se reparte por área de contacto, redondeando cada parte hacia arriba.
5. **El peso por eje se calcula con dos apoyos** y su carga máxima, ya resueltos fuera del motor, que sigue sin conocer la
   NOM-012 (ADR-0016).
6. **Dos motivos nuevos:** `DELIVERY_ORDER_BLOCKED` y `AXLE_LIMIT_EXCEEDED`. Apoyo y apilado siguen como
   `NO_SPACE_AVAILABLE`.
7. **Una sola versión del contrato, 0.3.0, para todo el sprint 2.1.** Se sube en la 2.1.2 y las demás sesiones agregan sus
   campos sin subirla. Es una excepción a la regla de `/cambiar-contrato`: ninguna versión intermedia se publica, y cada
   subida obliga a cambiar todos los ejemplos y fixtures.

## Alternativas consideradas

| Opción | A favor | En contra |
|---|---|---|
| **Interfaz de un método y dos opcionales (elegida)** | Una regla nueva no toca el algoritmo; se prueba sola | El motor pregunta qué interfaces opcionales cumple cada una |
| Una interfaz con los tres métodos | Sin preguntas | Apoyo y apilado tendrían métodos vacíos |
| Restricciones que guardan sumas (peso por apoyo, carga encima) | Cada consulta es más rápida | Una copia por pasada y por goroutine, y otra forma de equivocarse si una suma no se actualiza |
| Seguir agregando reglas a `packer.valid` | Nada nuevo | El algoritmo crece con cada regla |
| Revisar solo el plan terminado | El algoritmo no cambia | No dice cómo corregirlo: el plan se tiraría completo |
| Exigir 100 % de apoyo | Lo más seguro | Ocupación media en BR de 75,02 %, contra 76,96 % con 70 % |
| Probar cada candidata más atrás en lugar de recorrer la carga | Reparte el peso a lo largo | Muchos más puntos que probar, y huecos entre piezas |
| Un motivo por cada restricción | Más detalle | Apoyo y apilado no le dicen a quien planea qué hacer distinto |

## Consecuencias

- **Positivas:** las sesiones 2.1.2 a 2.1.5 agregan una regla cada una, con sus pruebas. Una carga que no usa entrega, ejes
  ni límites de apilado no paga por ellos.
- **Negativas / costos:**
  - con 70 % de apoyo, la ocupación media en BR baja de 79,83 a 76,96 %: hace falta otra línea base;
  - ordenar por entrega duplicó el tiempo de la carga más lenta del prototipo, de 3,2 a 7,0 s, con un tope de 10 s en la
    API (P-041);
  - el motor puede dejar fuera una pieza por peso en ejes aunque otro acomodo la aceptara.
- **Qué tendríamos que hacer para revertirla:** las restricciones son internas y se pueden volver a escribir dentro del
  algoritmo. Quitar los campos y motivos del contrato pide otra versión.

## Nota de la sesión 2.1.3

El peso encima (punto 4) se redondea **al gramo** y no al kilo: en kilos, el error crecía con cada nivel y dejaba fuera
cajas ligeras que sí caben. Los campos del contrato siguen en kilos.

También se agregó una regla de orden: **lo que no aguanta nada encima se coloca al final**, en las cuatro
variantes. En 36 cargas BR con un tercio de los tipos frágiles, la ocupación media subió de 57 a 66 %; sin piezas frágiles
el orden no cambia. No usa la interfaz opcional de orden: esa es para una regla que manda sobre todo el orden, como la
entrega, y esto es parte de cómo se ordena siempre. La 2.1.4 decide cómo se combinan. Detalle en
[Restricciones, «Lo frágil se coloca al final»](../conceptos/restricciones.md#lo-frágil-se-coloca-al-final).

## Nota de la sesión 2.1.4

La entrega usa la interfaz opcional de orden, `unitSorter`. Quedó decidido:

- **Qué es estorbar:** estar apoyada en la otra pieza o en su salida, contada **desde el piso**. Contarla solo a la altura
  de la pieza ganaba menos de un punto de ocupación, y pedía pasar el montacargas sobre carga ajena.
- **Sin puerta,** basta un lado libre.
- **Sin parada,** cuando otras piezas sí la traen, baja después de todas.
- **Lo frágil y la parada:** ningún orden gana siempre, así que se prueban los dos, y son hasta ocho variantes.

Detalle y mediciones en [Restricciones, «Orden de descarga»](../conceptos/restricciones.md#orden-de-descarga-sesión-214).

## Nota de la sesión 2.1.5

Los ejes usan la interfaz opcional `loadShifter`. Quedó decidido:

- **El motor no trae ningún límite de la NOM-012.** Cada apoyo llega con su posición y su carga máxima; las tablas, sus fuentes
  y la fórmula están en [Equipos y normas](../conceptos/equipos-y-normas.md#de-la-norma-a-axlesupports).
- **El corrimiento es el más chico que cumple,** y se aplica una vez, ya elegida la variante.
- **Sin carga mínima por apoyo:** no hay una fuente que la fije. Una carga negativa se muestra tal cual.
- **Los ejes del tracto cuentan como un solo apoyo.** Es una aproximación: no detecta si uno de ellos se pasa por separado.
- **En el catálogo,** el perno rey solo se llena si la ficha lo publica. La posición de los ejes traseros queda en `null`: ninguna
  ficha la da y en una suspensión deslizante cambia.

La carga indivisible (P-023) y centrar lo que rebasa por los dos lados (P-032) pasaron a la sesión 2.1.5b: son reglas del margen
([ADR-0017](0017-carga-sobredimensionada-y-open-top.md)), no de los ejes.
