package engine

import (
	"slices"
	"testing"
)

// rejectBefore es una restricción falsa: rechaza, con reason, todo lo que
// empiece antes de xMM. Con ella se prueba el algoritmo sin depender de las
// reglas de verdad.
type rejectBefore struct {
	xMM    int64
	reason UnplacedReason
}

func (r rejectBefore) Check(_ []placedPiece, next placedPiece) UnplacedReason {
	if next.box.XMM < r.xMM {
		return r.reason
	}
	return ""
}

// TestUnplacedReasonComesFromTheCandidateThatWentFurthest revisa qué motivo
// lleva una pieza que no se coloca cuando hay varias restricciones: el de la
// candidata que cumplió más, no el de la primera ni el de la última revisada.
//
// Hay dos lugares para la pieza: x = 0 y x = 600, delante de la que ya está.
func TestUnplacedReasonComesFromTheCandidateThatWentFurthest(t *testing.T) {
	const first, second UnplacedReason = "FIRST", "SECOND"
	const never = 10_000 // más allá del equipo: rechaza todos los lugares

	tests := []struct {
		name        string
		constraints []constraint
		quantity    int64
		want        []UnplacedItem
	}{
		{name: "sin restricciones se coloca", quantity: 1, want: []UnplacedItem{}},
		{name: "la primera rechaza los dos lugares", quantity: 1,
			constraints: []constraint{rejectBefore{never, first}, rejectBefore{never, second}},
			want:        []UnplacedItem{{ItemID: "nueva", Quantity: 1, Reason: first}}},
		{name: "un lugar llega a la segunda: su motivo gana", quantity: 1,
			constraints: []constraint{rejectBefore{600, first}, rejectBefore{never, second}},
			want:        []UnplacedItem{{ItemID: "nueva", Quantity: 1, Reason: second}}},
		{name: "el lugar que llega más lejos se revisa primero: gana igual", quantity: 1,
			constraints: []constraint{rejectFrom{600, first}, rejectBefore{never, second}},
			want:        []UnplacedItem{{ItemID: "nueva", Quantity: 1, Reason: second}}},
		{name: "las unidades que siguen llevan el mismo motivo", quantity: 3,
			constraints: []constraint{rejectBefore{never, first}},
			want:        []UnplacedItem{{ItemID: "nueva", Quantity: 3, Reason: first}}},
		{name: "un lugar cumple todo: se coloca", quantity: 1,
			constraints: []constraint{rejectBefore{600, first}, rejectBefore{600, second}},
			want:        []UnplacedItem{}},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			p := testPacker()
			p.constraints = tt.constraints
			p.points = []Point{{}, {XMM: 600}}
			item := CargoItem{ID: "nueva", LengthMM: 300, WidthMM: 500, HeightMM: 500, WeightKG: 1, Quantity: tt.quantity}
			for n := range tt.quantity {
				p.pack(unit{item: item, number: n}, []Orientation{OrientationLWH}, "")
			}
			if !slices.Equal(p.plan.Unplaced, tt.want) {
				t.Errorf("no colocadas = %+v, quería %+v", p.plan.Unplaced, tt.want)
			}
		})
	}
}

// rejectFrom es lo contrario de rejectBefore: rechaza desde xMM en adelante.
type rejectFrom struct {
	xMM    int64
	reason UnplacedReason
}

func (r rejectFrom) Check(_ []placedPiece, next placedPiece) UnplacedReason {
	if next.box.XMM >= r.xMM {
		return r.reason
	}
	return ""
}

// TestNoRoomAtAllIsNoSpaceAvailable revisa que, si ninguna candidata llega a las
// restricciones, el motivo sea la falta de espacio.
func TestNoRoomAtAllIsNoSpaceAvailable(t *testing.T) {
	p := testPacker(placedPiece{box: Box{DXMM: 1000, DYMM: 500, DZMM: 500}, maxOnTopKG: noTopLimit})
	p.constraints = []constraint{rejectBefore{10_000, "FIRST"}}

	item := CargoItem{ID: "nueva", LengthMM: 300, WidthMM: 500, HeightMM: 500, WeightKG: 1, Quantity: 1}
	p.pack(unit{item: item}, []Orientation{OrientationLWH}, "")

	want := []UnplacedItem{{ItemID: "nueva", Quantity: 1, Reason: ReasonNoSpaceAvailable}}
	if !slices.Equal(p.plan.Unplaced, want) {
		t.Errorf("no colocadas = %+v, quería %+v", p.plan.Unplaced, want)
	}
}
