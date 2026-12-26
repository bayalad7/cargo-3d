package engine

// Go: un import con paréntesis trae varios paquetes de la librería estándar.
// "cmp" tiene Compare y Or, para comparar valores ordenables; "slices" tiene
// SortFunc, para ordenar un slice con una función de comparación.
import (
	"cmp"
	"slices"
)

// unit es UNA unidad de una pieza: la pieza de la entrada y cuál de sus
// unidades es. Una pieza con quantity 5 da cinco unit con number 0 a 4.
//
// # Cómo funciona
//
// El algoritmo coloca unidades, no piezas: cada unidad puede quedar en otro
// lugar, con otra orientación o sin colocar. expandUnits las arma y
// sortUnits las ordena antes de colocarlas
// (docs/src/conceptos/puntos-extremos.md §3).
//
// # Por qué así
//
// Guarda una COPIA de la pieza (CargoItem, no *CargoItem). Un puntero a un
// elemento de un slice deja de apuntar a la lista si alguien le hace append y
// Go la mueve a otro lugar de la memoria (capítulo 06 de la guía). La copia
// mide unos 128 bytes; con 1 000 unidades son 128 KB, nada. En la sesión 1.4.4
// se midió el algoritmo con los métodos de CargoItem por puntero y no fue más
// rápido (P-030, capítulo 06).
//
// Ojo: la copia es superficial. AllowedOrientations, Stackable y los demás
// campos puntero o slice siguen compartiendo sus datos con la pieza original.
// El algoritmo solo los lee, así que no hay problema.
//
// Va en minúscula (no exportado) porque solo lo usa el motor por dentro: lo
// que sale al exterior es el LoadPlan.
type unit struct {
	// item es la pieza a la que pertenece la unidad, con sus medidas, peso,
	// orientaciones y reglas.
	item CargoItem

	// number es cuál de las unidades de la pieza es, desde 0. Sirve para
	// desempatar el orden y para seguir una unidad en las pruebas.
	number int64
}

// expandUnits convierte la lista de piezas en la lista de sus unidades, en el
// orden de la entrada: primero todas las de la primera pieza, luego las de la
// segunda, y así.
//
// # Cómo funciona
//
// Cuenta primero cuántas unidades habrá y aparta el slice de una vez; después
// agrega quantity copias de cada pieza, numeradas desde 0.
//
// # Por qué así
//
// La entrada ya pasó Validate, así que quantity va de 1 a 10 000. Con una
// cantidad de 0 o negativa (que Validate rechaza) el ciclo de adentro
// simplemente no corre: no hay panic. El número total de unidades todavía no
// tiene tope en el contrato (P-034).
func expandUnits(items []CargoItem) []unit {
	// total es cuántas unidades habrá. Sumarlo antes permite apartar la
	// memoria de una vez.
	var total int64
	for _, it := range items {
		// max(it.Quantity, 0): si llegara una cantidad negativa, no resta.
		total += max(it.Quantity, 0)
	}

	// Go: make([]unit, 0, total) crea un slice de largo 0 y capacidad total.
	// El largo es cuántos elementos tiene; la capacidad, cuántos caben sin que
	// append tenga que apartar memoria nueva y copiar todo (capítulo 05).
	units := make([]unit, 0, total)

	for _, it := range items {
		// Go: "for n := range it.Quantity" recorre n = 0, 1, …, Quantity-1.
		// Desde Go 1.22, range acepta un entero. n tiene el tipo de
		// it.Quantity (int64), así que entra directo en number. Con 0 o menos
		// no da ninguna vuelta.
		for n := range it.Quantity {
			// it es la copia que da el range; al ponerla en el struct se copia
			// otra vez, así que cada unidad tiene su propia copia de la pieza.
			units = append(units, unit{item: it, number: n})
		}
	}

	return units
}

// unitOrder es una estrategia de ordenamiento: dice si la unidad a va antes
// (negativo), después (positivo) o empata (cero) con la unidad b.
//
// # Cómo funciona
//
// Es un TIPO FUNCIÓN: cualquier función con la firma func(a, b unit) int es un
// unitOrder. byVolume, byBaseArea y byWeight lo son, y se pasan a sortUnits
// como cualquier otro valor.
//
// [aprendizaje: funciones-como-valores] — capítulo 05b de la guía de Go.
//
// # Por qué así
//
// Es la misma convención que pide slices.SortFunc, así que una estrategia se
// pasa tal cual. Cambiar de estrategia es cambiar un argumento: las variantes
// de Optimize (docs/src/conceptos/puntos-extremos.md §4) y la metaheurística
// de la 2.2 eligen una sin tocar el código que ordena.
//
// El valor cero de un tipo función es nil; llamar a un unitOrder nil detiene
// el programa con panic. Por eso sortUnits lo revisa antes de usarlo.
type unitOrder func(a, b unit) int

// byVolume ordena de mayor a menor volumen (largo × ancho × alto): lo grande
// primero deja los huecos chicos para lo chico. La usan dos de las cuatro
// variantes de Optimize; las otras dos usan byBaseArea
// (docs/src/conceptos/puntos-extremos.md §3 y §4).
func byVolume(a, b unit) int {
	// Go: cmp.Compare(x, y) regresa -1 si x < y, 0 si son iguales y +1 si
	// x > y. Se compara b contra a (al revés) para que el MAYOR vaya primero.
	//
	// El volumen cabe en int64: cada medida es a lo más 30 000 mm en el
	// contrato, y 30 000³ = 2,7 × 10¹³, lejos del máximo de int64 (≈ 9,2 × 10¹⁸).
	return cmp.Or(cmp.Compare(b.item.Volume(), a.item.Volume()), tieBreak(a, b))
}

