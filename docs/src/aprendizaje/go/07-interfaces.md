# 07 — Interfaces

Una interfaz dice **qué sabe hacer** un valor, sin decir qué es. Este capítulo usa las que el backend ya tiene
(`error`, `io.Reader`, `io.Writer` y `testing.TB`), muestra cómo se verían las estrategias de ordenamiento de
`units.go` con una propia y termina con las que el motor sí definió: `constraint` (§7) y las opcionales `unitSorter` y `loadShifter` (§8). Todo lo que
se afirma se probó con Go 1.27.

## 1. Una lista de métodos

```go
type error interface { // viene con el lenguaje
	Error() string
}
```

Eso es todo: `error` es «cualquier valor que tenga un método `Error() string`». `*FieldError` lo tiene, así que es un
`error`:

```go
func (e *FieldError) Error() string { … } // errors.go
```

**En ningún lado se declara que `FieldError` cumple `error`.** Tener los métodos, con esos nombres y esas firmas,
es cumplirla. El compilador lo revisa cuando un valor se usa donde se pide la interfaz: al pasarlo como argumento, al
regresarlo o al asignarlo.

La consecuencia práctica: una interfaz se puede escribir **después** que los tipos que la cumplen, e incluso para tipos
de otro paquete, sin tocarlos.

## 2. Las que el proyecto ya usa

### `io.Reader`: de dónde vengan los datos

```go
func DecodeInput(r io.Reader) (EngineInput, error) // decode.go
```

`io.Reader` pide un solo método, `Read(p []byte) (n int, err error)`. `DecodeInput` no sabe si lee de un archivo, de la
memoria o de la red, y no le importa:

| Quién lo llama | Qué le pasa |
|---|---|
| Las pruebas | `bytes.NewReader(data)` |
| `solve`, en `cmd/plans` | `bytes.NewReader(data)`, con una línea del `.jsonl` |
| La API (sprint 1.5) | el cuerpo de la petición, `r.Body` |

Por eso el motor puede leer lo que manda la API **sin importar nada de HTTP**, como piden las reglas del proyecto.

### `io.Writer`: a dónde vayan

```go
func run(opts options, out io.Writer) error // cmd/plans/main.go
```

`main` le pasa `os.Stdout` y el resumen sale en la terminal. Las pruebas le pasan un `*bytes.Buffer`, y pueden leer lo
que se escribió. `writeLines` encadena tres piezas con la misma idea: el codificador de JSON escribe en un
`*bufio.Writer`, que escribe en un `*os.File`. Ninguna conoce a la otra; cada una solo pide un `io.Writer`.

### `testing.TB`: pruebas y benchmarks

```go
func brInput(tb testing.TB, set, problem int) EngineInput // optimize_bench_test.go
```

`*testing.T` y `*testing.B` cumplen `testing.TB`, que tiene lo que comparten: `Helper`, `Fatal`, `Errorf`… Así una sola
función lee un fixture para las pruebas y para los benchmarks.

**Lo que tienen en común las tres:** la función pide lo mínimo que necesita. Si `DecodeInput` pidiera un `*os.File`,
cada prueba tendría que crear un archivo.

## 3. Las estrategias de orden, con una interfaz

> **Este código no está en el repo.** El motor usa un tipo función, `unitOrder`
> ([capítulo 05b](05b-funciones-como-valores.md)). Aquí se ve la otra forma de hacerlo, y en la §4, por qué no se usó.

Hoy una estrategia es una función. Como interfaz, sería un valor con un método `Compare`:

```go
// UnitOrder es una estrategia para ordenar unidades.
type UnitOrder interface {
	Compare(a, b unit) int
}

// ByVolume ordena de mayor a menor volumen.
type ByVolume struct{}

func (ByVolume) Compare(a, b unit) int { return byVolume(a, b) }
```

`ByVolume` es un struct sin campos: no guarda nada, solo sirve para tener el método. Y con eso ya cumple `UnitOrder`.
`sortUnits` cambiaría poco:

```go
func sortUnits(units []unit, order UnitOrder) {
	slices.SortFunc(units, order.Compare) // valor método: la función que pide SortFunc
}

sortUnits(units, ByVolume{})
```

### Si falta el método, no compila

Con el método mal escrito, el error sale al compilar y dice qué falta:

```go
type ByWeight struct{}

func (ByWeight) Order(a, b unit) int { … } // se llama Order, no Compare

var _ UnitOrder = ByWeight{}
// cannot use ByWeight{} (value of struct type ByWeight) as UnitOrder value in variable declaration:
// ByWeight does not implement UnitOrder (missing method Compare)
```

