# Restricciones del patio

Que las piezas quepan no basta: el plan tiene que poder cargarse, viajar y descargarse. Este documento describe cómo
entran al motor cuatro reglas del patio: apoyo, apilado, orden de descarga y peso por eje. Se diseñó en la sesión 2.1.1,
antes de escribir código, y se programó en las sesiones 2.1.2 a 2.1.5: **las cuatro ya están en el motor.** La decisión y sus
alternativas están en el [ADR-0035](../adr/0035-restricciones-del-motor.md).

Usa el vocabulario de [Puntos extremos](puntos-extremos.md): una **candidata** es una pieza puesta en un punto con una
orientación.

## La idea en una frase

El algoritmo sigue proponiendo candidatas y cada restricción contesta una sola pregunta: **¿la carga sigue siendo
válida si pongo esta pieza aquí?**

```text
 por cada unidad, en orden ◄───────────────── ① ordenar (por entrega; lo frágil al final)
   por cada punto y orientación:
     ¿cabe dentro del equipo y sin encimarse?   no ──► siguiente candidata
     ② ¿la permite cada restricción activa?     no ──► siguiente candidata, y se anota el motivo
        apoyo → apilado → entrega → ejes
     sí ──► colocar
 al terminar la pasada ◄───────────────────── ③ recorrer la carga (solo ejes)
```

Dos reglas se quedan en el algoritmo porque son geometría y no cambian con la carga: no salirse del equipo y no
encimarse. Las reglas 4 y 5 de [Puntos extremos §2](puntos-extremos.md) (nada flota, nada encima de lo no apilable)
son las restricciones de apoyo y de apilado.

## La interfaz

Está en `backend/internal/engine/constraint.go`:

```go
// placedPiece es una pieza en su lugar, con lo que las restricciones necesitan saber de ella.
type placedPiece struct {
	box        Box
	weightKG   int64
	maxOnTopKG int64 // cuánto aguanta encima; noTopLimit si no tiene límite
	stop       int64 // en qué parada baja; noStop si no lo dice
	section    int   // en qué tramo del equipo está
}

// constraint es una regla que la carga debe cumplir.
type constraint interface {
	// Check dice por qué no se puede agregar next a load, o "" si se puede.
	Check(load []placedPiece, next placedPiece) UnplacedReason
}
```

- **Un solo método.** Regresa el motivo, y `""` significa «permitida», igual que `itemCheck.reason` en la revisión previa.
- **Sin memoria.** Todo lo que necesita llega en `load` y `next`; lo fijo (el porcentaje, los apoyos) va en los campos del
  struct y no cambia. Por eso la misma restricción se podrá usar desde varias goroutines en el sprint 2.2.
- **En minúscula.** Solo la usa el motor por dentro, igual que `unitOrder`.

Una regla nueva es un tipo con ese método, agregado a la lista de `activeConstraints`. El algoritmo no cambia.

`placedPiece` crece con cada regla que lo necesite: la 2.1.3 cambió `stackable` por el peso y lo que aguanta encima, la
2.1.4 agregó la parada y la 2.1.6, el tramo.

### Dos interfaces opcionales

Rechazar lugares no alcanza para dos reglas. Se comprobó con un prototipo:

| Caso | Solo rechazando | Con ayuda |
|---|---|---|
| CS-022, tres entregas | **8 de 24:** las de Colima entran primero, se van al fondo y ya no se puede poner nada delante | 24 de 24, si las piezas se ordenan por parada |
| CS-023, rollos de acero | **2 de 3:** el tercero sobrecarga el apoyo delantero y no hay puntos más atrás que probar | 3 de 3, si la carga se recorre hacia la puerta |

Por eso una restricción puede tener, además, uno de estos métodos. `unitSorter` está desde la 2.1.4 y `loadShifter`,
desde la 2.1.5.

```go
// unitSorter lo cumple una restricción que necesita su propio orden de colocación.
type unitSorter interface {
	Compare(a, b unit) int
}

// loadShifter lo cumple una restricción que recorre la carga hacia la puerta.
type loadShifter interface {
	Shift(load []placedPiece) [maxSections]int64 // milímetros, por tramo
}
```

