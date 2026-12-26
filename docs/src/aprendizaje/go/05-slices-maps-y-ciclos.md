# 05 — Slices, mapas y ciclos

Este capítulo usa las candidatas de la sesión 1.2.2, en `backend/internal/engine/candidates.go`
(`CargoItem.Candidates`), y `CargoItem.Orientations` de `orientation.go`. La §5, los arreglos, es de la 2.1.6. Todo lo que se afirma se probó con Go 1.27
con un programa aparte antes de escribirlo.

`Candidates` responde: «si pongo esta pieza con su esquina en este punto, ¿en qué orientaciones cabe?». Para eso
recorre una lista (slice) y arma otra con el resultado. La tercera idea del capítulo, el mapa, se ve en
`checkAccounting`, de `optimize.go`.

## 1. Un slice es una vista de un arreglo

`[]Orientation` es un **slice**: una lista de largo variable. Por dentro son tres datos:

- un apuntador a un **arreglo de fondo**, donde viven los elementos;
- `len`, cuántos elementos tiene;
- `cap`, cuántos caben en el arreglo de fondo antes de tener que pedir uno nuevo.

```go
errs := make([]error, 0, len(e.Problems)) // errors.go, ValidationError.Unwrap
```

`make([]T, largo, capacidad)` crea el arreglo de fondo. Aquí el largo es 0 (todavía no hay nada) y la capacidad es el
número de problemas: se sabe de antemano cuántos elementos van a entrar, así que los `append` de después nunca tienen
que pedir más memoria. Cuando no se sabe, o son pocos, basta empezar con un slice `nil` y dejar que `append` crezca
solo, como hace `Candidates`.

### `append` regresa el slice: hay que guardarlo

```go
candidates = append(candidates, Candidate{Orientation: o, Box: box})
```

`append` agrega al final y **regresa** el slice resultante. Si el elemento cabía en la capacidad, usa el mismo arreglo
de fondo; si no, crea uno más grande, copia todo y regresa un slice que apunta al nuevo. Por eso siempre se escribe
`s = append(s, x)`: si se tira lo que regresa, el elemento se pierde.

### Slice `nil` contra slice vacío

```go
var candidates []Candidate // nil: sin arreglo de fondo
empty := []Candidate{}      // vacío, pero no nil
```

Los dos miden 0, `for range` no da ninguna vuelta sobre ellos y `append` funciona igual en los dos. La diferencia
es que `candidates == nil` es `true` y `empty == nil` es `false`. En el motor importa en dos lugares:

- `Candidates` regresa `nil` cuando no cabe ninguna orientación: no aparta memoria si no hace falta. La prueba revisa
  que sea `nil` y no un slice vacío.
- En `CargoItem.AllowedOrientations`, `nil` quiere decir **«no vino la lista»** (las seis) y una lista vacía es un
  error de la entrada (P-025). No son lo mismo.

### Trampa: dos slices que comparten el arreglo de fondo

Copiar un slice (`b := a`, pasarlo a una función, guardarlo en un campo) copia los tres datos de adentro, **no** los
elementos. Los dos apuntan al mismo arreglo:

```go
s := []int{1, 2, 3}
t := s[:2]   // t ve los dos primeros de s
t[0] = 99
// s[0] ahora vale 99
```

Con `append` es más tramposo, porque depende de la capacidad:

```go
base := make([]int, 3, 6) // largo 3, lugar para 6
x := append(base, 10)     // cabe: escribe en base[3]
y := append(base, 20)     // cabe: escribe en el MISMO base[3]
// x[3] y y[3] valen los dos 20
```

Por eso `Orientations` regresa `slices.Clone(c.AllowedOrientations)` y no el slice tal cual: `c` es una copia de la
pieza (receptor por valor), pero su slice sigue apuntando a los elementos de la entrada. Sin `Clone`, quien cambiara
la lista que regresa cambiaría la entrada. `TestOrientationsReturnsACopy` (en `orientation_test.go`) lo revisa:
cambia lo que regresa `Orientations()` y comprueba que la pieza siga igual.

### Trampa: un parámetro variádico sin argumentos es `nil`

En la prueba, `withOrientations(item CargoItem, os ...Orientation)` recibe las orientaciones como **parámetro
variádico**: se le pueden pasar cero, una o varias, y adentro `os` es un `[]Orientation`.

```go
withOrientations(box1200, OrientationLWH, OrientationWLH) // os = [LWH WLH]
withOrientations(box1200)                                 // os = nil (¡no vacío!)
withOrientations(box1200, []Orientation{}...)             // os = [] (vacío, no nil)
```

Sin argumentos, `os` es `nil`, y para el motor `nil` es «no vino la lista»: salen las seis orientaciones, no ninguna.
Este error salió en la primera versión de la prueba «lista vacía». Para pasar un slice ya hecho se escribe `s...`; ese
slice **se comparte**, no se copia.

## 2. Un mapa como conjunto

