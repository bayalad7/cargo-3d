package engine

import (
	"math/rand/v2"
	"slices"
	"testing"
)

// drop es una pieza para las pruebas de entrega: su parada, su esquina mínima y
// sus medidas, en el orden x, y, z.
func drop(stop, x, y, z, dx, dy, dz int64) placedPiece {
	return placedPiece{box: Box{XMM: x, YMM: y, ZMM: z, DXMM: dx, DYMM: dy, DZMM: dz}, maxOnTopKG: noTopLimit, stop: stop}
}

// isTrapped dice si la pieza i no puede salir en su parada, por un camino
// distinto al de delivery: arma la caja que barre la pieza al salir, del piso a su
// cara de arriba, y busca si algo de otra parada la toca.
func isTrapped(pieces []placedPiece, i int, hasDoor bool) bool {
	const far = 100_000 // más largo que cualquier equipo
	b := pieces[i].box
	low := Box{XMM: b.XMM, YMM: -far, ZMM: b.ZMM, DXMM: b.DXMM, DYMM: b.maxY() + far, DZMM: b.DZMM}

	var ways []Box
	if hasDoor {
		front := low
		front.XMM, front.DXMM = b.maxX(), far
		ways = []Box{front}
	} else {
		left, right := low, low
		left.ZMM, left.DZMM = b.ZMM-far, far
		right.ZMM, right.DZMM = b.maxZ(), far
		ways = []Box{left, right}
	}
	for _, way := range ways {
		clear := true
		for _, other := range pieces {
			if other.stop <= pieces[i].stop {
				continue
			}
			if other.box.Contact(b) > 0 {
				return true
			}
			// Lo que empieza antes de donde sale la pieza está debajo de ella o a
			// un lado: no se atraviesa.
			startsBefore := hasDoor && other.box.XMM < b.maxX() ||
				!hasDoor && other.box.ZMM < b.maxZ() && other.box.maxZ() > b.ZMM
			if !startsBefore && way.Intersects(other.box) {
				clear = false
			}
		}
		if clear {
			return false
		}
	}
	return true
}

// TestLaterStopsMustNotTrapEarlierOnes revisa qué es estorbar, con la pieza que
// baja primero ya colocada y otra que entra después, y también al revés: el
// resultado no depende de cuál se colocó antes.
func TestLaterStopsMustNotTrapEarlierOnes(t *testing.T) {
	first := drop(1, 1000, 500, 1000, 1000, 500, 1000) // x 1000–2000, y 500–1000, z 1000–2000

	tests := []struct {
		name         string
		other        placedPiece
		door, noDoor bool // ¿se puede, con puerta y sin puerta?
	}{
		{"delante, a su altura", drop(2, 2000, 500, 1000, 500, 500, 1000), false, true},
		{"delante, con espacio de por medio", drop(2, 4000, 500, 1000, 500, 500, 1000), false, true},
		{"delante, en el piso y más baja", drop(2, 2000, 0, 1000, 500, 100, 1000), false, true},
		{"delante, comparte 1 mm de ancho", drop(2, 2000, 0, 1999, 500, 500, 500), false, true},
		{"delante, pero al lado", drop(2, 2000, 0, 2000, 500, 500, 500), true, true},
		{"delante, justo por arriba", drop(2, 2000, 1000, 1000, 500, 500, 1000), true, true},
		{"delante, 1 mm más abajo que su cara de arriba", drop(2, 2000, 999, 1000, 500, 500, 1000), false, true},
		{"detrás", drop(2, 0, 0, 1000, 1000, 1000, 1000), true, true},
		{"encima", drop(2, 1000, 1000, 1000, 1000, 500, 1000), false, false},
		{"encima, tocando 1 mm", drop(2, 1999, 1000, 1000, 1000, 500, 1000), false, false},
		{"más arriba, sin tocarla", drop(2, 1000, 1001, 1000, 1000, 500, 1000), true, true},
		{"debajo", drop(2, 1000, 0, 1000, 1000, 500, 1000), true, true},
		{"debajo y salida hacia la puerta", drop(2, 1000, 0, 1000, 3000, 500, 1000), true, true},
		{"a un lado", drop(2, 1000, 0, 0, 1000, 500, 1000), true, true},
		{"delante, de la misma parada", drop(1, 2000, 0, 1000, 500, 500, 1000), true, true},
		{"delante, de una parada anterior", drop(0, 2000, 0, 1000, 500, 500, 1000), true, true},
		{"delante, sin parada: baja después de todas", drop(noStop, 2000, 0, 1000, 500, 500, 1000), false, true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			for _, side := range []struct {
				name string
				rule delivery
				fits bool
			}{{"con puerta", delivery{hasDoor: true}, tt.door}, {"sin puerta", delivery{}, tt.noDoor}} {
				want := UnplacedReason("")
				if !side.fits {
					want = ReasonDeliveryOrderBlocked
				}
				if got := side.rule.Check([]placedPiece{first}, tt.other); got != want {
					t.Errorf("%s, entra la otra: Check = %q, quería %q", side.name, got, want)
				}
				if got := side.rule.Check([]placedPiece{tt.other}, first); got != want {
					t.Errorf("%s, entra la que baja primero: Check = %q, quería %q", side.name, got, want)
				}
			}
		})
	}
}