La línea `var _ UnitOrder = ByWeight{}` declara una variable que se descarta. Su único fin es que el compilador revise
**ahí** que el tipo cumple la interfaz, junto al tipo y no en el lugar lejano donde se use.

Con el nombre correcto y otra firma, el mensaje muestra las dos:

```text
Bad does not implement UnitOrder (wrong type for method Compare)
		have Compare(unit, unit) bool
		want Compare(unit, unit) int
```

### Lo que gana: una estrategia con datos y que usa a otra

Un struct puede llevar datos. Esta estrategia pone primero una pieza y para las demás usa otra estrategia, la que sea:

```go
type PriorityFirst struct {
	First string    // id de la pieza que va primero
	Then  UnitOrder // cómo se ordena el resto
}

func (p PriorityFirst) Compare(a, b unit) int {
	aFirst, bFirst := a.item.ID == p.First, b.item.ID == p.First
	switch {
	case aFirst && !bFirst:
		return -1
	case bFirst && !aFirst:
		return 1
	}
	return p.Then.Compare(a, b)
}
```

`PriorityFirst{First: "media", Then: ByVolume{}}` deja la pieza `media` al principio y ordena las demás por volumen. El
campo `Then` acepta cualquier `UnitOrder`, incluso otro `PriorityFirst`.

### Una función también puede cumplir una interfaz

`byWeight` no es un `UnitOrder`: una función suelta no tiene métodos.

```text
func(a unit, b unit) int does not implement UnitOrder (missing method Compare)
```

Pero en Go también se le pueden poner métodos a un tipo función, como a casi cualquier tipo con nombre declarado en el
mismo paquete. La excepción son los tipos que por dentro son un puntero o una interfaz: con `type P *int`, declarar un
método da `invalid receiver type P (pointer or interface type)`.

```go
type OrderFunc func(a, b unit) int

func (f OrderFunc) Compare(a, b unit) int { return f(a, b) } // llama a la función guardada en f

sortUnits(units, OrderFunc(byWeight))
```

`OrderFunc(byWeight)` convierte la función en un valor que sí tiene `Compare`. La librería estándar usa este mismo truco
en `http.HandlerFunc`, que usa la API ([capítulo 10](10-http-y-json.md)).

## 4. ¿Función o interfaz?

| Pregunta | Función (`unitOrder`) | Interfaz (`UnitOrder`) |
|---|---|---|
| ¿Cuántas operaciones? | Una | Una o varias que van juntas |
| ¿Lleva datos propios? | Se puede, con un closure | Sí, en los campos del struct |
| ¿Se puede ver qué es? | No: una función solo se compara con `nil` | Sí: es un tipo con nombre, y `%T` lo imprime |
| ¿Cuánto hay que escribir? | La función | Un tipo y su método |

El motor se queda con la función porque sus tres estrategias son **una sola operación, sin datos**. Con la interfaz
habría tres structs vacíos, cada uno con un método que solo llama a su función.

La respuesta cambia cuando hay varias operaciones que van juntas o datos propios de cada una. Es lo que pasa con las
**restricciones** del sprint 2.1: ahí el motor sí usa una interfaz (§7).

**Criterio práctico:** no escribas una interfaz «por si acaso». Escríbela cuando ya hay dos tipos que la cumplen, o
cuando una prueba necesita poner otra cosa en ese lugar.

## 5. Preguntar qué hay adentro

Un valor de interfaz guarda dos cosas: un **tipo** y un **valor** ([capítulo 04](04-errores-como-valores.md), §7). A
veces hace falta sacar el tipo de adentro. `json.Decoder.Token` regresa una interfaz, porque un pedazo de JSON puede ser
un texto, un número o una llave, y `decode.go` pregunta de dos formas:

```go
key, ok := token.(string) // aserción de tipo: ok es false si no era un string

switch tok := token.(type) { // un caso por tipo
case nil:
	// el null de JSON
case json.Delim:
	// tok ya es un json.Delim
}
```

Sin el `ok`, una aserción equivocada detiene el programa:

```text
panic: interface conversion: io.Writer is *bytes.Buffer, not *engine.counter
```

Con errores no se usa la aserción directa sino `errors.As`, que además busca dentro de los errores envueltos.

Si una función pregunta por el tipo a cada rato, suele ser señal de que a la interfaz le falta un método.

## 6. Trampas

### Una interfaz con un `nil` adentro no es `nil`

`sortUnits` protege contra una estrategia que falta con `if order == nil`. Con la interfaz, esa protección tendría un
hueco:

