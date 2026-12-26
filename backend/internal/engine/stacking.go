package engine

import (
	"math"
	"slices"
)

// noTopLimit es lo que aguanta encima una pieza sin límite: el int64 más
// grande, que ninguna carga alcanza.
const noTopLimit = math.MaxInt64

// gramsPerKG: el peso se reparte en gramos. En kilos, redondear cada parte
// exageraba lo que cargan las cajas ligeras: con 1 kg por caja y ocho niveles
// cruzados daba 28 kg en lugar de 7,5 (sesión 2.1.3).
const gramsPerKG = 1000

// maxOnTopKG es cuánto peso aguanta encima una unidad: 0 si no es apilable,
// aunque traiga MaxLoadOnTopKG; si no, ese campo, o noTopLimit si no vino.
func (c CargoItem) maxOnTopKG() int64 {
	switch {
	case !c.IsStackable():
		return 0
	case c.MaxLoadOnTopKG == nil:
		return noTopLimit
	default:
		return *c.MaxLoadOnTopKG
	}
}

// stacking es la restricción de apilado: ninguna pieza carga encima más de lo
// que aguanta (docs/src/conceptos/restricciones.md, «Apilado»).
//
// No tiene campos: el límite de cada pieza viaja en placedPiece.
type stacking struct{}

var _ constraint = stacking{}

// Check regresa NO_SPACE_AVAILABLE si, al agregar next, alguna pieza cargaría
// más de lo que aguanta, o "" si todas aguantan.
//
// # Cómo funciona
//
// Revisa a next, que puede entrar debajo de otras, y a todas las que quedan
// debajo de ella, en cualquier nivel.
//
// # Por qué así
//
// Las demás no hacen falta: ya aguantaban, y next no les pone peso. Si acaso se
// lo quita, cuando ayuda a sostener una pieza que antes cargaban ellas solas.
func (stacking) Check(load []placedPiece, next placedPiece) UnplacedReason {
	p := pile{load: load, next: next}

	// under son las piezas por revisar. Crece mientras se recorre: cada una
	// agrega las que la sostienen, si todavía no están. Go: "for i := 0; i <
	// len(under)" vuelve a leer el largo en cada vuelta; un range lo leería una
	// sola vez y no vería las que se agregan.
	under := []int{len(load)} // next
	for i := 0; i < len(under); i++ {
		piece := p.at(under[i])
		// noTopLimit se revisa antes: por 1 000 no cabe en un int64.
		if piece.maxOnTopKG != noTopLimit && p.onTopGrams(under[i]) > piece.maxOnTopKG*gramsPerKG {
			return ReasonNoSpaceAvailable
		}
		for j := range p.len() {
			if piece.box.Contact(p.at(j).box) > 0 && !slices.Contains(under, j) {
				under = append(under, j)
			}
		}
	}
	return ""
}

// pile es la carga con una pieza más, para calcular cuánto peso tiene encima
// cada una. Las piezas se nombran por número: las de load y, al final, next.
//
// # Por qué así
//
// append(load, next) sería más corto, pero escribiría next en el arreglo de
// fondo de la carga, que es de quien llama (capítulo 05 de la guía).
type pile struct {
	load []placedPiece
	next placedPiece

	// known guarda lo ya calculado por onTopGrams en esta consulta.
	known map[int]int64
}

// len es cuántas piezas hay, contando a next.
func (p *pile) len() int {
	return len(p.load) + 1
}

// at regresa la pieza número i, sin copiarla.
func (p *pile) at(i int) *placedPiece {
	if i == len(p.load) {
		return &p.next
	}
	return &p.load[i]
}

// onTopGrams es cuánto peso carga encima la pieza i, en gramos y contando todos
// los niveles.
//
// # Cómo funciona
//
// Cada pieza de arriba reparte su peso más el que ella carga entre las que la
// sostienen, según el área de contacto y redondeando cada parte hacia arriba al
// gramo.
//
// Go: una función puede llamarse a sí misma; se llama recursión. Para saber
// cuánto baja de la pieza de arriba, onTopGrams se pregunta cuánto carga esa, y así
// hasta llegar a una que no tiene nada encima, donde el ciclo no suma nada.
// Siempre termina porque cada paso sube: ninguna pieza está encima de sí misma.
//
// # Por qué así
//
// known evita repetir cuentas: si una pieza descansa en dos, las dos preguntan
// por ella, y en una pila alta las preguntas se duplicarían en cada nivel.
//
// El producto cabe en int64: el peso no pasa de maxPayloadKg (200 000 kg, 2 × 10⁸
// g) más los redondeos, y una base mide a lo más 9 × 10⁸ mm². Son 1,8 × 10¹⁷, y
// el máximo es 9,2 × 10¹⁸.
func (p *pile) onTopGrams(i int) int64 {
	if grams, ok := p.known[i]; ok { // Go: leer de un mapa nil es válido y no encuentra nada
		return grams
	}

	var sum int64
	below := p.at(i).box
	for j := range p.len() {
		above := p.at(j)
		area := above.box.Contact(below)
		if area == 0 {
			continue
		}
		sum += ceilDiv((above.weightKG*gramsPerKG+p.onTopGrams(j))*area, p.supportedArea(j))
	}

	// Escribir en un mapa nil sí detiene el programa: se crea al usarse.
	if p.known == nil {
		p.known = make(map[int]int64)
	}
	p.known[i] = sum
	return sum
}

// supportedArea es el área de la base de la pieza i que descansa sobre otras,
// en mm².
func (p *pile) supportedArea(i int) int64 {
	var area int64
	box := p.at(i).box
	for j := range p.len() {
		area += box.Contact(p.at(j).box)
	}
	return area
}

// ceilDiv divide a entre b y redondea hacia arriba. Solo con a ≥ 0 y b > 0.
func ceilDiv(a, b int64) int64 {
	return (a + b - 1) / b
}
