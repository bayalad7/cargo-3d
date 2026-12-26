# 05b — Funciones como valores y ordenamiento

Este capítulo usa el ordenamiento de unidades de la sesión 1.3.2, en `backend/internal/engine/units.go` (el tipo
`unitOrder`, las estrategias `byVolume`, `byBaseArea` y `byWeight`, y `sortUnits`), y la colocación de la sesión 1.3.3
en `optimize.go` y `extreme_points.go` (§4 a §6). El apilado de la sesión 2.1.3 agrega una función que regresa otra
(§2) y la recursión (§8). Todo lo que se afirma se probó con
Go 1.27 con un programa aparte antes de escribirlo.

El algoritmo de puntos extremos coloca las unidades en un orden, y ese orden tiene que poder cambiar: `Optimize`
prueba por volumen y por área de base, y la metaheurística de la 2.2 probará otros ([Puntos extremos](../../conceptos/puntos-extremos.md) §3).
En Go, la forma más directa de hacer una «estrategia intercambiable» es una **función guardada en una variable**.

## 1. Una función es un valor

En Go una función se puede guardar en una variable, pasar como argumento y regresar de otra función, igual que un
número o un struct. Su tipo es su **firma**: qué recibe y qué regresa.

```go
type unitOrder func(a, b unit) int // units.go
```

Esto declara un **tipo función**: `unitOrder` es «cualquier función que recibe dos `unit` y regresa un `int`». No hay
que declarar en ningún lado que `byVolume` es un `unitOrder`; basta con que su firma coincida:

```go
func byVolume(a, b unit) int { … }

sortUnits(units, byVolume) // byVolume se pasa sin paréntesis: es el valor, no una llamada
```

`byVolume` sin paréntesis es la función misma; `byVolume(a, b)` la llama. Dentro de `sortUnits`, `order` es una
variable que guarda una función, y se llama igual que cualquier otra: `order(a, b)`.

### Para qué sirve aquí: cambiar el orden sin tocar el código que ordena

`sortUnits` no sabe nada de volúmenes ni de pesos: solo recibe «la regla para comparar». Las variantes de `Optimize`
(§4 del concepto) eligen una estrategia y la pasan; agregar otra es escribir una función nueva con la misma firma.

```go
sortUnits(units, byVolume)   // la base de las variantes 1 y 2 de Optimize
sortUnits(units, byBaseArea) // la base de las variantes 3 y 4
sortUnits(units, byWeight)   // sin usar todavía: cuando el peso se acaba antes que el espacio
```

`Optimize` no las pasa tal cual: antes las envuelve con `fragileLast` (§2).

### Trampa: el valor cero de una función es `nil`

Como un puntero o un mapa, una variable de tipo función sin asignar vale `nil`. Llamarla detiene el programa:

```go
var o unitOrder // nil
o(a, b)         // panic: runtime error: invalid memory address or nil pointer dereference
```

Por eso `sortUnits` revisa `order == nil` antes de usarla. Una función se puede comparar **solo** contra `nil`;
comparar dos funciones entre sí no compila:

```
invalid operation: a == b (func can only be compared to nil)
```

## 2. Funciones anónimas y closures

Una función también se puede escribir sin nombre, en medio del código, y guardar en una variable:

```go
inRange := func(v int64) bool { // box.go, Box.InRange
	return -MaxGeometryMM <= v && v <= MaxGeometryMM
}
```

Una función anónima puede usar las variables que la rodean. A eso se le llama **closure** (cerradura): la función
«encierra» esas variables y las sigue viendo. Ojo: las ve **a ellas**, no una copia del valor que tenían al crearla:

```go
limit := 10
within := func(v int) bool { return v <= limit }
limit = 5
within(7) // false: within ve limit = 5, el valor de ahora
```

No toda función anónima es un closure. `inRange` usa `MaxGeometryMM`, que es una constante, y `same` (en
`TestOrdersBreakTiesByIDThenUnitNumber`, arma piezas iguales con distinto id) solo usa sus parámetros: las dos son
funciones anónimas que no encierran ninguna variable. Un closure de verdad está en
`TestSortUnitsIsDeterministicForAnyInputOrder`: la función que recibe `t.Run` usa `o`, `base`, `reversed` y
`rotated`, variables de la prueba que la rodea.

### Una función que regresa otra función

`fragileLast` recibe una estrategia de orden y regresa **otra**: la misma, pero con lo frágil al final.