`checkAccounting` revisa que el plan no coloque dos veces la misma unidad. Para eso recuerda las que ya vio:

```go
seen := make(map[unitKey]bool) // unitKey tiene dos campos: id e instance
```

`map[Llave]Valor` guarda pares llave–valor y encuentra una llave sin recorrer todo. Con valores `bool` sirve como
**conjunto**: «¿ya vi esta unidad?».

```go
if seen[key] { // leer una llave que no está regresa el valor cero: false
	return fmt.Errorf("%w: colocó dos veces …", ErrPlanAccounting)
}
seen[key] = true
```

- **Llaves struct.** La llave es `unitKey`, un struct. Se puede porque sus dos campos son comparables (`string` e
  `int64`): dos `unitKey` con la misma pieza y el mismo número son la misma llave. Un struct con un slice adentro no puede ser llave.
- **Saber si existe.** `v, ok := seen[key]` regresa además `ok`, que dice si la llave estaba. Con un conjunto de `bool`
  no hace falta: «no está» y «está en false» se tratan igual.
- **Trampa: mapa `nil`.** `var m map[string]int` es un mapa `nil`. Leerlo funciona (regresa el valor cero) y
  `len(m)` es 0, pero **escribir en él detiene el programa** (`panic: assignment to entry in nil map`). Por eso
  `seen` se crea con `make`.

### Cuándo no usar un mapa: piezas cúbicas

Una caja de 1 000 × 1 000 × 1 000 mide lo mismo en las seis orientaciones. Si `Candidates` no
quitara las repetidas, regresaría seis candidatas idénticas y el algoritmo probaría seis veces lo mismo. Así queda una:

| Pieza | Orientaciones que dan cajas distintas | Candidatas |
|---|---|---|
| 1 200 × 800 × 600 (tres medidas distintas) | las seis | 6 |
| 1 200 × 1 200 × 1 000 (L = W) | LWH, LHW, HLW | 3 |
| 1 000 × 1 000 × 1 000 (cúbica) | LWH | 1 |
| tubo 12 000 × 300 × 300 en un 40' (W = H) | LWH (LHW da la misma) | 1 |

Se queda **la primera** de cada grupo según el orden de la lista: con `allowedOrientations = ["WLH", "LWH"]`, la
cúbica sale como WLH.

Hasta la sesión 1.4.4, las repetidas se buscaban con un mapa, `map[Dimensions]bool`. Hoy se recorre la lista:

```go
repeated := slices.ContainsFunc(candidates, func(prev Candidate) bool {
	return prev.Box.DXMM == d.DXMM && prev.Box.DYMM == d.DYMM && prev.Box.DZMM == d.DZMM
})
```

Buscar en un mapa no recorre todas las llaves, pero cada búsqueda tiene un costo fijo: calcular dónde va la llave. Con a lo más seis elementos, comparar uno por uno es más barato. Medido con `BenchmarkCandidates`
(Apple M4, Go 1.27):

| Pieza | Con mapa | Recorriendo la lista |
|---|---|---|
| Seis giros distintos | 240 ns | 160 ns |
| Cúbica | 89 ns | 40 ns |

Es una regla para listas muy cortas en código que se llama miles de veces. En `checkAccounting`, con cientos de
unidades, el mapa es lo correcto.

### Trampa: el orden de un mapa cambia en cada ejecución

Recorrer un mapa con `for k := range m` da las llaves en un orden que Go cambia a propósito en cada ejecución. En una
prueba, 50 recorridos de un mapa de 20 llaves dieron más de diez órdenes distintos (el número cambia en cada corrida). El motor tiene que dar el **mismo plan con la misma
entrada**, así que nunca decide recorriendo un mapa: el orden lo da siempre un slice, y el mapa solo responde «¿ya la
vi?».

## 3. Ciclos

Go tiene una sola palabra para ciclos: `for`.

```go
for _, o := range orientations {
	d, ok := c.RotatedDimensions(o)
	if !ok {
		continue
	}
	// …
}
```

- **`range` sobre un slice** da en cada vuelta el índice y una **copia** del elemento. `_` descarta el índice, que
  aquí no se usa.
- **`continue`** salta a la siguiente vuelta; `break` saldría del ciclo.
- **`range` sobre un entero** (desde Go 1.22): `for i := range 3` da 0, 1 y 2.

### Trampa: la variable de `range` es una copia

```go
for _, d := range ds {
	d.DXMM = 50   // cambia la copia, no ds
}
for i := range ds {
	ds[i].DXMM = 50   // cambia el elemento de ds
}
```

Para cambiar los elementos de un slice dentro de un ciclo hay que usar el índice.

### Cada vuelta tiene su propia variable

Desde Go 1.22, la variable del `for` es **nueva en cada vuelta**. Si una función guardada en una vuelta usa `i`, ve
el valor de esa vuelta:

```go
var fs []func() int
for i := range 3 {
	fs = append(fs, func() int { return i })
}
// fs[0](), fs[1](), fs[2]() dan 0, 1 y 2
```