El motor pregunta con una aserción de tipo ([capítulo 07](../aprendizaje/go/07-interfaces.md), §8):

```go
if sorter, ok := c.(unitSorter); ok { // constraint.go, sorterOf
	return sorter
}
```

Así, el apoyo y el apilado no cargan con métodos vacíos. La pregunta se hace una vez por plan, no por cada candidata.

### Cuidado: la pieza nueva puede quedar debajo

Las piezas no siempre se colocan de abajo hacia arriba: una puede entrar en el hueco que quedó bajo otra. `Check` revisa
siempre los dos sentidos: qué le pasa a `next` y qué les pasa a las que ya estaban. En la fase 1 esto causó un error real
([ADR-0028](../adr/0028-banco-de-pruebas.md)).

## Las cuatro restricciones

### Apoyo (sesión 2.1.2)

**Regla:** una pieza que no está en el piso tiene apoyada al menos `minSupportPercent` de su base. Se suman todos los
contactos (`Box.Contact`) y se compara con enteros:

```text
área apoyada × 100 ≥ minSupportPercent × área de la base
```

**Si no se indica, 70 %.** Con más de la mitad de la base apoyada, el centro de la base siempre queda entre los apoyos.
Si quedara fuera, una línea recta por el centro dejaría todo el apoyo de un solo lado, y cada lado es exactamente la
mitad del rectángulo. Una pieza con el peso parejo, entonces, no se voltea al ponerla. Los 20 puntos de más son margen
para pesos disparejos.

El 70 % es un **supuesto**, sin norma que lo respalde: se valida en el periodo de pruebas. Tampoco garantiza que la pieza
aguante un frenado; para eso están los amarres.

Colocar más piezas nunca le quita apoyo a otra, así que basta revisar a la nueva.

**En el código:** `minSupport` en `support.go`. En el piso siempre pasa. El validador hace la misma cuenta aparte y separa
dos códigos: `FLOATING`, sin nada debajo, e `INSUFFICIENT_SUPPORT`, con menos del mínimo.

**El caso:** [CS-030](../casos/restricciones/apoyo/cs-030-perfiles-que-vuelan-sobre-su-base.md). Unos perfiles apoyan justo
el 60 % sobre una caja: con 70 no se colocan y con 60 sí.

### Apilado (sesión 2.1.3)

**Regla:** ninguna pieza carga encima más de lo que aguanta.

| Lo que dice la entrada | Cuánto aguanta |
|---|---|
| `stackable: false` | 0 kg, aunque traiga `maxLoadOnTopKg` |
| `maxLoadOnTopKg` | Ese peso |
| Nada | Sin límite |

Cuenta **todo** lo que está arriba, no solo lo que toca. Cada pieza reparte hacia abajo su peso más el que carga, en
proporción al área de contacto y redondeado hacia arriba al gramo:

```text
        ┌────────────────────┐
        │     C, 100 kg      │      C toca a A en 600 000 mm² y a B en 400 000 mm²
        ├────────────┬───────┤
        │     A      │   B   │      A carga 100 × 600 000 / 1 000 000 = 60 kg
        └────────────┴───────┘      B carga 100 × 400 000 / 1 000 000 = 40 kg
```

Si encima de C hubiera otra de 50 kg, C repartiría 150: 90 a A y 60 a B.

- **Es una aproximación:** reparte por área, no por equilibrio de fuerzas.
- **El motor y el validador usan la misma fórmula, escrita dos veces.** Se redondea cada reparto, no la suma; si no, los
  dos darían números distintos.
- **El reparto va en gramos,** aunque los datos vengan en kilos. En kilos, cada parte subía al kilo siguiente en cada
  nivel: con ocho niveles cruzados de cajas de 1 kg, la del centro carga 7,5 kg y salían 28; ahora salen 7,507.
- **Si el límite es justo lo que hay encima, unos gramos de redondeo pueden rechazarla.** Pasa solo cuando el peso se
  divide y se vuelve a juntar: 120 kg repartidos en tercios llegan abajo como 120,001. Se queda del lado seguro.