```go
func fragileLast(order unitOrder) unitOrder { // units.go
	if order == nil {
		return nil
	}
	return func(a, b unit) int {
		aFragile, bFragile := a.item.maxOnTopKG() == 0, b.item.maxOnTopKG() == 0
		switch {
		case aFragile == bFragile:
			return order(a, b) // las dos iguales: decide la estrategia original
		case aFragile:
			return 1 // a después de b
		default:
			return -1
		}
	}
}
```

La función que regresa es un closure: usa `order`, que es un parámetro de `fragileLast`. `fragileLast` ya terminó cuando
`sortUnits` la llama, pero `order` sigue existiendo mientras el closure lo necesite.

Cada llamada crea su propio `order`: `fragileLast(byVolume)` y `fragileLast(byBaseArea)` no se mezclan. Así, una regla
nueva se combina con las tres estrategias sin escribir tres funciones más.

**Trampa: envolver `nil` no da `nil`.** Sin el `if`, `fragileLast(nil)` regresaría una función que sí existe, y la revisión
`order == nil` de `sortUnits` ya no la detendría. El `panic` saldría al llamarla, lejos del error. Lo cuida
`TestFragileLastKeepsTheOrderWithinEachGroup`.

### Combinar dos órdenes: el de afuera manda

Desde la sesión 2.1.4, con paradas de entrega se envuelve otra vez. `sortedBy` pone un orden por delante de otro:

```go
func sortedBy(sorter unitSorter, order unitOrder) unitOrder { // units.go
	if order == nil {
		return nil
	}
	return func(a, b unit) int {
		return cmp.Or(sorter.Compare(a, b), order(a, b)) // cmp.Or: §3
	}
}
```

`sorter` ordena por parada. Las dos funciones reciben un orden y regresan otro, así que se pueden anidar, y **el resultado
depende de cuál queda afuera**:

| Expresión | Manda primero | Después | Al final |
|---|---|---|---|
| `sortedBy(sorter, fragileLast(byVolume))` | la parada | lo frágil | el volumen |
| `fragileLast(sortedBy(sorter, byVolume))` | lo frágil | la parada | el volumen |

Son los dos órdenes que prueba `variantsFor`. En el código, el segundo se arma envolviendo el primero:
`fragileLast(sortedBy(sorter, fragileLast(byVolume)))`. El `fragileLast` de adentro ya no cambia nada, porque el de afuera
decidió antes. `TestVariantsCombineStopsAndFragile` escribe los dos resultados completos.

## 3. Ordenar con `slices.SortFunc`

```go
slices.SortFunc(units, order) // units.go, sortUnits
```

`slices.SortFunc` ordena el slice **en su lugar**: reacomoda los elementos del mismo arreglo de fondo, no crea otro.
Quien llamó a `sortUnits` ve su slice ya ordenado, porque comparten el arreglo ([capítulo 05](05-slices-maps-y-ciclos.md)).

La función de comparación sigue una convención fija:

| Regresa | Significa |
|---|---|
| negativo | `a` va antes que `b` |
| cero | empatan |
| positivo | `a` va después de `b` |

### `cmp.Compare`: comparar sin escribir los tres casos

El paquete `cmp` de la librería estándar tiene `cmp.Compare(x, y)`, que regresa -1, 0 o +1 según `x` sea menor, igual
o mayor que `y`. Sirve para números y para texto. Para ordenar **de mayor a menor** se compara al revés, `b` contra
`a`:

```go
cmp.Compare(b.item.Volume(), a.item.Volume()) // byVolume: el mayor volumen primero
```

### `cmp.Or`: la primera comparación que distingue

`cmp.Or(x, y, z)` regresa el primer argumento que no es cero. Con comparaciones eso significa «si la primera clave
empata, decide la segunda; si también empata, la tercera»:

```go
func tieBreak(a, b unit) int { // units.go
	return cmp.Or(cmp.Compare(a.item.ID, b.item.ID), cmp.Compare(a.number, b.number))
}
```

### Trampa: `cmp.Or` calcula todos sus argumentos

`cmp.Or` es una función normal, no un operador como `||`. Antes de llamarla, Go calcula **todos** sus argumentos,
aunque el primero ya decida. Comprobado con un programa: en `cmp.Or(f(), g())`, `g` corre aunque `f` regrese algo
distinto de cero. En `tieBreak` y en `sortedBy` no importa, porque comparar es barato y no cambia nada. Si un argumento fuera caro o
tuviera efectos (escribir, contar), se usaría un `if` que se detenga a tiempo.