```go
var f OrderFunc         // nil
var order UnitOrder = f // guarda «tipo OrderFunc, valor nil»

order == nil            // false: la revisión no lo detecta
order.Compare(a, b)     // panic: invalid memory address or nil pointer dereference
```

Es la misma trampa del `*ValidationError` nil del capítulo 04. Aquí es una razón más para preferir la función, que sí
se compara bien con `nil`.

### Con receptor de puntero, solo el puntero la cumple

Si `Compare` se declara sobre `*Ptr`, entonces `Ptr{}` no cumple y `&Ptr{}` sí:

```text
Ptr does not implement UnitOrder (method Compare has pointer receiver)
```

El porqué está en el [capítulo 06](06-punteros.md), §4.

### Comparar dos interfaces puede detener el programa

`==` entre dos interfaces compara primero los tipos y, si son iguales, los valores. Si ese tipo no se puede comparar
(tiene un slice, un mapa o una función), **compila**, pero falla al correr:

```go
var p, q UnitOrder = OrderFunc(byVolume), OrderFunc(byVolume)
p == q // panic: runtime error: comparing uncomparable type engine.OrderFunc
```

Con `ByVolume{}` en los dos lados da `true`, porque un struct sin campos sí es comparable. Entre errores se usa
`errors.Is` y no `==`.

## 7. La primera interfaz del motor: `constraint`

Desde la sesión 2.1.2, el motor le pregunta a cada regla del patio si una pieza puede ir en un lugar
([Restricciones del patio](../../conceptos/restricciones.md)):

```go
type constraint interface { // constraint.go
	Check(load []placedPiece, next placedPiece) UnplacedReason
}

type minSupport struct { // support.go
	percent   int64
	floorsYMM [maxSections]int64
}

func (m minSupport) Check(load []placedPiece, next placedPiece) UnplacedReason { … }
```

**Por qué aquí sí,** con la tabla de la §4:

- **Lleva datos, y cada regla los suyos.** El apoyo necesita un porcentaje y la altura del piso de cada tramo; el peso por eje
  necesitará dónde está cada apoyo. Van en los campos del struct, a la vista.
- **Habrá más de una.** Son cuatro reglas planeadas y el algoritmo no tiene que saber cuáles son: recorre una
  `[]constraint` y llama a `Check`.
- **Dos necesitan algo más.** Ordenar las piezas o recorrer la carga son interfaces aparte, y el motor pregunta
  quién las cumple con una aserción (§8). Con funciones sueltas no se podría preguntar.

En la 2.1.2 solo un tipo la cumplía, y parecía ir contra el criterio de la §4. La diferencia es que las otras tres ya
estaban diseñadas y probadas en el prototipo de la sesión 2.1.1: no era «por si acaso». En la 2.1.3 llegó la segunda,
`stacking`, y el algoritmo no cambió: solo se agregó a la lista de `activeConstraints`.

### La revisión junto al tipo

```go
var _ constraint = minSupport{} // support.go
```

Es la línea de la §3. Si alguien cambia la firma de `Check`, el error sale en `support.go`, junto al método que hay que
corregir. No es obligatoria: el compilador también lo detectaría en `activeConstraints`, donde se arma la lista.

### Receptor de valor

`Check` se declara sobre `minSupport`, no sobre `*minSupport`. El struct son dos enteros, copiarlo no cuesta casi nada, y
el método no cambia ningún campo. Así también se ve en la firma que `Check` no guarda nada **en el struct** entre
llamadas. Ojo: un receptor de valor solo protege los campos copiados. Si el struct tuviera un mapa o un slice, `Check`
sí podría cambiar su contenido.

`stacking` no tiene ningún campo: es `struct{}`. Un tipo así también puede tener métodos y cumplir una interfaz. Lo que
necesita saber, cuánto pesa y cuánto aguanta cada pieza, le llega en `load` y `next`.

### Probar el algoritmo sin una regla de verdad

Una prueba puede poner su propia restricción. `constraint_test.go` usa algunas que contestan siempre lo mismo o que
rechazan un lugar fijo, para comprobar cómo elige el motor el motivo sin depender del apoyo.

## 8. Interfaces opcionales: `unitSorter` y `loadShifter`

La entrega no solo rechaza lugares: también necesita que lo último en bajar se coloque primero. Las demás restricciones no
piden ningún orden. En vez de agregarle a `constraint` un método que casi todas dejarían vacío, hay otra interfaz:

```go
type unitSorter interface { // constraint.go
	Compare(a, b unit) int
}
```

