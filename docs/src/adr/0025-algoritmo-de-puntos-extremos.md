# ADR-0025: Algoritmo de puntos extremos de la fase 1

- **Estado:** Aceptado
- **Fecha:** 2026-12-23

## Contexto

El sprint 1.3 implementa el primer algoritmo del motor. Lo ya decidido es usar puntos extremos (plan, sprint 1.3;
[El problema del acomodo 3D](../conceptos/problema-bin-packing.md)). Falta decidir cómo se generan los puntos, qué
es el «mejor» punto y qué reglas se respetan desde la fase 1.

La sesión 1.3.3 exige que los 29 fixtures de fase 1 de `engine/fixtures/casos/` den exactamente su `.expect.json`.
Al revisarlos salieron cuatro restricciones:

- **CS-006, CS-004 y CS-007** esperan dos carriles con giros distintos (en CS-006, 6 pallets atravesados y 4 a lo
  largo). Una sola pasada voraz, con cualquier criterio común, pone todos con el mismo giro y coloca menos (8 de 10
  en CS-006).
- **CS-001** solo da 20 con la orientación exacta `LWH`: las medidas dividen el interior de forma justa.
- **CS-002** trae piezas `stackable: false` que físicamente sí cabrían una encima de otra. Sin respetar la regla,
  las cuentas cuadran, pero el plan es inválido.
- **CS-008, CS-010 y CS-028** usan el margen de overhang: una pieza más ancha que el tramo tiene que poder rebasar,
  y lo que sí cabe dentro no debe rebasar.

Se comprobó con un prototipo desechable, fuera del repo, que el diseño de abajo cumple los 29 fixtures.

## Decisión

El algoritmo completo, con ejemplo, está en [Puntos extremos](../conceptos/puntos-extremos.md). Lo que se decide:

1. **Puntos extremos con proyección** (Crainic, Perboli y Tadei, 2008).
   - Cada pieza colocada deja tres esquinas (al frente, arriba y al lado). Cada una se proyecta en sentido negativo
     sobre los otros dos ejes, hasta una pared o una pieza: hasta 6 puntos nuevos.
   - Puntos iniciales: la esquina del tramo y, si hay margen izquierdo, la esquina del margen.
   - Un punto que cae en el margen izquierdo trae un gemelo dentro del tramo.
   - Desde la sesión 2.1.5b el margen ya no pone puntos: ni la esquina del margen ni el gemelo
     se usan ([ADR-0036](0036-margen-solo-para-lo-indivisible.md)).
2. **Criterio fondo-abajo-izquierda.** Gana la candidata con la menor tupla
   `(sobredimensionada, x, y, z, lugar de la orientación)`.
   - El margen de overhang va como último recurso.
   - Los puntos se guardan ordenados, así que la primera candidata normal válida gana y se corta la búsqueda.
3. **Reglas de validez desde la fase 1:**
   - orientación permitida que pasa la puerta;
   - dentro del tramo más su margen;
   - sin traslape;
   - nada flota del todo (contacto mayor que cero abajo);
   - nada encima de una pieza con `stackable: false`, tampoco cuando la no apilable entra después, debajo de otra
     (precisado el 2026-12-24, sesión 1.4.3).
4. **Ordenamiento de unidades** por volumen, de mayor a menor, con desempate por id y número de unidad. Área de base
   y peso quedan como estrategias intercambiables (área de base se usa desde la sesión 1.4.4, punto 5).
5. **Dos pasadas deterministas:** volumen con el orden de orientaciones de la pieza, y volumen con ese orden al
   revés.
   - Gana el plan con más volumen; si empatan, menos sobredimensionadas; si siguen empatados, más peso; al final, la
     primera variante.
   - **Ampliado el 2026-12-24 (sesión 1.4.4) a cuatro pasadas:** las mismas dos, también por área de base. Medido con
     BR1 a BR15, la ocupación media sube de 79,22 a 79,83 %. Si una pasada coloca todo sin rebasar, no se corren las
     demás.
6. **Motivos de no colocación** en el orden del contrato:
   - una revisión previa por pieza (dimensiones, puerta, peso de una unidad);
   - por unidad durante la pasada (peso restante y espacio). El límite de peso va en la sesión 1.3.3 con la
     colocación, porque 7 fixtures de fase 1 lo esperan; la 1.3.4 queda para las métricas;
   - en los dos casos se sigue con la siguiente unidad.

## Alternativas consideradas

| Opción | A favor | En contra |
|---|---|---|
| **Puntos extremos con proyección, fondo-abajo-izquierda y dos pasadas** (elegida) | Simple, determinista y barata; cumple los 29 fixtures; carga de la nariz a la puerta como en el patio | Cuesta el doble que una pasada; las variantes son una lista fija hasta la 2.2 |
| Una sola pasada, ajustando CS-004, CS-006 y CS-007 a lo que dé | Algoritmo más simple | Cambia casos ya acordados para acomodar al algoritmo; el motor coloca menos de lo que el patio sí logra |
| Criterio de menor espacio residual | Junta mejor piezas de tamaños distintos | Más caro por punto y no resuelve CS-006: los dos giros empatan |
| Criterio de mayor contacto | Cargas compactas | Igual de caro, y en CS-006 también empata |
| Puntos sin proyección (solo las tres esquinas) | Menos código | Quedan puntos en el aire y huecos sin aprovechar |
| Respetar `stackable` hasta el sprint 2.1 | Menos reglas en la fase 1 | Planes inválidos en casos de fase 1 (CS-002), aunque las cuentas cuadren |
| Metaheurística desde ya | Resultados mejores en cargas difíciles | Es el sprint 2.2: necesita la línea base de la fase 1 para compararse |

## Consecuencias

- **Positivas:**
  - Las sesiones 1.3.2 a 1.3.4 tienen un diseño cerrado y un ejemplo exacto (§7 del concepto) para su prueba.
  - El orden de carga de la nariz a la puerta deja listo el orden de descarga de la 2.1.
  - Las pasadas dan una primera línea base contra la cual medir la metaheurística.
- **Negativas / costos:**
  - El peor caso es `O(n³)` por pasada; con 1 000 unidades se midieron 0,34 s si hay 100 tipos y 2,0 s si todas
    son distintas (sesión 1.4.4; con dos pasadas eran 0,84 s). El límite de tiempo lo pone la API (ADR-0029). Con cajas chicas de tipos
    parecidos tarda mucho más: 3 000 unidades, 77 s (sesión 1.5.1, P-041; ADR-0029).
  - Una pieza sobredimensionada rebasa desde la esquina del margen en lugar de quedar centrada (se revisa en la
    2.1.5b, con P-023).
  - El apoyo es solo «algo de contacto»; el porcentaje mínimo llega en la 2.1.
- **Qué tendríamos que hacer para revertirla:**
  - El criterio y las variantes son funciones y una lista dentro de `internal/engine`, sin efecto en el contrato.
  - Cambiarlos solo exige actualizar `conceptos/puntos-extremos.md`, la prueba del ejemplo y, si cambian
    resultados, los `.expect.json` afectados.