El módulo del backend pide Go 1.27 en `go.mod`, así que esta regla siempre aplica en el proyecto.

## 4. Quitar elementos: `slices.Compact` y `slices.DeleteFunc`

Los puntos extremos (`extreme_points.go`, sesión 1.3.3) son una lista que cambia en cada colocación: entran puntos
nuevos, salen los que quedaron tapados y no puede haber repetidos.

```go
func sortPoints(points []Point) []Point { // extreme_points.go
	slices.SortFunc(points, comparePoints)
	return slices.Compact(points)
}
```

`slices.Compact` quita los elementos repetidos **que están juntos**. Si los iguales no quedan contiguos, no los
quita: `slices.Compact([]int{1, 2, 1, 1, 3})` da `[1 2 1 3]`. Por eso primero se ordena.

```go
p.points = slices.DeleteFunc(p.points, b.containsPoint) // extreme_points.go, addPoints
```

`slices.DeleteFunc` quita los elementos para los que la función regresa `true`.

### Trampa: `Compact` y `DeleteFunc` reusan el arreglo de fondo

Las dos funciones trabajan sobre el **mismo arreglo de fondo** y regresan el slice ya más corto. Hay que guardar lo
que regresan, igual que con `append`. Además, el slice viejo queda cambiado:

```go
s := []int{1, 2, 3, 4}
d := slices.DeleteFunc(s, func(v int) bool { return v%2 == 0 })
// d es [1 3]; s, el slice viejo, ahora es [1 3 0 0]
```

Los lugares que sobran al final se llenan con el valor cero (desde Go 1.22). En el motor no importa, porque el
resultado se guarda en el mismo campo (`p.points = …`) y el slice viejo ya no se usa.

## 5. Arreglos: cuando el tamaño se sabe de antemano

Un **arreglo** es `[3]int64`: tres enteros seguidos, ni más ni menos. Un slice es `[]int64`, sin número, y puede crecer. El
motor usa un arreglo para lo que guarda por tramo, porque el contrato nunca admite más de tres
([ADR-0037](../../adr/0037-varios-tramos-uno-detras-de-otro.md)):

```go
type axleLimits struct { // axles.go
	front, rear AxleSupport
	endsXMM     [maxSections]int64 // maxSections es 3
}
```

- **El tamaño es parte del tipo.** `[3]int64` y `[4]int64` son tipos distintos: no se puede asignar uno al otro. Por eso el
  tamaño tiene que ser una constante.
- **No hay arreglo `nil`.** `var ends [maxSections]int64` ya tiene sus tres lugares, en cero.
- **Se compara con `==`,** elemento por elemento, si sus elementos se pueden comparar. Un slice no.
- **Un índice constante fuera de rango no compila.** `ends[3]` da error al compilar; con una variable, el programa se
  detiene al correr, igual que con un slice.

### Trampa: asignar un arreglo copia todos sus elementos

```go
var ends [3]int64
other := ends // copia los tres
other[1] = 5
// ends sigue en [0 0 0]
```

Con un slice, los dos verían el 5, porque comparten el arreglo de fondo (§1). Lo mismo pasa al pasarlo a una función: recibe
una copia y no puede cambiar el original.

También al sacar un elemento. En `axleTotals.add`, cada tramo tiene su propio struct con sumas:

```go
s := &t.sections[p.section] // con &, s apunta al elemento
s.weightKG += p.weightKG    // y la suma queda en t
```

Sin el `&`, `s` sería una copia, y las sumas se perderían sin ningún error.

**Por qué aquí sí un arreglo:** `Check` se llama millones de veces por plan. Un slice podría pedir memoria en cada
una; el arreglo va dentro de `axleTotals`, sin nada aparte.

## Dónde verlo en el código

| Idea | Lugar |
|---|---|
| `make` con capacidad | `ValidationError.Unwrap` en `errors.go` |
| `append` sobre un slice `nil` | `CargoItem.Candidates` en `candidates.go` |
| Mapa como conjunto con llave struct | `seen` en `checkAccounting` (`optimize.go`) |
| Buscar en una lista corta sin mapa | `slices.ContainsFunc` en `CargoItem.candidatesIn` |
| `slices.Clone` para no compartir el arreglo de fondo | `CargoItem.Orientations` en `orientation.go`, probado por `TestOrientationsReturnsACopy` |
| Parámetro variádico y `s...` | `withOrientations` en `candidates_test.go` |
| `slices.Equal` para comparar slices (no se puede con `==`) | `TestCandidatesKeepAllowedOrientationsThatFit` |
| `slices.Compact` después de ordenar | `sortPoints` en `extreme_points.go` |
| Arreglo de tamaño fijo | `axleLimits.endsXMM` y `axleTotals.sections` en `axles.go`; `minSupport.floorsYMM` en `support.go` |
| `slices.DeleteFunc` | `packer.addPoints` en `extreme_points.go` |
| Struct como llave de mapa | `unitKey` en `checkAccounting` (`optimize.go`) |