`delivery` tiene los dos métodos, `Check` y `Compare`, así que cumple **las dos** interfaces. El motor recorre su lista de
restricciones y pregunta cuál ordena:

```go
func sorterOf(constraints []constraint) unitSorter {
	for _, c := range constraints {
		if sorter, ok := c.(unitSorter); ok {
			return sorter
		}
	}
	return nil
}
```

En la §5, la aserción preguntaba por un tipo concreto: «¿adentro hay un `string`?». Aquí pregunta por otra interfaz:
**«¿lo que hay adentro también tiene `Compare`?»**. Si sí, `sorter` guarda el mismo valor, visto por su otro método.

| Qué hay en `c` | `ok` | `sorter` |
|---|---|---|
| `minSupport` o `stacking`: no tienen `Compare` | `false` | `nil` |
| `delivery` | `true` | el mismo `delivery` |
| `nil` | `false` | `nil` |

La respuesta se sabe hasta que el programa corre, porque depende de lo que traiga la lista.

### Trampa: si la firma está mal, nadie avisa

Si `Compare` regresara `bool` en vez de `int`, `delivery` dejaría de cumplir `unitSorter`. Pero el programa **compila**, y
la aserción solo contesta `ok == false`: las piezas dejarían de ordenarse por parada, sin ningún error. Por eso
`delivery.go` revisa las dos interfaces junto al tipo (§3):

```go
var (
	_ constraint = delivery{}
	_ unitSorter = delivery{} // sin esta línea, el error de firma pasaría callado
)
```

Con `constraint` esa línea era una comodidad. Con una interfaz opcional es la única revisión del compilador.

### La segunda: `loadShifter`

Los ejes piden otra ayuda: recorrer la carga hacia la puerta. Es otro método, así que es **otra** interfaz, y no uno
más de `unitSorter`:

```go
type loadShifter interface { // constraint.go
	Shift(load []placedPiece) [maxSections]int64 // cuánto, por tramo
}
```

| Restricción | `constraint` | `unitSorter` | `loadShifter` |
|---|---|---|---|
| `minSupport`, `stacking` | sí | no | no |
| `delivery` | sí | sí | no |
| `axleLimits` | sí | no | sí |

Con las dos ayudas en una sola interfaz, `delivery` tendría un `Shift` vacío y `axleLimits`, un `Compare` vacío. En Go es normal que
una interfaz tenga un solo método: quien la cumple escribe solo lo que de verdad hace.

`packer.shiftLoad` pregunta igual que `sorterOf`, con la misma aserción `c.(loadShifter)`.

## Dónde verlo en el código

| Idea | Lugar |
|---|---|
| Un tipo propio que cumple `error` | `FieldError` y `ValidationError` en `errors.go` |
| Pedir un `io.Reader` | `DecodeInput` en `decode.go` |
| Pedir un `io.Writer` | `run` y `writeReport` en `backend/cmd/plans/` |
| Escritores encadenados | `writeLines` en `backend/cmd/plans/main.go` |
| `testing.TB` | `readFile` en `contract_examples_test.go`, `brInput` en `optimize_bench_test.go` |
| Aserción de tipo y `switch` de tipo | `scanObject` y `scanValue` en `decode.go` |
| Estrategia como tipo función | `unitOrder` en `units.go` |
| Interfaz propia y cuatro tipos que la cumplen | `constraint` en `constraint.go`, `minSupport` en `support.go`, `stacking` en `stacking.go`, `delivery` en `delivery.go`, `axleLimits` en `axles.go` |
| Interfaz opcional y cómo se pregunta por ella | `unitSorter`, `loadShifter` y `sorterOf` en `constraint.go`; `shiftLoad` en `extreme_points.go` |

## Para practicar

1. `run` recibe `out io.Writer`. Escribe en una prueba un tipo propio con un método `Write` que solo cuente los bytes, y
   pásaselo. ¿Tuviste que cambiar `run`?
2. Copia `UnitOrder`, `ByVolume` y `PriorityFirst` en un archivo `_test.go` de `internal/engine` y ordena tres piezas con
   el `sortUnits` del motor: `sortUnits(units, order.Compare)`. Funciona porque `order.Compare`, sin paréntesis, es una
   función con la firma de `unitOrder`. No copies el `sortUnits` del capítulo: ya existe uno. Después cambia el
   nombre del método de `ByVolume` y lee el error del compilador. Borra el archivo al terminar.
3. Responde sin ver el capítulo: ¿por qué `DecodeInput` no recibe un `[]byte`? ¿Qué se ganaría y qué se perdería?