- **«Frágil siempre arriba» no necesita otro campo:** es una pieza que aguanta 0 kg.
- **Solo se revisan la pieza nueva y las que quedan debajo de ella,** en cualquier nivel. A las demás no les agrega peso;
  si acaso se lo quita, cuando ayuda a sostener una pieza que antes cargaban ellas solas.

**En el código:** `stacking` en `stacking.go`. Entra a la lista solo si alguna pieza tiene límite. `pile.onTopGrams` calcula
cuánto carga una pieza preguntándole a cada una de las que tiene encima ([capítulo 05b](../aprendizaje/go/05b-funciones-como-valores.md),
§8). El validador llega a lo mismo por otro camino: recorre el plan de arriba hacia abajo y va sumando. Separa dos
códigos: `ON_NON_STACKABLE`, algo sobre una pieza `stackable: false`, y `TOP_LOAD_EXCEEDED`, más peso que `maxLoadOnTopKg`.

**El caso:** [CS-031](../casos/restricciones/apilado/cs-031-el-peso-se-acumula-hacia-abajo.md). Cajas de 500 kg que caben en
tres niveles: si cada una aguanta 600 kg, solo se hacen dos; con 1 000, los tres.

#### Lo frágil se coloca al final

Una pieza que no aguanta nada cierra todo el espacio que tiene arriba. Por eso las cuatro variantes la dejan para el
final (`fragileLast` en `units.go`): primero se arma el piso con lo que sí aguanta. Con paradas de entrega cambia:
[El orden de colocación](#el-orden-de-colocación).

Ocupación media de 36 cargas BR con un tercio de los tipos marcados como frágiles, medida con un prototipo:

| Conjunto | Por tamaño, sin distinguir | Lo frágil al final |
|---|---|---|
| BR1 | 53,9 % | **61,8 %** |
| BR7 | 59,0 % | **69,5 %** |
| BR15 | 57,2 % | **65,9 %** |

En otras 100 cargas ganó en 85, empató en 11 y perdió en 4, por 2,5 puntos a lo más. Si ninguna pieza es frágil, el orden
no cambia. Una pieza que aguanta poco, aunque sea 1 kg, no cuenta como frágil y sigue en su lugar por tamaño.

### Orden de descarga (sesión 2.1.4)

**Regla:** al llegar a una parada, su carga sale sin mover la de las siguientes. `deliverySequence: 1` baja primero.

**Qué es estorbar.** Una pieza le estorba a otra si baja en una parada posterior y además:

1. está **apoyada en ella**, aunque sea 1 mm; o
2. está **en su salida**: entre ella y la puerta, compartiendo ancho, y con alguna parte más abajo que su cara de arriba.

```text
 vista de lado, puerta a la derecha

               ┌──────┐
               │  A   │                    A no estorba: empieza a la altura de la cara de arriba
 ┌──────────┐  └──────┘
 │ parada 1 │ - - - - - - - - ► puerta
 ├──────────┤            ┌──────┐
 │ parada 1 │            │  B   │          B sí estorba a las dos, aunque sea más baja que la de arriba
 └──────────┴────────────┴──────┴──── piso
```

- **La salida cuenta desde el piso.** El montacargas no pasa sobre una tarima ajena, aunque sea baja y la pieza de arriba
  salga derecho. Exigirlo cuesta menos de un punto de ocupación.
- **Tocarse de lado no estorba:** si no comparten ancho, cada una sale por su carril.
- **Lo que está debajo no estorba,** aunque se asome hacia la puerta: la pieza sale por encima de su propio apoyo.

**Sin puerta** (plataforma, flat rack), cada pieza sale por la izquierda o por la derecha y **basta un lado libre**. La
cuenta es la misma, con el largo en lugar del ancho.

**Sin `deliverySequence`,** cuando otras piezas sí lo traen, baja después de todas: va al fondo y no estorba a nadie si
queda ahí. Si toda la carga baja en la misma parada, o ninguna dice la suya, la restricción no entra a la lista.

**Límites:**

- **Una pieza larga puede dejar carga ajena por delante.** Lo que está debajo no estorba, por mucho que se asome. Si un mueble
  va al fondo sobre un paquete de 7 m de otra parada, el motor lo acepta; sobre dos paquetes de 3,5 m, lo rechaza, aunque el
  montacargas tenga los mismos 4 m por delante. Rechazar cualquier saliente sería peor: 1 mm bastaría para bloquear una caja
  sobre su tarima. Cuánto se puede asomar se pregunta en las pruebas con cargas reales (P-078).
- Un open top que se descarga por el techo no lleva puerta en el contrato, así que se trata como plataforma. Es más
  estricto de lo necesario.
- En una plataforma se supone que los dos lados sirven. En la calle, a veces solo uno.
- No mira si queda lugar para maniobrar: solo si algo tapa la salida.

**En el código:** `delivery` en `delivery.go`. `blockedBy` dice qué salidas de una pieza tapa otra, y `Check` lo pregunta
en los dos sentidos: qué le tapan a la nueva y qué tapa ella. El validador reporta `BLOCKS_DELIVERY` en la pieza que no puede salir.

**Los casos:** [CS-022](../casos/restricciones/multidestino/cs-022-tres-destinos-lifo.md), tres destinos en una caja, y
[CS-032](../casos/restricciones/multidestino/cs-032-salida-tapada-por-otra-entrega.md): la misma carga deja una pieza
fuera en una caja seca y cabe completa en una plataforma.

#### El orden de colocación

Primero van las piezas de la última parada, para que queden al fondo; dentro de cada parada manda el orden de la variante.
Es la interfaz opcional `unitSorter`.

**Lo frágil y las paradas piden órdenes distintos:** si lo frágil va al final de todo, lo de la última parada puede quedar
junto a la puerta; si va al final de su parada, cierra el espacio que tiene arriba antes de tiempo. Se midió con 3 paradas
al azar y un tercio de los tipos frágiles:

| Conjunto | No cabe todo: ocupación por parada | Lo frágil al final de todo | Holgada: completas por parada, de 20 | Lo frágil al final de todo |
|---|---|---|---|---|
| BR1 | 48,2 % | **61,7 %** | **11** | 10 |
| BR5 | 48,6 % | **61,4 %** | **8** | 1 |
| BR10 | 49,7 % | **64,2 %** | **4** | 0 |

Ninguno gana siempre, así que **se prueban los dos** y se queda el mejor plan: ocho variantes en vez de cuatro, solo
cuando hay paradas y piezas frágiles (`variantsFor` en `optimize.go`).

**Si no cabe todo, tiende a quedar fuera lo de la primera entrega,** porque se coloca al último. El motor no sabe cuál
entrega urge más: maximiza el volumen.

### Peso por eje (sesión 2.1.5)

El equipo se apoya en dos puntos, como una tabla sobre dos caballetes: en un semirremolque, el perno rey (que carga
sobre el tracto) y los ejes traseros. Mientras más cerca de un caballete queda una pieza, más carga ese.

```text
  nariz                                                            puerta
  ├────────────────────────── caja ──────────────────────────────────┤
       ▲                                                 ▲
    apoyo A (perno rey)                           apoyo B (ejes traseros)
      x = xA                                          x = xB
```

Con el peso total `W` y el centro de cada pieza sobre `x`:

```text
carga en B = suma de peso × (centro − xA) / (xB − xA)
carga en A = W − carga en B
```

**Regla:** ninguno de los dos pasa de su máximo. **El motor no conoce la NOM-012** ([ADR-0016](../adr/0016-que-rechaza-el-motor.md)):
recibe dónde está cada apoyo y cuánta **carga** admite (`axleSupports`), ya descontadas las taras. Quien llama hace esa
cuenta, igual que con `maxPayloadKg`; la fórmula y las fuentes están en
[Equipos y normas](equipos-y-normas.md#de-la-norma-a-axlesupports).

**Recorrer la carga.** Si todas las piezas avanzan lo mismo hacia la puerta, nada se encima, nada pierde apoyo y nadie
estorba a nadie: solo cambia el peso por eje. Por eso `Check` acepta una candidata si **algún** corrimiento, de cero al
espacio que queda libre, cumple los dos límites. Al terminar, `Shift` da el corrimiento más chico que cumple y el motor lo
aplica a toda la carga.

**Basta una cuenta,** sin probar milímetro por milímetro. Al recorrer la carga, su peso pasa de A a B siempre al mismo ritmo,
así que el corrimiento que apenas alivia a A es también el que menos carga a B. Si con ese B se pasa o la carga ya no cabe,
ningún otro sirve. Una prueba compara la cuenta con probar todos los corrimientos en 3 000 cargas al azar.

**CS-023 a mano,** con los límites de la Tabla A-2 y taras y ejes traseros supuestos (`xA` = 914, `xB` = 13 000, máximos de
15 979 y 15 040 kg):

| | Centros de los 3 rollos de 8 000 kg (mm) | Apoyo A | Apoyo B |
|---|---|---|---|
| Pegados a la nariz | 750, 2 250, 3 750 | **21 347 kg** (se pasa) | 2 653 kg |
| Recorridos 2 704 mm | 3 454, 4 954, 6 454 | 15 977 kg | 8 023 kg |

**Los límites se comparan sin dividir,** con enteros: justo en el máximo cumple y cualquier fracción de más no. En
`metrics.axleLoads` las cargas van al kilo más cercano, y las dos suman siempre el peso del plan.

**Límites de esta regla:**

- **Deja un hueco en la nariz,** que en el patio se calza para que la carga no se mueva. El plan todavía no lo avisa.
- **Recorre la carga, no la reacomoda.** Si la carga llena el largo, no hay hacia dónde moverla, y alguna pieza puede quedar
  fuera aunque otro acomodo sí cumpliera. En el ejemplo `53dv-axle-limits`, un panel largo queda al frente, los rollos atrás,
  y el tercero ya no entra. Eso le toca a la búsqueda del sprint 2.2 (P-070).
- **No hay carga mínima.** Un peso delante del apoyo A le quita peso al B: un solo rollo pegado a la nariz deja −109 kg.
  `axleLoads` lo muestra tal cual y el motor lo acepta, porque no encontramos una fuente que fije un mínimo.
- **El tracto cuenta como un solo apoyo.** El perno rey reparte su carga entre el eje direccional y los motrices según dónde va
  la quinta rueda. El motor compara con la suma de los dos, así que no nota si uno se pasa y el otro no.
- **Con varios tramos, la cuenta puede ser un poco estricta** (ver abajo).

**Con varios tramos** ([ADR-0037](../adr/0037-varios-tramos-uno-detras-de-otro.md)) cada tramo recorre su propia carga, porque
una pieza no puede cruzar el escalón. Dos piezas de tramos distintos nunca comparten largo, así que ninguna choca con la otra,
la sostiene ni le tapa un lado, aunque se muevan distinto.

Se empieza por el tramo de atrás y se recorre solo lo que falta para aliviar al apoyo A; si no alcanza el espacio, sigue el
anterior. Ejemplo, con apoyos en 0 y 8 000 mm y un máximo de 1 200 kg en A:

| | `arriba`, 1 000 kg en el tramo alto, que llena | `abajo`, 1 000 kg en el tramo bajo | Apoyo A |
|---|---|---|---|
| Sin recorrer | centro en 1 500 | centro en 4 000 | **1 312,5 kg** (se pasa) |
| Recorrida solo la de abajo, 900 mm | 1 500 | 4 900 | 1 200 kg |

Si todo se recorriera lo mismo, la pieza de arriba, que no tiene hacia dónde moverse, detendría a la de abajo.

Se avanza de milímetro en milímetro, y el último casi siempre alivia un poco de más. Si los dos apoyos quedan casi en su
límite, otra combinación de tramos podría cumplir y ésta no. La diferencia es a lo más lo que pasa de un apoyo a otro al
avanzar 1 mm un tramo, unos kilos. `TestSectionShiftMatchesTryingAll` lo comprueba contra todas las combinaciones.

## Qué motivo lleva la pieza que no se coloca

Las restricciones se consultan siempre en el mismo orden: apoyo, apilado, entrega y ejes. Si ninguna candidata pasa, el
motivo es el de **la que llegó más lejos**:

| Motivo | Qué significa |
|---|---|
| `NO_SPACE_AVAILABLE` | No hay hueco con apoyo suficiente y donde se pueda apilar |
| `DELIVERY_ORDER_BLOCKED` | Sí hay hueco, pero en todos estorbaría a otra entrega, u otra le estorbaría |
| `AXLE_LIMIT_EXCEEDED` | Hay hueco que no estorba, pero pasa el límite de un apoyo |

En el contrato, los dos últimos van después de `NO_SPACE_AVAILABLE` y antes de `TIME_LIMIT_REACHED`. El apoyo y el apilado
no llevan motivo propio: para quien planea, los dos significan que no hubo dónde ponerla.

El recuerdo de la pieza que no cupo (`packer.noFit`) sigue siendo exacto, porque `Check` solo depende de lo colocado. Junto
a ella se recuerda el motivo (`noFitReason`). `constraint_test.go` prueba la elección con restricciones falsas.

## Qué cambia en el contrato

Todo entra en la versión **0.3.0**, que se va completando durante el sprint 2.1:

| Campo | Dónde | Sesión | Notas |
|---|---|---|---|
| `minSupportPercent` | `EngineInput`, opcional | 2.1.2 | Entero de 1 a 100; 70 si no viene |
| `maxLoadOnTopKg` | `CargoItem`, **ya existe** | 2.1.3 | Ya no está reservado; con `stackable: false` cuenta como 0 |
| `deliverySequence` | `CargoItem`, **ya existe** | 2.1.4 | Ya no está reservado; sin él, la pieza baja al último |
| `DELIVERY_ORDER_BLOCKED` | `UnplacedReason` | 2.1.4 | |
| `axleSupports` | `Container`, opcional | 2.1.5 | Exactamente dos apoyos, del frente hacia la puerta: `id`, `xMm` (de −10 000 a 60 000) y `maxLoadKg` (de 1 a 200 000). En un camión rígido el delantero queda antes de la caja, con `xMm` negativo |
| `AXLE_LIMIT_EXCEEDED` | `UnplacedReason` | 2.1.5 | |
| `axleLoads` | `Metrics`, opcional | 2.1.5 | `supportId` y `loadKg` de cada apoyo, en el mismo orden. Puede ser negativa; la usan el PDF (2.5) y el validador |
| `indivisible` | `CargoItem`, opcional | 2.1.5b | `false` si no viene. No es una restricción: dice qué pieza puede usar el margen del tramo ([puntos extremos §2](puntos-extremos.md#quién-puede-usar-el-margen)) |


**El validador** recalcula las cuatro reglas desde el plan, sin código del motor. Con el plan final puede comprobar que
se cumplen, pero no que faltaba un hueco. Sí puede desmentir un motivo imposible: `DELIVERY_ORDER_BLOCKED` sin paradas
distintas, o `AXLE_LIMIT_EXCEEDED` sin apoyos.

## Cuánto cuesta

### Las cuatro, con el prototipo

Medido en la sesión 2.1.1 en un Apple M4, con muestras cortas (en las cargas grandes, una sola corrida). Sirve para
comparar columnas, no como línea base: con las restricciones apagadas ya tarda la mitad más que el motor real (3,2 s
contra 2,1 s con 1 000 piezas distintas).

| Carga | Sin restricciones | Apoyo 70 % | Apilado | Entrega | Las cuatro |
|---|---|---|---|---|---|
| BR1, problema 65 (476 unidades) | 93 ms | 91 ms | 270 ms | — | — |
| 1 000 unidades, 100 tipos | 0,53 s | 0,56 s | 0,61 s | 1,9 s | 2,6 s |
| 1 000 piezas distintas | 3,2 s | 3,5 s | 3,3 s | **7,0 s** | 6,3 s |

Las instancias BR no traen paradas, por eso no hay dato de entrega. Los ejes no costaron tiempo medible, pero en estas cargas nunca rechazaron nada; con
cargas que sí rechazan se midieron en la 2.1.5 ([abajo](#los-ejes-en-el-motor)).

- **Preguntar cuesta poco.** `Check` solo corre con candidatas que ya caben, y cada pregunta recorre las piezas una vez.
  El apilado es la excepción: el prototipo comparaba todas contra todas.
- **Lo caro es que cambie el acomodo.** Al ordenar por parada, el motor coloca otras piezas y busca más. Con 1 000 piezas
  distintas, el prototipo llegaba a 7 de los 10 segundos que permite la API (P-041).
- **Una restricción que no se usa no se agrega a la lista:** la entrega, solo si hay al menos dos paradas; los ejes, solo
  si vienen los apoyos; el apilado, solo si alguna pieza tiene límite.
- **`placedPiece` tiene que ser chica.** El prototipo guardaba ahí la pieza completa (`CargoItem`), y ese es casi todo lo
  que cambia en el ciclo más usado: es la causa probable de la mitad más de tiempo.

**En ocupación,** el apoyo mínimo es el que cuesta. Media de las 1 500 instancias BR, también con el prototipo:

| Apoyo mínimo | Más que cero (fase 1) | 51 % | **70 %** | 80 % | 100 % |
|---|---|---|---|---|---|
| Ocupación | 79,83 % | 77,87 % | **76,96 %** | 76,27 % | 75,02 % |

Los 36 fixtures que había entonces colocan las mismas unidades con cualquiera de esos valores.

### El apoyo, en el motor

Medido en la sesión 2.1.2 con `BenchmarkOptimize` (Go 1.27, Apple M4, tres muestras) antes y después del cambio, con 70 %:

| Carga | Tiempo antes | Con apoyo | Ocupación antes | Con apoyo |
|---|---|---|---|---|
| CS-001 (21 unidades) | 0,061 ms | 0,061 ms | 99,96 % | 99,96 % |
| Sintética que cabe completa (100) | 3,6 ms | 5,9 ms | 17,63 % | 17,63 % |
| BR7, problema 9 (129) | 8,1 ms | 6,3 ms | 82,46 % | 76,37 % |
| BR1, problema 65 (476) | 55 ms | 49 ms | 86,80 % | 85,97 % |
| Sintética, 100 tipos de 10 piezas (1 000) | 337 ms | 345 ms | 85,97 % | 84,46 % |
| Sintética, 1 000 piezas distintas | 2,03 s | 2,15 s | 78,64 % | **69,48 %** |

- **El tiempo sube o baja según la carga,** porque el acomodo es otro. `placedPiece` chica evitó la mitad más de tiempo del
  prototipo.
- **La ocupación baja más mientras más variada es la carga.** Lo más probable es que, con alturas
  distintas, pocas piezas formen una superficie pareja donde apoyar otra.

Media por conjunto de las BR, de 3 tipos de caja (BR1) a 100 (BR15):

| Conjunto | Solo sin flotar | Con 70 % | Diferencia |
|---|---|---|---|
| BR1 | 84,34 % | 83,70 % | −0,64 |
| BR5 | 81,50 % | 80,93 % | −0,57 |
| BR10 | 77,91 % | 73,60 % | −4,31 |
| BR15 | 77,07 % | 71,12 % | −5,95 |
| **Las 1 500** | **79,83 %** | **76,96 %** | **−2,87** |

La línea base es `engine/baseline/2026-12-25-br.csv`. Es contra lo que se comparará la búsqueda del sprint 2.2, que
puede recuperar parte de lo perdido: hoy el motor no busca superficies parejas, solo rechaza las que no alcanzan.

### El apilado, en el motor

Medido en la sesión 2.1.3 con `BenchmarkOptimize` (Go 1.27, Apple M4, tres muestras). Las dos cargas son las de la tabla
anterior con pesos de 1 a 18 kg y un límite en cada pieza, de 0 a 4 veces su peso, así que sí se rechazan lugares:

| Carga | Sin límites | Con límites | Ocupación sin límites | Con límites |
|---|---|---|---|---|
| BR1, problema 65 (476) | 45 ms | 176 ms | 85,97 % | 30,79 % |
| Sintética, 1 000 piezas distintas | 1,95 s | 2,2 s | 69,48 % | 68,29 % |
| Cajas chicas, 20 tipos de 100 (2 000) | 9,7 s | **17,7 s** | 79,57 % | 67,98 % |

La última no está en el benchmark: se midió aparte, con un límite de 60 kg en todas las cajas y una sola corrida.

- **Una carga sin límites no paga nada:** las 1 500 BR dan exactamente los planes de la línea base, y los tiempos de las
  demás cargas quedaron igual.
- **BR1 pierde tanta ocupación por los límites que le tocaron:** dos de sus tres tipos de caja, 327 de las 476 unidades, no
  aguantan nada encima. Es una carga extrema a propósito, para que se rechacen muchos lugares.
- **Muchas cajas chicas con límites pasan de los 10 segundos de la API,** que responde 504. Sin límites ya quedan en la
  orilla. Acelerar el motor le toca a la sesión 2.2.1 (P-041).

### La entrega, en el motor

Medido en la sesión 2.1.4 (Go 1.27, Apple M4), con cada tipo de pieza en una de tres paradas al azar. Las 1 000 piezas
distintas son de `BenchmarkOptimize`; las cajas chicas son una carga parecida a la del apilado, medida aparte y una sola vez:

| Carga | Sin paradas | 3 paradas | 3 paradas y un tercio de frágiles |
|---|---|---|---|
| Sintética, 1 000 piezas distintas | 2,0 s · 69,5 % | 3,3 s · 62,3 % | 8,6 s · 59,8 % |
| Cajas chicas, 20 tipos de 100 (2 000) | 4,9 s · 89,3 % | **13,5 s** · 87,2 % | **19,4 s** · 85,3 % |

- **Una carga de una sola parada no paga nada:** las 1 500 BR dan los planes de la línea base.
- **Con frágiles se duplican las pasadas,** y 1 000 piezas distintas quedan cerca de los 10 segundos de la API. Las 2 000
  cajas chicas los pasan y responden 504 (P-041).
- **El validador tarda 25 ms con 2 000 piezas y 0,35 s con 10 000,** contra 16 y 68 ms sin paradas: compara cada pieza con
  todas las demás.

**En ocupación,** la entrega cuesta más mientras más variada es la carga. Medias de 15 cargas por conjunto con 3 paradas al
azar, con el prototipo de la 2.1.4:

| Conjunto | Sin paradas | Por la puerta | Por los lados |
|---|---|---|---|
| BR1 | 83,9 % | 81,4 % | 82,1 % |
| BR5 | 80,3 % | 76,4 % | 75,3 % |
| BR10 | 74,3 % | 65,8 % | 65,6 % |
| BR15 | 71,8 % | 63,6 % | 63,1 % |

### Los ejes, en el motor

Medido en la sesión 2.1.5 (Go 1.27, Apple M4), con pesos de 1 a 18 kg y dos apoyos con un máximo bajo, para que se rechacen
muchas piezas. Las dos primeras están en `BenchmarkOptimize`; las cajas chicas se midieron aparte y una sola vez:

| Carga | Sin apoyos | Con apoyos | Rechazadas por los ejes |
|---|---|---|---|
| BR1, problema 65 (476) | 46 ms · 86,0 % | 5 ms · 48,3 % | 280 |
| Sintética, 1 000 piezas distintas | 2,0 s · 69,5 % | 1,6 s · 62,4 % | 416 |
| Cajas chicas, 20 tipos de 100 (2 000) | **30,5 s** · 73,9 % | 4,4 s · 45,4 % | 1 130 |

- **Los ejes no alargan el cálculo:** al quedar menos piezas colocadas, cada búsqueda recorre menos.
- **Un equipo sin apoyos no paga nada:** las 1 500 BR dan los planes de la línea base.
- **Las cajas chicas pasan de los 10 segundos de la API sin ninguna restricción opcional,** aunque caben todas. No es la misma
  carga que la del apilado ni la de la entrega. Acelerar el motor le toca a la sesión 2.2.1 (P-041).