// TestWithoutDoorOneFreeSideIsEnough: en una plataforma, una pieza queda atrapada
// solo cuando le tapan los dos lados, sin importar cuál de las tres entra al
// final.
func TestWithoutDoorOneFreeSideIsEnough(t *testing.T) {
	middle := drop(1, 0, 0, 1000, 1000, 1000, 1000)
	left := drop(2, 0, 0, 0, 1000, 500, 1000)
	right := drop(3, 999, 0, 2000, 1000, 500, 400) // comparte 1 mm de largo

	for _, order := range [][]placedPiece{{middle, left, right}, {right, middle, left}, {left, right, middle}} {
		if got := (delivery{}).Check(order[:1], order[1]); got != "" {
			t.Errorf("con un lado libre: Check = %q, quería que cupiera", got)
		}
		if got := (delivery{}).Check(order[:2], order[2]); got != ReasonDeliveryOrderBlocked {
			t.Errorf("con los dos lados tapados: Check = %q, quería %q", got, ReasonDeliveryOrderBlocked)
		}
	}

	right.box.XMM = 1000 // ya no comparte largo
	if got := (delivery{}).Check([]placedPiece{middle, left}, right); got != "" {
		t.Errorf("con el lado derecho libre por 1 mm: Check = %q, quería que cupiera", got)
	}
}

// TestDeliveryMatchesCheckingEveryPiece compara Check con revisar todas las
// piezas de otra forma (isTrapped), en cargas al azar.
func TestDeliveryMatchesCheckingEveryPiece(t *testing.T) {
	accepted, rejected := map[bool]int{}, map[bool]int{} // por hasDoor
	for seed := range uint64(300) {
		rng := rand.New(rand.NewPCG(2, seed))
		hasDoor := seed%2 == 0
		var load []placedPiece
		for range 60 {
			next := drop(1+rng.Int64N(3), 100*rng.Int64N(12), 100*rng.Int64N(4), 100*rng.Int64N(6),
				100*(1+rng.Int64N(4)), 100*(1+rng.Int64N(2)), 100*(1+rng.Int64N(3)))
			if slices.ContainsFunc(load, func(q placedPiece) bool { return next.box.Intersects(q.box) }) {
				continue
			}
			all := append(slices.Clone(load), next)
			free := true
			for i := range all {
				free = free && !isTrapped(all, i, hasDoor)
			}
			if got := (delivery{hasDoor: hasDoor}).Check(load, next) == ""; got != free {
				t.Fatalf("semilla %d: Check acepta = %v y la cuenta completa dice %v\ncarga: %+v\nnueva: %+v", seed, got, free, load, next)
			}
			if !free {
				rejected[hasDoor]++
				continue
			}
			accepted[hasDoor]++
			load = all
		}
	}
	for _, hasDoor := range []bool{true, false} {
		if accepted[hasDoor] < 500 || rejected[hasDoor] < 500 {
			t.Errorf("puerta %v: aceptadas %d, rechazadas %d: son muy pocas", hasDoor, accepted[hasDoor], rejected[hasDoor])
		}
	}
}