### Trampa: el texto se compara por bytes

`cmp.Compare` con cadenas compara sus **bytes**, no el orden del diccionario:

- `"B"` va antes que `"a"`: en los bytes, todas las mayúsculas van antes que las minúsculas;
- `"é"` va después de `"z"`: las letras con acento ocupan más de un byte y su primer byte es mayor que el de la `z`.

Para desempatar da igual: lo que importa es que el orden sea siempre el mismo. Para mostrar una lista ordenada a una
persona, en español, haría falta otra cosa (el paquete `golang.org/x/text/collate`, que no es de la librería
estándar).

### Orden estable y por qué aquí no hace falta

`slices.SortFunc` no promete conservar el orden original de los elementos que empatan; `slices.SortStableFunc` sí
(eso es un orden **estable**). En `sortUnits` se usa `SortFunc` porque nunca empatan dos unidades distintas: la
validación rechaza ids repetidos y cada unidad de una pieza tiene su número. Con un desempate total, los dos dan el
mismo resultado. `TestSortUnitsIsDeterministicForAnyInputOrder` lo revisa: la misma carga en otro orden de entrada da
exactamente el mismo orden de salida. Si se quita el desempate, esa prueba falla.

## 4. Un struct con un campo función

Una función también puede ser un campo de un struct. Las variantes de `Optimize` guardan su estrategia así:

```go
type variant struct { // optimize.go
	name                string
	order               unitOrder // un campo de tipo función
	reverseOrientations bool
}

var variants = []variant{
	{name: "volumen, orientaciones de la pieza", order: fragileLast(byVolume)},
	{name: "volumen, orientaciones al revés", order: fragileLast(byVolume), reverseOrientations: true},
	{name: "área de base, orientaciones de la pieza", order: fragileLast(byBaseArea)},
	{name: "área de base, orientaciones al revés", order: fragileLast(byBaseArea), reverseOrientations: true},
}
```

Un campo función que no se escribe queda en su valor cero, `nil`. Por eso `TestOptimizeVariantsHaveOrders` revisa
que ninguna variante se quede sin estrategia.

## 5. Valores método

Un método también se puede usar como valor. `b.containsPoint`, **sin paréntesis**, es una función que ya trae a `b`
adentro y solo pide el punto, `func(Point) bool`. Por eso se le puede dar a `slices.DeleteFunc`, que pide justo eso:

```go
p.points = slices.DeleteFunc(p.points, b.containsPoint) // extreme_points.go
```

### Trampa: con receptor por valor, se queda con una copia

`containsPoint` tiene receptor por valor (`func (b Box) containsPoint…`). Al escribir `b.containsPoint`, Go copia
`b` en ese momento, y la función usa esa copia para siempre:

```go
f := b.has // b.n es 1
b.n = 2
f(1)       // true: f usa la copia de cuando se creó, con n = 1
```

Es lo contrario de un closure, que ve la variable de ahora (§2). En el motor no importa, porque `b` no cambia
después.

## 6. Salir de dos ciclos a la vez: una función aparte

`packer.best` recorre los puntos y, en cada punto, las candidatas. En cuanto encuentra la primera candidata normal
válida, ya no hace falta seguir con ninguno de los dos ciclos. `break` solo sale del ciclo más cercano. Go tiene
`break` con etiqueta para salir de los dos, pero aquí se usa algo más simple: el doble ciclo vive en su propia función
y sale con `return`.

```go
func (p *packer) best(it CargoItem, orientations []Orientation) (cand Candidate, oog bool, reason UnplacedReason) {
	…
	for _, pt := range p.points {
		n := p.sectionAt(pt.XMM) // en qué tramo cae el punto
		for _, c := range it.candidatesIn(pt, p.sections[n], orientations) {
			…
			if c.Box.ContainedIn(p.sections[n].Box()) {
				return c, false, "" // sale de los dos ciclos
			}
		}
	}
	…
}
```

Así la función tiene un nombre que dice qué busca, y quien la llama recibe el resultado sin variables de control.

## 7. `range` sobre un entero

```go
for n := range it.Quantity { // units.go, expandUnits
	units = append(units, unit{item: it, number: n})
}
```

Desde Go 1.22, `range` acepta un entero: `for n := range 5` recorre 0, 1, 2, 3 y 4. `n` tiene el tipo del entero
(aquí `int64`, porque `Quantity` es `int64`). Si el número es 0 o negativo, el ciclo no da ninguna vuelta: no hay
`panic`.

