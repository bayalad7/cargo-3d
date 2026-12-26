# Puntos extremos: el primer algoritmo

Este documento describe el algoritmo de la fase 1, paso a paso y antes de escribir código (sesión 1.3.1). Las
decisiones y sus alternativas están en el [ADR-0025](../adr/0025-algoritmo-de-puntos-extremos.md). Lo implementan
las sesiones 1.3.2 (ordenamiento), 1.3.3 (colocación, con el límite de peso) y 1.3.4 (métricas), y el código enlaza a las secciones
numeradas de aquí (§1 a §8).

El vocabulario es el de [Sistema de coordenadas](sistema-coordenadas.md) y [Geometría de cajas](geometria.md):
`x` va hacia la puerta, `y` hacia arriba y `z` hacia la derecha de quien mira la puerta desde la nariz. Una caja
ocupa los rangos semiabiertos `[x, x+dx)`, `[y, y+dy)` y `[z, z+dz)`.

## La idea en una frase

Se ordenan las unidades y se colocan una por una, cada una en el **mejor punto extremo**. Un punto extremo es una
esquina libre que dejaron las piezas anteriores o las paredes, y donde una pieza nueva puede apoyar su esquina
mínima. Esto se repite con cuatro variantes y se queda el mejor plan.

```
 Optimize(entrada)
 │
 ├─ §5  revisión previa por pieza: ¿cabe en el equipo? ¿pasa la puerta? ¿pesa menos que la carga útil?
 │
 └─ §4  por cada variante (4; se corta si una ya colocó todo):
        ├─ §3  ordenar las unidades
        ├─ puntos = la esquina del tramo (§1)
        ├─ por cada unidad:
        │    ├─ §5  ¿alcanza el peso que queda?            no → WEIGHT_LIMIT_REACHED
        │    ├─ §2  mejor (punto, orientación) válido      no hay → NO_SPACE_AVAILABLE, o el motivo de la restricción
        │    ├─ colocar
        │    └─ §1  agregar los puntos nuevos y quitar los que quedaron tapados
        └─ plan de la variante
     el mejor plan de las variantes (§4)
```

## §1 Cómo se generan los puntos extremos

### Punto inicial

Al empezar solo hay una esquina: la mínima del tramo, `(x₀, y₀, z₀)`, que en un contenedor es `(0, 0, 0)` (nariz,
piso, pared izquierda). El **margen** de un tramo abierto (`overhang`,
[ADR-0017](../adr/0017-carga-sobredimensionada-y-open-top.md)) no pone puntos: la única pieza que se sale por los lados es la
más ancha que el tramo, y esa se centra sola (§2).

Un equipo con **varios tramos** (escalonada, doble caída, cama baja, RGN) pone un punto por tramo. Los tramos van uno detrás
de otro ([ADR-0037](../adr/0037-varios-tramos-uno-detras-de-otro.md)), así que la `x` de un punto dice de cuál es. Las esquinas
de una pieza solo dan puntos en su tramo, y una candidata que se sale de él se descarta: ninguna pieza cruza el escalón. Como
los puntos se recorren por `x`, el tramo de adelante se llena primero.

### Las tres esquinas de una pieza colocada

Una pieza colocada en `(x, y, z)` con medidas `(dx, dy, dz)` deja tres esquinas libres:

```
            y
            ▲
            │  A = (x, y+dy, z)   arriba
            ●────────────┐
           ╱│           ╱│
          ┌────────────┐ │
          │ │          │ │
          │ └──────────│─● F = (x+dx, y, z)   al frente, rumbo a la puerta
          │╱           │╱
          ●────────────┘ ─────► x
         ╱ L = (x, y, z+dz)   al lado, a la derecha
        ▼ z
```

- **F, al frente:** `(x+dx, y, z)`.
- **A, arriba:** `(x, y+dy, z)`.
- **L, al lado:** `(x, y, z+dz)`.

### Proyección: llevar cada esquina hasta algo que la detenga

Una esquina sola puede quedar «en el aire», lejos de las paredes y de otras piezas. Por eso cada esquina se
**proyecta** sobre los otros dos ejes, en sentido negativo: se recorre hacia atrás hasta topar con la pared del
espacio o con la cara de una pieza ya colocada que esté en el camino. Es la regla de Crainic, Perboli y Tadei
(2008), que fue la que introdujo los puntos extremos en el acomodo 3D.

| Esquina | Se proyecta sobre | Para qué |
|---|---|---|
| F `(x+dx, y, z)` | −y (baja al piso o a la pieza de abajo) y −z (va hacia la pared izquierda) | Que la pieza de enfrente se apoye y se arrime |
| A `(x, y+dy, z)` | −x (hacia la nariz) y −z (hacia la pared izquierda) | Aprovechar el hueco de arriba hacia el fondo |
| L `(x, y, z+dz)` | −x (hacia la nariz) y −y (baja al piso o a la pieza de abajo) | Llenar el ancho desde el fondo |