// TestDeliveryIsOnlyActiveWithSeveralStops: una carga de una sola parada no paga
// por la restricción ni cambia de orden.
func TestDeliveryIsOnlyActiveWithSeveralStops(t *testing.T) {
	one, two := new(int64(1)), new(int64(2))
	tests := []struct {
		name  string
		stops []*int64
		want  bool
	}{
		{"ninguna dice su parada", []*int64{nil, nil}, false},
		{"todas en la misma", []*int64{two, new(int64(2))}, false},
		{"dos paradas", []*int64{one, two}, true},
		{"una sin parada", []*int64{one, nil}, true},
		{"una sola pieza", []*int64{one}, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			in := syntheticInput(len(tt.stops), 1)
			for i, stop := range tt.stops {
				in.Items[i].DeliverySequence = stop
			}
			constraints := activeConstraints(in, in.Container.Sections[0])
			if got := sorterOf(constraints) != nil; got != tt.want {
				t.Errorf("la entrega está activa = %v, quería %v", got, tt.want)
			}
			if got := len(variantsFor(in.Items, constraints)); got != len(variants) {
				t.Errorf("hay %d variantes, quería %d", got, len(variants))
			}
		})
	}
}

// TestVariantsCombineStopsAndFragile revisa los dos órdenes que se prueban con
// paradas y piezas frágiles: en la primera mitad manda la parada; en la segunda,
// lo frágil va después de todo.
func TestVariantsCombineStopsAndFragile(t *testing.T) {
	cube := func(id string, side, stop int64, fragile bool) CargoItem {
		return CargoItem{ID: id, LengthMM: side, WidthMM: side, HeightMM: side, WeightKG: 1, Quantity: 1, DeliverySequence: &stop, Stackable: new(!fragile)}
	}
	items := []CargoItem{
		cube("firme-1", 900, 1, false), cube("fragil-1", 800, 1, true),
		cube("firme-2", 300, 2, false), cube("fragil-2", 950, 2, true),
		{ID: "sin-parada", LengthMM: 200, WidthMM: 200, HeightMM: 200, WeightKG: 1, Quantity: 1},
	}
	list := variantsFor(items, []constraint{delivery{}})
	if len(list) != 2*len(variants) {
		t.Fatalf("hay %d variantes, quería %d", len(list), 2*len(variants))
	}
	for i, v := range list {
		want := []string{"sin-parada#0", "firme-2#0", "fragil-2#0", "firme-1#0", "fragil-1#0"}
		if i >= len(variants) {
			want = []string{"sin-parada#0", "firme-2#0", "firme-1#0", "fragil-2#0", "fragil-1#0"}
		}
		units := expandUnits(items)
		sortUnits(units, v.order)
		if got := labels(units); !slices.Equal(got, want) {
			t.Errorf("%s: orden = %v, quería %v", v.name, got, want)
		}
		if v.reverseOrientations != variants[i%len(variants)].reverseOrientations {
			t.Errorf("%s: perdió el sentido de las orientaciones", v.name)
		}
	}
	if sortedBy(delivery{}, nil) != nil {
		t.Error("sortedBy con un orden nil no es nil: escondería una variante sin estrategia")
	}
}

// TestBothFragileOrdersAreNeeded: ninguno de los dos órdenes gana siempre. Por
// parada conviene cuando la carga es holgada; lo frágil al final, cuando no cabe
// todo. Si uno dejara de ganar, sobraría la mitad de las variantes.
func TestBothFragileOrdersAreNeeded(t *testing.T) {
	// wins cuenta en cuántas cargas gana cada orden, con el percent por ciento de
	// las piezas de cada instancia BR.
	wins := func(percent int64) (byStop, fragileAtEnd int) {
		for _, set := range []int{1, 5, 10} {
			for line := 21; line <= 28; line++ {
				in := withStops(brInput(t, set, line), 3, true)
				for i := range in.Items {
					in.Items[i].Quantity = max(1, in.Items[i].Quantity*percent/100)
				}
				var best [2]int64 // el mejor volumen de cada mitad de las variantes
				for i, v := range variantsFor(in.Items, activeConstraints(in, in.Container.Sections[0])) {
					half := i / len(variants)
					best[half] = max(best[half], runVariant(t, in, v).loadedVolumeMM3)
				}
				if best[0] > best[1] {
					byStop++
				}
				if best[1] > best[0] {
					fragileAtEnd++
				}
			}
		}
		return byStop, fragileAtEnd
	}

	for _, tt := range []struct {
		name         string
		percent      int64
		byStopIsBest bool
	}{{"carga holgada", 45, true}, {"no cabe todo", 100, false}} {
		byStop, fragileAtEnd := wins(tt.percent)
		t.Logf("%s: por parada gana en %d y lo frágil al final en %d", tt.name, byStop, fragileAtEnd)
		if (byStop > fragileAtEnd) != tt.byStopIsBest {
			t.Errorf("%s: por parada gana en %d y lo frágil al final en %d", tt.name, byStop, fragileAtEnd)
		}
	}
}
