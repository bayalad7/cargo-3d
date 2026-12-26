package engine

import (
	"cmp"
	"math"
	"slices"
)

// noStop es la parada de una pieza sin deliverySequence: baja después de todas.
const noStop = math.MaxInt64

// stop es la parada en que baja una unidad: 1 es la primera; noStop si la
// entrada no lo dice.
func (c CargoItem) stop() int64 {
	if c.DeliverySequence == nil {
		return noStop
	}
	return *c.DeliverySequence
}

// hasSeveralStops dice si la carga baja en más de una parada. Con una sola,
// ninguna pieza puede estorbarle a otra entrega.
func hasSeveralStops(items []CargoItem) bool {
	return slices.ContainsFunc(items, func(it CargoItem) bool { return it.stop() != items[0].stop() })
}

// delivery es la restricción de entrega: al llegar a una parada, su carga sale
// sin mover la de las siguientes (docs/src/conceptos/restricciones.md, «Orden de
// descarga»).
type delivery struct {
	// hasDoor dice por dónde se descarga: por la puerta o, sin ella, por
	// cualquiera de los dos lados.
	hasDoor bool
}

// Además de constraint, delivery cumple la interfaz opcional unitSorter.
var (
	_ constraint = delivery{}
	_ unitSorter = delivery{}
)

// Compare pone primero lo que baja al último, para que quede al fondo.
func (delivery) Compare(a, b unit) int {
	return cmp.Compare(b.item.stop(), a.item.stop())
}

// Check regresa DELIVERY_ORDER_BLOCKED si, al agregar next, alguna pieza se queda
// sin salida, o "" si todas pueden salir en su parada.
//
// # Cómo funciona
//
// Junta las salidas que le tapan a next las que ya estaban. Después revisa a
// quién le tapa next una salida, y si a esa pieza le queda otra.
func (d delivery) Check(load []placedPiece, next placedPiece) UnplacedReason {
	var blocked exits
	for i := range load {
		blocked |= d.blockedBy(&next, &load[i])
	}
	if blocked == allExits {
		return ReasonDeliveryOrderBlocked
	}

	for i := range load {
		blocked := d.blockedBy(&load[i], &next)
		if blocked == 0 {
			continue
		}
		for j := range load {
			blocked |= d.blockedBy(&load[i], &load[j])
		}
		if blocked == allExits {
			return ReasonDeliveryOrderBlocked
		}
	}
	return ""
}

// exits es un conjunto de salidas tapadas: un bit por salida.
//
// Go: "|" une dos conjuntos bit por bit, y "a |= b" es a = a | b. leftExit |
// rightExit son los dos bits encendidos, 3.
type exits uint8

const (
	leftExit  exits = 1 << iota // z menor; Go: 1 << 0, el bit de la derecha
	rightExit                   // z mayor; repite la fórmula con iota = 1: 1 << 1

	allExits = leftExit | rightExit
)

// blockedBy dice qué salidas de piece tapa other. Solo estorba lo que baja en una
// parada posterior.
//
// # Cómo funciona
//
//   - Si other está apoyada en piece, las tapa todas.
//   - Con puerta, la única salida es hacia x mayor: se tapa si other empieza
//     donde piece termina, o más adelante, y comparten ancho.
//   - Sin puerta, piece puede salir por la izquierda o por la derecha: other tapa
//     el lado en que está, si comparten largo.
//
// En los dos casos, other solo estorba si tiene alguna parte más abajo que la
// cara de arriba de piece.
//
// # Por qué así
//
// La salida cuenta desde el piso, y no solo a la altura de piece: el montacargas
// no pasa sobre una tarima ajena, aunque sea baja (ADR-0035). Lo que está debajo
// de piece no cuenta, aunque se asome hacia la salida: es un límite conocido (P-078).
func (d delivery) blockedBy(piece, other *placedPiece) exits {
	if other.stop <= piece.stop {
		return 0
	}
	p, o := &piece.box, &other.box
	if o.Contact(*p) > 0 {
		return allExits
	}
	if o.YMM >= p.maxY() {
		return 0
	}

	if d.hasDoor {
		if o.XMM >= p.maxX() && overlap(p.ZMM, p.maxZ(), o.ZMM, o.maxZ()) > 0 {
			return allExits
		}
		return 0
	}
	if overlap(p.XMM, p.maxX(), o.XMM, o.maxX()) == 0 {
		return 0
	}
	switch {
	case o.maxZ() <= p.ZMM:
		return leftExit
	case o.ZMM >= p.maxZ():
		return rightExit
	default: // está debajo de piece: no estorba
		return 0
	}
}