Así, cada pieza colocada deja **hasta 6 puntos nuevos**; casi siempre son menos, porque varios coinciden.

**Cómo se proyecta un punto `p` sobre −y** (las otras direcciones son iguales cambiando de eje): se buscan las
piezas cuya cara de arriba queda abajo de `p` (`y + dy ≤ p.y`) y cuyo rango en `x` y en `z` contiene a `p`
(`x ≤ p.x < x + dx` y `z ≤ p.z < z + dz`, el mismo rango semiabierto de la geometría). El punto baja hasta la más
alta de esas caras o, si no hay ninguna, hasta el piso del espacio.

### Qué puntos se descartan

Después de proyectar:

1. **Duplicados:** un punto que ya está en la lista no se agrega dos veces.
2. **Fuera del tramo:** el punto tiene que quedar dentro del tramo, sin su margen, también con rango semiabierto.
   Un punto justo en la pared del fondo de un eje (por ejemplo `z = ancho`) no sirve: ahí no cabe nada.
3. **Dentro de una pieza:** un punto que cae dentro de una pieza colocada se quita. Esto también se revisa con los
   puntos que ya estaban: la pieza nueva puede tapar puntos viejos.

Una pieza que rebasa por la izquierda empieza antes del tramo (`z < z₀`). Sus esquinas F y A se toman en `z = z₀` antes de
proyectarlas, para que no se pierdan en el margen. Hasta la sesión 2.1.5b el margen tenía su propia esquina inicial y sus
puntos, y por ahí se podía asomar cualquier pieza.

La lista de puntos se mantiene **ordenada por (x, y, z)**. Ese orden es el del criterio de §2, así que el
recorrido puede detenerse en la primera candidata buena.

Un punto «encima» de una pieza que no aguanta nada sí puede quedar en la lista: lo que se rechaza es la **candidata** que
se apoyaría en ella (§2). Así la regla vive en un solo lugar.

## §2 Cómo se elige el mejor punto y la mejor orientación

### Cuándo una candidata es válida

Una candidata es una unidad puesta con una orientación y con su esquina mínima en un punto (`Candidate`, que da
`CargoItem.Candidates`). Es válida si cumple todo esto:

1. **Orientación permitida y que pasa la puerta.** Solo se prueban las orientaciones de `allowedOrientations` (las
   6 si no vino la lista) que también pasan por la puerta (`dz ≤ door.widthMm` y `dy ≤ door.heightMm`, contrato
   «Door»). La lista sale de la revisión previa (§5).
2. **Dentro del espacio que le toca:** `Box.ContainedIn` contra el tramo o, si la pieza es `indivisible` y así girada no cabe,
   contra el tramo con su margen (`Section.spaceFor`, abajo). Dentro del tramo es una candidata **normal**; si no, es
   **sobredimensionada** (`outOfGauge`).