// byBaseArea ordena de mayor a menor área de base, con la pieza como viene
// (largo × ancho). Deja pisos parejos: las bases grandes abajo.
func byBaseArea(a, b unit) int {
	return cmp.Or(cmp.Compare(b.item.baseArea(), a.item.baseArea()), tieBreak(a, b))
}

// byWeight ordena de mayor a menor peso. Sirve cuando el peso se acaba antes
// que el espacio, o para dejar lo pesado abajo.
func byWeight(a, b unit) int {
	return cmp.Or(cmp.Compare(b.item.WeightKG, a.item.WeightKG), tieBreak(a, b))
}

// fragileLast regresa la estrategia order con un cambio: las piezas que no
// aguantan nada encima van al final, y dentro de cada grupo manda order.
//
// # Por qué así
//
// Una pieza así cierra el espacio que tiene arriba. Si va primero porque es
// grande, ocupa el piso y desperdicia toda esa columna. En 36 cargas BR con un
// tercio de los tipos frágiles, dejarlas al final subió la ocupación de 57 a
// 66 % (sesión 2.1.3). Si ninguna pieza es frágil, el orden no cambia.
//
// Go: la función que regresa es un closure (capítulo 05b, §2): recuerda order.
// Con un order nil regresa nil, y no una función que fallaría al usarse; así
// sortUnits y TestOptimizeVariantsHaveOrders lo siguen notando.
func fragileLast(order unitOrder) unitOrder {
	if order == nil {
		return nil
	}
	return func(a, b unit) int {
		aFragile, bFragile := a.item.maxOnTopKG() == 0, b.item.maxOnTopKG() == 0
		switch {
		case aFragile == bFragile:
			return order(a, b)
		case aFragile:
			return 1 // a después de b
		default:
			return -1
		}
	}
}

// sortedBy regresa la estrategia order con otra por delante: primero decide
// sorter, y order solo desempata.
func sortedBy(sorter unitSorter, order unitOrder) unitOrder {
	if order == nil { // como en fragileLast
		return nil
	}
	return func(a, b unit) int {
		return cmp.Or(sorter.Compare(a, b), order(a, b))
	}
}

// tieBreak desempata dos unidades cuya clave es igual: primero por id de la
// pieza, después por número de unidad, los dos de menor a mayor.
//
// # Cómo funciona
//
// Go: cmp.Or(x, y, …) regresa el primer argumento que no es cero (o cero si
// todos lo son). Con comparaciones, eso es «la primera que distingue»: si los
// ids son distintos manda el id; si son iguales, el número.
//
// Cuidado: cmp.Or es una función normal, así que Go calcula TODOS sus
// argumentos antes de llamarla, aunque el primero ya decida. Aquí no importa
// porque comparar cuesta poco y no tiene efectos; si un argumento fuera caro o
// cambiara algo, se escribiría con if.
//
// # Por qué así
//
// Dos piezas no pueden tener el mismo id (lo revisa Validate), y dentro de una
// pieza cada unidad tiene su número. Así ningún par de unidades distintas
// empata: el orden es TOTAL y sale siempre igual, aunque las piezas vengan en
// otro orden en el JSON.
//
// cmp.Compare con texto compara los BYTES de la cadena, no el orden del
// diccionario: "Z" va antes que "a" y "é" después de "z". Para desempatar da
// igual; lo que importa es que sea siempre el mismo orden.
func tieBreak(a, b unit) int {
	return cmp.Or(cmp.Compare(a.item.ID, b.item.ID), cmp.Compare(a.number, b.number))
}

// baseArea es el área de la base de la pieza como viene: largo × ancho, en
// mm². Cabe en int64 (a lo más 30 000² = 9 × 10⁸).
func (c CargoItem) baseArea() int64 {
	return c.LengthMM * c.WidthMM
}

// sortUnits ordena units en su lugar con la estrategia order.
//
// # Cómo funciona
//
// slices.SortFunc llama a order para comparar pares de unidades y reacomoda el
// slice que recibe: no crea uno nuevo. Quien llama ve el slice ya ordenado
// porque comparte el mismo arreglo de fondo (capítulo 05).
//
// # Por qué así
//
// Se usa SortFunc y no SortStableFunc. Un orden ESTABLE deja en su orden
// original a los elementos que empatan; aquí nunca empatan dos unidades
// distintas (tieBreak), así que los dos dan el mismo resultado y SortFunc es
// el más directo.
//
// Si order es nil, no ordena y deja units como estaba, en vez de detener el
// motor con panic. Pasar nil sería un error de programación: las variantes de
// Optimize son una lista fija de estrategias, y la prueba
// TestSortUnitsWithNilOrderLeavesUnitsAsTheyAre deja escrito qué pasa.
// Como el error no se notaría (el plan solo sale peor), la sesión 1.3.3 agrega
// una prueba de que ninguna variante trae una estrategia nil.
func sortUnits(units []unit, order unitOrder) {
	// Go: una función se compara con nil igual que un puntero o un mapa. Dos
	// funciones no se pueden comparar entre sí (no compila); solo contra nil.
	if order == nil {
		return
	}
	slices.SortFunc(units, order)
}
