# 05b — Funciones como valores y ordenamiento

Este capítulo usa el ordenamiento de unidades de la sesión 1.3.2, en `backend/internal/engine/units.go` (el tipo
`unitOrder`, las estrategias `byVolume`, `byBaseArea` y `byWeight`, y `sortUnits`), y la colocación de la sesión 1.3.3
en `optimize.go` y `extreme_points.go` (§4 a §6). Todo lo que se afirma se probó con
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
sortUnits(units, byVolume)   // variantes 1 y 2 de Optimize
sortUnits(units, byBaseArea) // variantes 3 y 4
sortUnits(units, byWeight)   // sin usar todavía: cuando el peso se acaba antes que el espacio
```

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
distinto de cero. En `tieBreak` no importa, porque comparar es barato y no cambia nada. Si un argumento fuera caro o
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
	{name: "volumen, orientaciones de la pieza", order: byVolume},
	{name: "volumen, orientaciones al revés", order: byVolume, reverseOrientations: true},
	{name: "área de base, orientaciones de la pieza", order: byBaseArea},
	{name: "área de base, orientaciones al revés", order: byBaseArea, reverseOrientations: true},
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
func (p *packer) best(it CargoItem, orientations []Orientation) (cand Candidate, oog bool, found bool) {
	…
	for _, pt := range p.points {
		for _, c := range it.candidatesIn(pt, p.space, orientations) {
			…
			if c.Box.ContainedIn(p.nominal) {
				return c, false, true // sale de los dos ciclos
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

## Dónde verlo en el código

| Idea | Lugar |
|---|---|
| Tipo función | `unitOrder` en `units.go` |
| Funciones que cumplen el tipo | `byVolume`, `byBaseArea` y `byWeight` en `units.go` |
| Comparar una función contra `nil` | `sortUnits` en `units.go`, probado por `TestSortUnitsWithNilOrderLeavesUnitsAsTheyAre` |
| Función anónima | `inRange` en `Box.InRange` (`box.go`), `same` en `units_test.go` |
| Closure (usa variables de afuera) | la función que recibe `t.Run` en `TestSortUnitsIsDeterministicForAnyInputOrder` |
| `slices.SortFunc` | `sortUnits` en `units.go` |
| `cmp.Compare` y `cmp.Or` | `byVolume` y `tieBreak` en `units.go` |
| `range` sobre un entero | `expandUnits` en `units.go` |
| Campo de tipo función | `variant` en `optimize.go` |
| Valor método | `b.containsPoint` en `packer.addPoints`; `p.projectDown` y otros en `TestProjectPointStopsAtWallOrBox` |
| Salir de dos ciclos con `return` | `packer.best` en `extreme_points.go` |