3. **Sin traslape:** `Box.Intersects` es falso contra todas las piezas colocadas.
4. **Apoyo suficiente:** si la caja no está en el piso del tramo, la suma de `Box.Contact` con las piezas de abajo es
   al menos `minSupportPercent` de su base (70 % si no viene). Desde la sesión 2.1.2 es una restricción,
   [`minSupport`](restricciones.md#apoyo-sesión-212); en la fase 1 bastaba con que no flotara del todo.
5. **Ninguna pieza carga más de lo que aguanta,** visto desde los dos lados. Desde la sesión 2.1.3 es otra restricción,
   [`stacking`](restricciones.md#apilado-sesión-213); en la fase 1 solo contaba `stackable: false`:
   - las piezas que quedan debajo de la nueva, en cualquier nivel, aguantan el peso que les llega;
   - la pieza nueva aguanta lo que quede encima de ella. Pasa cuando una pieza quedó volada y la nueva entra justo en el
     hueco de abajo:

```text
   vista de lado (y hacia arriba, x hacia la puerta)

   ┌───────────────────────┐
   │   tablón (colocado)   │
   ├─────────────┬─────────┤ ◄─ si la nueva mide lo mismo que el hueco,
   │    base     │  nueva  │    el tablón se apoya en ella
   └─────────────┴─────────┘
```

La segunda mitad de la regla 5 se agregó en la sesión 1.4.3: el banco de pruebas encontró planes que la rompían con
entradas al azar ([ADR-0028](../adr/0028-banco-de-pruebas.md)).

Las reglas 1 a 3 se revisan primero; solo a la candidata que las cumple se le preguntan las restricciones, que son la 4 y
la 5.

### Quién puede usar el margen

Desde la sesión 2.1.5b ([ADR-0036](../adr/0036-margen-solo-para-lo-indivisible.md)), solo la pieza `indivisible` que no cabe sin
él, y cada margen en su sentido: los de los lados, si es más ancha que el tramo; el de arriba, si es más alta.

La más ancha que el tramo **no usa la `z` del punto**, sino la que la deja centrada (`Section.centeredZ`). CS-028, con 355 mm de
margen por lado:

```text
   vista desde el fondo, mirando hacia la puerta (z hacia la derecha); piso de 2 590 mm

      z = −305                                2 895
        ┌──────────────────────────────────────┐
        │     intercambiador, 3 200 mm         │
        └───┬──────────────────────────────┬───┘
        305 │ plataforma: de 0 a 2 590     │ 305
            └──────────────────────────────┘
```

Lo que rebasa es 3 200 − 2 590 = 610 mm y se reparte a la mitad. Si es impar, el milímetro de más va a la derecha. Si los dos
márgenes son distintos y de un lado no alcanza, la pieza se recorre hacia el otro lo necesario.

### Tres criterios de «mejor»

| Criterio | Qué elige | A favor | En contra |
|---|---|---|---|
| **(a) Fondo-abajo-izquierda** | El punto con menor `x`; si empatan, menor `y`; si empatan, menor `z` | Simple, determinista y barato: con los puntos ordenados, la primera candidata válida gana. Carga de la nariz a la puerta, como en el patio, y deja listo el orden de descarga de la 2.1 | No mira la forma del hueco que deja |
| (b) Menor espacio residual | El punto donde la pieza deja menos espacio libre alrededor, hasta la pared o la siguiente pieza | Junta mejor piezas de tamaños distintos | Hay que calcular el espacio libre de cada punto en cada paso. En el primer pallet de CS-006 los dos giros dejan el mismo residuo sumado sobre `x` y `z` (4 250 + 1 480 = 4 650 + 1 080 = 5 730 mm), y decide el desempate |
| (c) Mayor contacto | El punto donde la pieza toca más área de paredes y piezas | Cargas compactas | Igual de caro que (b). En el primer pallet de CS-006 también empata: 4,96 m² de contacto con piso, nariz y pared con los dos giros |

**Se usa (a), fondo-abajo-izquierda.** Con `x` primero, el equipo se llena **por muros**: en `x = 0` se cubre el
ancho del piso, luego se sube y solo después se avanza hacia la puerta. Ningún criterio de una sola pasada resuelve
CS-006; eso lo resuelve §4.

### El puntaje y sus desempates

Cada candidata válida se compara con esta tupla, de izquierda a derecha, y gana la menor:

```
(sobredimensionada, x, y, z, lugar de la orientación en la lista de la variante)
```

1. **Normal antes que sobredimensionada:** el margen de overhang es el último recurso. Cuenta cuando la pieza rebasa con un
   giro y con otro no.
2. **Fondo, abajo, izquierda:** menor `x`, luego `y`, luego `z`.
3. **Orientación:** si en el mismo punto caben varias, gana la primera de la lista de la variante (§4).

**Cómo se recorre sin evaluar todo:** los puntos van ordenados por `(x, y, z)` y las orientaciones en el orden de
la variante, así que **la primera candidata normal válida es la mejor** y ahí se detiene la búsqueda. Si aparece
una sobredimensionada válida antes, se guarda la primera y se sigue buscando una normal. Si no aparece ninguna
normal, se usa la sobredimensionada guardada.

## §3 Cómo se ordenan las piezas

Antes de colocar, cada pieza se **expande** en sus unidades: `quantity: 5` da 5 unidades iguales, numeradas del 0
al 4. Después se ordenan con una **estrategia intercambiable**, de mayor a menor:

| Estrategia | Clave | Cuándo ayuda |
|---|---|---|
| **Volumen** (variantes 1 y 2 de §4) | `largo × ancho × alto` | Lo grande primero deja los huecos chicos para lo chico |
| Área de base (variantes 3 y 4) | `largo × ancho` (como viene) | Pisos parejos: las bases grandes abajo |
| Peso | `weightKg` | Cuando el peso se acaba antes que el espacio, o para dejar lo pesado abajo |

**Lo que no aguanta nada encima va al final** (sesión 2.1.3), y dentro de cada grupo manda la estrategia. Una pieza así
cierra el espacio que tiene arriba: si va primero por ser grande, desperdicia toda la columna. Cuánto se gana:
[Restricciones, «Lo frágil se coloca al final»](restricciones.md#lo-frágil-se-coloca-al-final).

**Desempate:** por `id` de la pieza (orden de bytes, así que `"B"` va antes que `"a"`) y luego por número de unidad.
Como los ids no se repiten, nunca empatan dos unidades distintas: con la misma entrada siempre sale el mismo orden,
aunque las piezas vengan en otro orden en el JSON. Por eso basta `slices.SortFunc`, sin necesidad de un orden estable
([capítulo 05b](../aprendizaje/go/05b-funciones-como-valores.md)). La sesión 1.3.2 implementó las tres estrategias en
`backend/internal/engine/units.go` (`expandUnits`, `byVolume`, `byBaseArea`, `byWeight` y `sortUnits`); `Optimize`
usa las dos primeras (§4) y la de peso queda lista para la metaheurística de la 2.2.

**Con paradas de entrega** (sesión 2.1.4), antes que todo lo anterior va la parada: primero lo que baja al último. Cómo se
combina con lo frágil está en [Restricciones, «El orden de colocación»](restricciones.md#el-orden-de-colocación).

## §4 Varias pasadas: el mejor de cuatro planes

Una sola pasada voraz no puede «cambiar de opinión»: si los primeros pallets se pusieron a lo largo, los demás ya
no caben atravesados. En CS-006 (reefer 20', 5 450 × 2 280, 12 EPAL de 1 200 × 800 que no se apilan) se ve así:

```
 Vista desde arriba (x → hacia la puerta, z ↓); cada carácter ≈ 200 mm

 Variante 1 (LWH primero): 8 pallets         Variante 2 (WLH primero): 10 pallets

 z=0    ┌─────┬─────┬─────┬─────┬───┐        z=0    ┌───┬───┬───┬───┬───┬───┬───┐
        │  1  │  3  │  5  │  7  │   │               │ 1 │ 3 │ 5 │ 6 │ 8 │10 │   │  carril de 1 200
 z=800  ├─────┼─────┼─────┼─────┤   │        z=1200 ├───┴─┬─┴───┼───┴─┬─┴───┤   │
        │  2  │  4  │  6  │  8  │   │               │  2  │  4  │  7  │  9  │   │  carril de 800
 z=1600 ├─────┴─────┴─────┴─────┘   │        z=2000 ├─────┴─────┴─────┴─────┘   │
        │      680 mm sin usar      │               │                           │
 z=2280 └───────────────────────────┘        z=2280 └───────────────────────────┘
        x=0                   4 800                 x=0                   4 800
```

En los dos casos sobran 650 mm al fondo de la puerta (5 450 − 4 800), donde no cabe ningún pallet.

En la variante 2, el primer pallet se pone atravesado (800 sobre `x`, 1 200 sobre `z`). En el punto `(0, 0, 1 200)`
ya no cabe otro atravesado (1 200 + 1 200 > 2 280), así que entra a lo largo, y así se forman dos carriles: 6 de
800 y 4 de 1 200 (los números del dibujo son el orden de colocación). CS-004 y CS-007 tienen el mismo patrón.

Por eso `Optimize` corre la pasada con **cuatro variantes fijas** y se queda con la mejor:

Las cuatro dejan lo frágil al final; con paradas de entrega, al final de cada parada (§3):

| Variante | Orden de las piezas | Orden de las orientaciones |
|---|---|---|
| 1 | Volumen (§3) | El de la pieza: `allowedOrientations` como viene, o las 6 en el orden del contrato |
| 2 | Volumen (§3) | El mismo, al revés |
| 3 | Área de base (§3) | El de la pieza |
| 4 | Área de base (§3) | El mismo, al revés |

**Cuál plan gana**, comparando en este orden:

1. más volumen colocado;
2. menos piezas sobredimensionadas;
3. más peso colocado;
4. si todo empata, la variante con el número más chico.

El resultado sigue siendo **determinista** y cuesta a lo más cuatro pasadas, u ocho en el caso de abajo (§6). Si una variante coloca todo y nada
rebasa, las demás no se corren: a lo más empatarían, y en un empate gana la primera (`packer.isUnbeatable`).

Si la carga trae paradas de entrega **y** piezas frágiles, son ocho: las cuatro por parada y las mismas cuatro con lo
frágil después de todas las paradas (`variantsFor`).

Las variantes 3 y 4 se agregaron en la sesión 1.4.4, después de medirlas con las 1 500 instancias BR (P-033): la
ocupación media sube de 79,22 a 79,83 %. En algunas cargas la diferencia es grande: en el problema 1 de BR3, de 79,6 a
84,4 %. Los 36 casos simulados colocan lo mismo que antes. La metaheurística de la 2.2
reemplaza esta lista por una búsqueda de verdad, en paralelo y con tiempo límite.

**Comprobado antes de escribir código:** con un prototipo desechable fuera del repo, los 29 fixtures de fase 1 de
`engine/fixtures/casos/` dan exactamente su `.expect.json` con estas reglas. Con una sola variante fallan CS-004,
CS-006 y CS-007. Sin la regla 5 de §2, las cuentas de CS-002 cuadran, pero el plan pone cajones sobre
cajones no apilables: un plan inválido que solo el validador detectaría.

## §5 Qué pasa cuando una pieza no cabe

Cada unidad que no se coloca lleva **un solo motivo**, el primero que se cumpla en el orden del contrato
(`UnplacedReason`, [ADR-0016](../adr/0016-que-rechaza-el-motor.md)).

**Revisión previa, una vez por pieza** (todas sus unidades son iguales), antes de cualquier pasada:

1. `EXCEEDS_DIMENSIONS`: ninguna orientación permitida cabe en el tramo (CS-006: la tarima de 2 200 en 2 159 de alto). Si
   la pieza es `indivisible`, ni con su margen.
2. `EXCEEDS_DOOR`: alguna cabe adentro, pero ninguna de las que caben pasa por la puerta.
3. `EXCEEDS_MAX_WEIGHT`: una sola unidad pesa más que `maxPayloadKg`.

Si la pieza pasa, de aquí sale su lista de orientaciones útiles (las que caben **y** pasan la puerta), que se usa
en §2.

**Durante la pasada, por cada unidad:**

4. `WEIGHT_LIMIT_REACHED`: el peso ya cargado más esta unidad pasa de `maxPayloadKg`. Va en la sesión 1.3.3 junto
   con la colocación, porque 7 fixtures de fase 1 lo esperan (CS-002, CS-011 camino B, CS-013, CS-017, CS-019
   camino D y las dos entradas de CS-020); es una sola comparación por unidad.
5. `NO_SPACE_AVAILABLE`: queda peso, pero ningún punto tiene una candidata válida. Si alguna llegó hasta las
   restricciones, el motivo lo da la que llegó más lejos
   ([detalle](restricciones.md#qué-motivo-lleva-la-pieza-que-no-se-coloca)); el apoyo y
   el apilado dan este mismo; la entrega, `DELIVERY_ORDER_BLOCKED`, y los ejes, `AXLE_LIMIT_EXCEEDED`.

En los dos casos **se sigue con la unidad siguiente**: una más chica o más ligera todavía puede entrar. Las
unidades sin colocar se agrupan por pieza y motivo con `LoadPlan.AddUnplaced`. Ojo con P-026: hoy `AddUnplaced`
ignora en silencio una cantidad menor que 1; la sesión 1.3.3 decide cómo avisar para que un error del algoritmo no
pierda unidades sin que nadie lo note.

`TIME_LIMIT_REACHED` no aparece en la fase 1: una pasada no tiene tiempo límite. Llega con la 2.2, cuando la
búsqueda corra con un `context` con plazo.

## §6 Complejidad y tiempo esperado

Con `n` unidades:

- hay a lo más unos `3n` puntos vivos (6 nuevos por pieza, pero muchos coinciden o quedan tapados; en las pruebas
  del prototipo nunca pasaron de unos 320);
- por cada unidad se recorren los puntos (`O(n)`), hasta 6 orientaciones y, por cada candidata, el traslape contra
  las piezas colocadas (`O(n)`);
- en total, **`O(n³)` por pasada en el peor caso**, por 4 variantes. Generar y limpiar puntos también cuesta
  `O(n²)` por pieza, así que no cambia el orden.

El corte de §2 (la primera candidata normal válida gana) hace que el caso típico sea mucho menor que el peor: las
unidades que caben se resuelven en los primeros puntos. Lo caro son las que **no** caben, porque recorren todos los
puntos antes de rendirse.

**Estimación** (sesión 1.3.1, antes de escribir código; la medición está más abajo). Se contaron las
revisiones de traslape del prototipo con piezas al azar en una caja de 53' y se multiplicaron por lo que tarda un
`Intersects` en Go, unos 2 ns (medido aparte: 400 revisiones en 0,8 µs con Go 1.27 en un Apple M4):

| Unidades | Colocadas | Revisiones de traslape por pasada | Tiempo estimado (2 pasadas, con el resto del trabajo) |
|---|---|---|---|
| 100 | 100 | ≈ 270 000 | ≈ 1 a 5 ms |
| 300 | 300 | ≈ 12 millones | ≈ 50 a 150 ms |
| 1 000 | 398 (ya no caben más) | ≈ 92 millones | ≈ 0,4 a 1 s |

**Primera medición** (sesión 1.3.3, una corrida, Go 1.27 en un Apple M4, piezas al azar en una caja de 53', las 2
variantes): 100 piezas en 5,3 ms, 300 en 77 ms y 1 000 (404 colocadas) en 0,48 s. La de 100 queda un poco arriba de
lo estimado; las otras dos, dentro.

**Medición con benchmarks** (sesión 1.4.4, Go 1.27 en un Apple M4, `BenchmarkOptimize`):

| Carga | Unidades | 1.3.3, 2 variantes | Con las mejoras, 2 variantes | 4 variantes |
|---|---|---|---|---|
| CS-001 | 21 | 0,041 ms | 0,032 ms | 0,060 ms |
| Sintética que cabe completa (20 tipos) | 100 | 7,9 ms | 3,5 ms | 3,5 ms |
| BR7, problema 9 | 129 | 9,7 ms | 4,2 ms | 8,1 ms |
| BR1, problema 65 (la más grande de BR) | 476 | 98 ms | 33 ms | 55 ms |
| Sintética, 100 tipos de 10 piezas | 1 000 | 692 ms | 132 ms | 338 ms |
| **Sintética, 1 000 piezas distintas** | 1 000 | 995 ms | 840 ms | **2 039 ms** |

**El peor caso empeoró.** Las variantes 3 y 4 duplican las pasadas, y las mejoras de tiempo solo lo compensan cuando hay
piezas repetidas o cuando todo cabe. Con 1 000 piezas distintas que no caben, un plan tarda 2 s, el doble que antes. Se
aceptó por la ocupación que ganan. Desde la sesión 1.5.2, `Optimize` recibe un `context`, lo revisa antes de cada unidad
y se detiene sin dar un plan a medias; la API le pone 10 s ([ADR-0029](../adr/0029-limites-de-la-api.md)).

Con el apoyo mínimo de la 2.1.2 los tiempos casi no cambian; con paradas de entrega sí suben. La comparación está en
[Restricciones, «Cuánto cuesta»](restricciones.md#cuánto-cuesta).

**No es el peor caso real** (medido en la 1.5.1): con cajas chicas de 30 tipos parecidos en una caja de 53', 1 020
unidades tardan 3,8 s y 3 000, 77 s. Acelerarlo es P-041.

La tabla completa, con la ocupación de cada caso y conjunto, es la línea base de la
[bitácora del 24 de diciembre](../bitacora/2026-12-24-linea-base.md).

Las dos mejoras de tiempo dan **exactamente los mismos planes**:

- **Recordar la pieza que no cupo** (`packer.noFit`). Las unidades de una pieza van seguidas; si una no cabe, la
  siguiente tampoco, porque no ha cambiado nada. El recuerdo se borra al colocar cualquier pieza, que puede dar el apoyo
  que faltaba. `TestRememberingWhatDidNotFitNeverChangesThePlan` compara los planes con y sin él.
- **Quitar repetidas sin un mapa** en `CargoItem.candidatesIn` (P-030): con a lo más seis candidatas basta revisar la
  lista.

Para los casos de la fase 1 alcanza: ninguno llega a 1 ms. Queda como idea un índice espacial (por ejemplo,
piezas agrupadas por franjas de `x`) para no revisar el traslape contra todas.

## §7 Ejemplo a mano: 3 piezas en un contenedor chico

Es el ejemplo que la sesión 1.3.3 convirtió en prueba: `Optimize` tiene que dar **exactamente** este plan. Hasta la 2.1.3,
`a` era `stackable: false`; ahora aguanta 10 kg, para que siga yendo primero y los pasos sean los mismos.

### La entrada

| Dato | Valor |
|---|---|
| Tramo | 1 000 (largo, x) × 500 (ancho, z) × 500 (alto, y) mm, sin margen |
| Puerta | 500 × 500 mm |
| `maxPayloadKg` | 1 000 kg |

| Pieza | L × A × H (mm) | Volumen | Peso | Orientaciones | Aguanta encima |
|---|---|---|---|---|---|
| `a` | 600 × 500 × 200 | 60 000 000 mm³ | 60 kg | `LWH`, `WLH` («este lado arriba») | **10 kg** |
| `b` | 500 × 400 × 300 | 60 000 000 mm³ | 40 kg | `LWH`, `WLH` | sin límite |
| `c` | 400 × 300 × 200 | 24 000 000 mm³ | 20 kg | las 6 | sin límite |

### Revisión previa (§5)

- `a`: `LWH` da 600 × 200 × 500 (dx × dy × dz) y cabe; `WLH` da 500 × 200 × 600 y no cabe (600 > 500 de ancho).
  `LWH` pasa la puerta (dz 500 ≤ 500, dy 200 ≤ 500). Orientaciones útiles: `LWH`.
- `b`: `LWH` = 500 × 300 × 400 y `WLH` = 400 × 300 × 500; las dos caben y pasan la puerta.
- `c`: las 6 caben y pasan la puerta.
- Ninguna pesa más que 1 000 kg y el total (120 kg) no se acerca al límite.

### Orden (§3)

`a` y `b` **empatan** en volumen (60 000 000 mm³): desempata el id y va primero `a`. Ninguna es
frágil: `a` aguanta poco, pero no cero. Orden: `a`, `b`, `c`.

### Variante 1, paso a paso

**Paso 0.** Puntos: `(0, 0, 0)`.

**Paso 1, pieza `a`.** En `(0, 0, 0)`, `LWH` es válida (está en el piso y no hay nada más). Se coloca:
`a` en `(0, 0, 0)`, medidas 600 × 200 × 500.

Puntos nuevos:

- F `(600, 0, 0)`: proyectado sobre −y y −z se queda igual (ya está en el piso y en `z = 0`).
- A `(0, 200, 0)`: sobre −x y −z se queda igual.
- L `(0, 0, 500)`: `z = 500` es la pared derecha y queda fuera del espacio (rango semiabierto), así que se descarta.

Puntos: `(0, 200, 0)` y `(600, 0, 0)`, ordenados por `(x, y, z)`.

**Paso 2, pieza `b`.**

| Punto | Orientación | Caja (x, y, z / dx × dy × dz) | ¿Válida? |
|---|---|---|---|
| `(0, 200, 0)` | `LWH` | 0, 200, 0 / 500 × 300 × 400 | No: `a` cargaría 40 kg y aguanta 10 (regla 5) |
| `(0, 200, 0)` | `WLH` | 0, 200, 0 / 400 × 300 × 500 | No: misma razón |
| `(600, 0, 0)` | `LWH` | 600, 0, 0 / 500 × 300 × 400 | No: termina en x = 1 100 > 1 000 |
| `(600, 0, 0)` | `WLH` | 600, 0, 0 / 400 × 300 × 500 | **Sí** |

Se coloca `b` en `(600, 0, 0)`, girada (`WLH`), medidas 400 × 300 × 500.

Puntos nuevos:

- F `(1 000, 0, 0)`: fuera (x = largo).
- A `(600, 300, 0)`: sobre −x viaja hacia la nariz. `a` no lo detiene, porque su rango en `y` es `[0, 200)` y el
  punto está en `y = 300`, así que llega a `(0, 300, 0)`. Sobre −z se queda en `(600, 300, 0)`.
- L `(600, 0, 500)`: fuera (z = ancho).

El punto `(600, 0, 0)` quedó dentro de `b` y se quita. Puntos: `(0, 200, 0)`, `(0, 300, 0)` y `(600, 300, 0)`.

**Paso 3, pieza `c`.**

| Punto | Orientación | ¿Válida? |
|---|---|---|
| `(0, 200, 0)` | las 6 | No: en todas, `a` cargaría 20 kg y aguanta 10 (regla 5) |
| `(0, 300, 0)` | las 6 | No: no tienen apoyo. Abajo está `a`, cuya cara de arriba está en y = 200, no en 300; `b` empieza en x = 600 y `c` mide a lo más 400 sobre `x`. Contacto 0 (regla 4) |
| `(600, 300, 0)` | `LWH` → 600, 300, 0 / 400 × 200 × 300 | **Sí:** dentro (x llega a 1 000, y a 500), sin traslape, apoyada en `b`, que no tiene límite |

Se coloca `c` en `(600, 300, 0)`, `LWH`, medidas 400 × 200 × 300. Ya no hay más unidades.

El punto `(0, 300, 0)` muestra por qué existe la regla 4: la proyección lo llevó hasta la nariz por encima de `a`,
pero ahí no hay nada a esa altura donde apoyarse.

### El plan

| Pieza | Esquina (x, y, z) | Orientación | Medidas (dx × dy × dz) |
|---|---|---|---|
| `a` | (0, 0, 0) | `LWH` | 600 × 200 × 500 |
| `b` | (600, 0, 0) | `WLH` | 400 × 300 × 500 |
| `c` | (600, 300, 0) | `LWH` | 400 × 200 × 300 |

```
 Vista desde arriba (y sale de la hoja)          Vista desde la derecha (z sale de la hoja)

 z=0   ┌─────────────────┬───────────┐          y=500 ┌─────────────────┬───────────┐
       │                 │ b  (c     │                │  (vacío: a no   │     c     │
       │        a        │   encima, │          y=300 │   aguanta a b   ├───────────┤
 z=300 │                 │   hasta   │                │   ni a c)       │           │
       │                 │   z=300)  │          y=200 ├─────────────────┤     b     │
       │                 │           │                │        a        │           │
 z=500 └─────────────────┴───────────┘          y=0   └─────────────────┴───────────┘
       x=0             600         1 000              x=0             600         1 000
```

- Colocadas: 3 de 3; ninguna sobredimensionada; sin unidades sin colocar.
- Volumen cargado: 60 000 000 + 60 000 000 + 24 000 000 = 144 000 000 mm³, de 250 000 000: **57,6 %**.
- Peso cargado: 120 kg de 1 000: **12 %**.

### Variante 2 y elección

Con las orientaciones al revés, `a` y `b` quedan igual: `a` solo tiene una útil, y a `b` le pasa lo mismo que en la
variante 1 (en `(0, 200, 0)` pesa de más para `a`, y en `(600, 0, 0)` solo cabe `WLH`). `c` llega al mismo punto,
`(600, 300, 0)`, pero recorre su lista invertida: `HWL`, `WHL`, `HLW`, `LHW`, `WLH`, `LWH`. Ahí solo quedan 200 mm de
alto, así que gana la primera que mide 200 sobre `y`:

| Orientación de `c` (lista invertida) | dx × dy × dz | ¿Cabe en (600, 300, 0)? |
|---|---|---|
| `HWL` | 200 × 400 × 300 | No: y llega a 700 |
| `WHL` | 300 × 400 × 200 | No: y llega a 700 |
| `HLW` | 200 × 300 × 400 | No: y llega a 600 |
| `LHW` | 400 × 300 × 200 | No: y llega a 600 |
| `WLH` | 300 × 200 × 400 | **Sí** |

En la variante 2, `c` queda en `(600, 300, 0)` con `WLH`, 300 × 200 × 400. El volumen y el peso son los mismos y no
hay sobredimensionadas, así que **gana la variante 1** por el último desempate (§4).

Las variantes 3 y 4 dan aquí lo mismo que la 1 y la 2, porque por área de base el orden también es `a`, `b`, `c`
(300 000, 200 000 y 120 000 mm²). Desde la sesión 1.4.4, `Optimize` ni siquiera corre de la 2 en adelante con esta
carga: la 1 ya colocó las tres piezas sin rebasar.

## §8 Qué queda fuera de la fase 1

El diseño de las cuatro restricciones del sprint 2.1 está en [Restricciones del patio](restricciones.md), y las cuatro ya están en
el motor: apoyo mínimo, apilado, orden de descarga y peso por eje.

| Regla | Qué falta | Dónde llega |
|---|---|---|
| Centro de gravedad | Límites y reparto a lo ancho y a lo alto | Fase 3 |
| Búsqueda de verdad | Metaheurística en paralelo con tiempo límite | Sprint 2.2 |

## Dónde está en el código

Todo vive en `backend/internal/engine` (sesiones 1.3.2 a 1.3.4); los comentarios del código citan las secciones de
aquí.

| Sección | Pieza | Archivo |
|---|---|---|
| Entrada | `Optimize(ctx context.Context, in EngineInput) (LoadPlan, error)`: valida, revisa, corre las variantes y elige | `optimize.go` |
| §1 | `newPacker` (un punto inicial por tramo), `packer.sectionAt` (en qué tramo cae una `x`), `packer.addPoints`, `projectDown`, `projectBack`, `projectLeft`, `sortPoints` | `extreme_points.go` |
| §1 | `Box.containsPoint` (punto dentro de una caja, semiabierto) | `box.go` |
| §2 | `Section.spaceFor` (el tramo, con su margen si le toca a la pieza) y `Section.centeredZ` | `container.go` |
| §2 | `packer.best` (la primera candidata normal válida gana) y `packer.overlaps` (regla 3) | `extreme_points.go` |
| §2 | `constraint`, `activeConstraints`, `minSupport` (regla 4), `stacking` (regla 5), `delivery`, `axleLimits` y `packer.checkConstraints` | `constraint.go`, `support.go`, `stacking.go`, `delivery.go`, `axles.go`, `extreme_points.go` |
| §2 | `CargoItem.candidatesIn`: las candidatas en un punto, con las orientaciones útiles en el orden de la variante | `candidates.go` |
| §3 | `expandUnits`, `byVolume`, `byBaseArea`, `byWeight`, `fragileLast`, `sortedBy` y `sortUnits` | `units.go` |
| §4 | `variants`, `variantsFor`, `runPass` y `packer.betterThan` | `optimize.go` |
| §5 | `precheckItem` (revisión previa por pieza) y `packer.pack` (peso restante y espacio) | `precheck.go`, `extreme_points.go` |
| §5 | `checkAccounting`: cada unidad exactamente una vez; si no, `ErrPlanAccounting` (P-026) | `optimize.go` |
| Salida | `packer.shiftLoad`: recorre la carga de cada tramo si los ejes lo piden | `extreme_points.go` |
| Salida | `computeMetrics`: el resumen del plan (colocadas, no colocadas, peso, volumen y las dos ocupaciones como fracciones) y `fraction` | `metrics.go` |
| §7 | `TestOptimizeHandExampleMatchesDocument` y `TestAddPointsMatchesHandExample` | `optimize_test.go`, `extreme_points_test.go` |

**Sobre `Candidates`.** Recorre `c.Orientations()` en el orden de la pieza y no revisa la puerta. El algoritmo usa
`candidatesIn`, que recibe la lista de orientaciones útiles (§5) ya en el orden de la variante. Con dos orientaciones
que dan la misma caja (una pieza de 1 000 × 1 000 × 500, con `LWH` y `WLH`), se queda la primera **de esa lista**,
así que en la variante 2 sale `WLH`. `Candidates` sigue igual por fuera y llama a `candidatesIn` con
`c.Orientations()`.

**Pruebas que amarran el diseño:** `TestOptimizeMatchesCaseFixtures` corre los 45 fixtures de
`engine/fixtures/casos/`, todos dan su `.expect.json` y cada plan pasa revisiones físicas escritas aparte del
algoritmo. `TestOptimizeCS006SecondVariantWins` deja escrito por qué se prueban las
orientaciones al revés, y `TestBaseAreaVariantWinsWhenVolumeOrderLosesSpace`, por qué se ordena también por área.

Las métricas del plan (`LoadPlan.Metrics`) las calcula `computeMetrics` al final de `Optimize`, a partir del plan
elegido y no de las sumas del algoritmo: la misma función revisa los 33 ejemplos de salida del contrato
(`TestComputeMetricsMatchesContractExamples`). `volumeUtilization` divide entre el volumen **nominal** de los tramos,
sin el margen, así que pasa de 1 cuando hay piezas `outOfGauge`; `weightUtilization` divide entre `maxPayloadKg`.
`TestOptimizeMetricsMatchCS001ByHand` compara CS-001 con la cuenta a mano.