## 8. Recursión: una función que se llama a sí misma

¿Cuánto peso tiene encima una pieza? El de cada una que descansa en ella, **más lo que esa carga**. La respuesta usa la
misma pregunta, un nivel más arriba, y así se escribe en `stacking.go` (aquí sin la parte que guarda resultados):

```go
func (p *pile) onTopGrams(i int) int64 {
	var sum int64
	for j := range p.len() {
		area := p.at(j).box.Contact(p.at(i).box)
		if area == 0 {
			continue // j no descansa en i
		}
		sum += ceilDiv((p.at(j).weightKG*gramsPerKG+p.onTopGrams(j))*area, p.supportedArea(j))
	}
	return sum
}
```

Con tres cajas de 40 kg, una sobre otra:

```text
onTopGrams(abajo)
  └─ encima está la de en medio: 40 000 + onTopGrams(en medio)
       └─ encima está la de arriba: 40 000 + onTopGrams(arriba)
            └─ no tiene nada encima: 0
       = 40 000
  = 80 000 g: 80 kg
```

Una función recursiva necesita dos cosas:

- **Un caso que ya no se llame.** Aquí es la pieza que no tiene nada encima: el ciclo no encuentra a nadie y regresa 0.
- **Que cada llamada se acerque a ese caso.** Cada paso sube un nivel, y ninguna pieza está encima de sí misma.

### Trampa: si no termina, el programa se cae

Cada llamada ocupa memoria en la **pila** de la goroutine. En Go la pila crece sola, así que un millón de niveles funciona.
Una recursión sin fin llega al límite, 1 GB en una computadora de 64 bits:

```text
runtime: goroutine stack exceeds 1000000000-byte limit
fatal error: stack overflow
```

No es un `panic`: `recover` no lo atrapa y el programa termina.

### Guardar lo ya calculado

Si una pieza descansa en dos, las dos preguntan por ella. En una pila cruzada, las preguntas se duplican en cada nivel: con
veinte niveles serían alrededor de un millón. Por eso `onTopGrams` guarda cada resultado en un mapa y, si ya lo tiene, no
vuelve a calcular:

```go
if grams, ok := p.known[i]; ok {
	return grams
}
```

**Trampa:** `known` empieza en `nil`. **Leer** de un mapa `nil` es válido y no encuentra nada; **escribir** en él es un
`panic` (`assignment to entry in nil map`). Por eso se crea con `make` justo antes del primer guardado.

### Recorrer una lista que crece

`stacking.Check` revisa la pieza nueva y las que están debajo, y va agregando a la lista mientras la recorre:

```go
under := []int{len(load)}
for i := 0; i < len(under); i++ { // len(under) se lee en cada vuelta
	… // puede hacer append a under
}
```

Con `for range under` no serviría: `range` lee el largo **una sola vez**, al empezar. Con una lista de un elemento daría una
sola vuelta, aunque adentro se agregaran más.

## Dónde verlo en el código

| Idea | Lugar |
|---|---|
| Tipo función | `unitOrder` en `units.go` |
| Funciones que cumplen el tipo | `byVolume`, `byBaseArea` y `byWeight` en `units.go` |
| Comparar una función contra `nil` | `sortUnits` en `units.go`, probado por `TestSortUnitsWithNilOrderLeavesUnitsAsTheyAre` |
| Función anónima | `inRange` en `Box.InRange` (`box.go`), `same` en `units_test.go` |
| Closure (usa variables de afuera) | la función que recibe `t.Run` en `TestSortUnitsIsDeterministicForAnyInputOrder` |
| Función que regresa otra función | `fragileLast` y `sortedBy` en `units.go` |
| `slices.SortFunc` | `sortUnits` en `units.go` |
| `cmp.Compare` y `cmp.Or` | `byVolume` y `tieBreak` en `units.go` |
| `range` sobre un entero | `expandUnits` en `units.go` |
| Campo de tipo función | `variant` en `optimize.go` |
| Valor método | `b.containsPoint` en `packer.addPoints`; `p.projectDown` y otros en `TestProjectPointStopsAtWallOrBox` |
| Salir de dos ciclos con `return` | `packer.best` en `extreme_points.go` |
| Recursión con resultados guardados | `pile.onTopGrams` en `stacking.go` |
| Lista que crece mientras se recorre | `stacking.Check` en `stacking.go` |
