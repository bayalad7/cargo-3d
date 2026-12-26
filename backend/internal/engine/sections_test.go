package engine

import (
	"math/rand/v2"
	"slices"
	"testing"
)

// stepDeck regresa una plataforma escalonada de 3 000 + 6 000 mm de largo: el tramo
// de adelante va 500 mm más alto, y las dos camas llegan a la misma altura total.
func stepDeck(items ...CargoItem) EngineInput {
	return EngineInput{
		SchemaVersion: Version,
		Container: Container{ID: "escalonada", MaxPayloadKG: 20000, Sections: []Section{
			{ID: "alto", YMM: 500, LengthMM: 3000, WidthMM: 2000, HeightMM: 2000},
			{ID: "bajo", XMM: 3000, LengthMM: 6000, WidthMM: 2000, HeightMM: 2500},
		}},
		Items: items,
	}
}

// uprightBox regresa quantity cajas de esas medidas y 100 kg que no se giran.
func uprightBox(id string, length, width, height, quantity int64) CargoItem {
	return CargoItem{ID: id, LengthMM: length, WidthMM: width, HeightMM: height, WeightKG: 100, Quantity: quantity,
		AllowedOrientations: []Orientation{OrientationLWH}}
}

// optimized corre Optimize y revisa que el plan sea físicamente posible.
func optimized(t *testing.T, in EngineInput) LoadPlan {
	t.Helper()
	plan, err := Optimize(t.Context(), in)
	if err != nil {
		t.Fatal(err)
	}
	checkPlanPhysics(t, in, plan)
	return plan
}

// TestNoPieceCrossesTheStep: cada pieza va completa en un tramo. Una de 7 000 mm
// cabe en los 9 000 del equipo, pero en ningún tramo. De cinco cajas de 2 000, una va
// en el alto y tres llenan el bajo; la quinta queda fuera, porque los 1 000 que sobran
// en el alto no alcanzan y no se juntan con el bajo.
func TestNoPieceCrossesTheStep(t *testing.T) {
	long := optimized(t, stepDeck(uprightBox("tubo", 7000, 200, 200, 1)))
	want := []UnplacedItem{{ItemID: "tubo", Quantity: 1, Reason: ReasonExceedsDimensions}}
	if len(long.Placements) != 0 || !slices.Equal(long.Unplaced, want) {
		t.Errorf("tubo: colocadas %d y sin colocar %+v; quería %+v", len(long.Placements), long.Unplaced, want)
	}

	plan := optimized(t, stepDeck(uprightBox("caja", 2000, 2000, 2000, 5)))
	var got []string
	for _, pl := range plan.Placements {
		got = append(got, pl.SectionID)
	}
	if want := []string{"alto", "bajo", "bajo", "bajo"}; !slices.Equal(got, want) {
		t.Errorf("tramos = %v, quería %v", got, want)
	}
}

// TestEachSectionHasItsOwnFloor: la altura del piso del tramo alto no es piso en el
// bajo. Ahí, una pieza a 500 mm necesita algo debajo.
func TestEachSectionHasItsOwnFloor(t *testing.T) {
	rule := activeConstraints(stepDeck(uprightBox("caja", 1000, 1000, 500, 1)))[0]
	at := func(x, y int64, section int) placedPiece {
		return placedPiece{box: Box{XMM: x, YMM: y, DXMM: 1000, DYMM: 500, DZMM: 1000}, maxOnTopKG: noTopLimit, section: section}
	}
	tests := []struct {
		name string
		load []placedPiece
		next placedPiece
		want UnplacedReason
	}{
		{"en el piso del alto", nil, at(0, 500, 0), ""},
		{"a esa altura, pero en el bajo", nil, at(3000, 500, 1), ReasonNoSpaceAvailable},
		{"en el bajo, sobre otra", []placedPiece{at(3000, 0, 1)}, at(3000, 500, 1), ""},
	}
	for _, tt := range tests {
		if got := rule.Check(tt.load, tt.next); got != tt.want {
			t.Errorf("%s: Check = %q, quería %q", tt.name, got, tt.want)
		}
	}
}

// TestSectionOrderDoesNotChangeThePlan: los tramos pueden venir en cualquier orden, y
// ordenarlos por dentro no cambia la entrada de quien llama.
func TestSectionOrderDoesNotChangeThePlan(t *testing.T) {
	in := stepDeck(uprightBox("caja", 900, 900, 900, 30))
	want := optimized(t, in)

	slices.Reverse(in.Container.Sections)
	got := optimized(t, in)
	if !slices.Equal(got.Placements, want.Placements) {
		t.Error("con los tramos al revés el plan cambió")
	}
	if in.Container.Sections[0].ID != "bajo" {
		t.Error("Optimize cambió el orden de los tramos de la entrada")
	}
}

// TestGapBetweenSectionsStaysEmpty: entre dos tramos puede haber un hueco, como la
// rampa del cuello, y ahí no va nada.
func TestGapBetweenSectionsStaysEmpty(t *testing.T) {
	in := stepDeck(uprightBox("caja", 700, 700, 700, 60))
	in.Container.Sections[1].XMM = 3400
	plan := optimized(t, in)
	if !slices.ContainsFunc(plan.Placements, func(pl Placement) bool { return pl.XMM == 3400 }) {
		t.Error("ninguna pieza empieza donde empieza el segundo tramo")
	}
}

// TestFullSectionDoesNotStopTheOthers: el tramo de adelante está lleno y no se puede
// recorrer, pero el de atrás sí, y con eso los ejes cumplen (P-073). Recorriendo todo
// lo mismo, la segunda pieza no entraría.
func TestFullSectionDoesNotStopTheOthers(t *testing.T) {
	in := stepDeck(uprightBox("arriba", 3000, 2000, 1000, 1), uprightBox("abajo", 2000, 1900, 2300, 1))
	in.Items[0].WeightKG, in.Items[1].WeightKG = 1000, 1000
	// Centros en 1 500 y 4 000; con los apoyos en 0 y 8 000:
	//   atrás = 1 000 × (1 500 + 4 000) / 8 000 = 687,5 kg, y al frente quedan 1 312,5.
	// Para dejar 1 200 al frente hay que pasar 112,5 kg: 112,5 × 8 000 / 1 000 = 900 mm.
	in.Container.AxleSupports = []AxleSupport{{ID: "frente", XMM: 0, MaxLoadKG: 1200}, {ID: "atras", XMM: 8000, MaxLoadKG: 5000}}

	plan := optimized(t, in)
	if len(plan.Placements) != 2 {
		t.Fatalf("colocadas = %d, quería 2: %+v", len(plan.Placements), plan.Unplaced)
	}
	for _, pl := range plan.Placements {
		if want := map[string]int64{"arriba": 0, "abajo": 3900}[pl.ItemID]; pl.XMM != want {
			t.Errorf("%s quedó en x = %d, quería %d", pl.ItemID, pl.XMM, want)
		}
	}
}

// TestSectionShiftMatchesTryingAll compara la cuenta con probar todos los
// corrimientos de tres tramos, en cargas chicas al azar. Lo aceptado siempre cumple.
// Lo rechazado no tiene solución, salvo que quede justa por menos de lo que pesa
// 1 mm de recorrido: el límite que declara shiftFor.
func TestSectionShiftMatchesTryingAll(t *testing.T) {
	var still, several, rejected, tight int
	for seed := range uint64(8000) {
		rng := rand.New(rand.NewPCG(6, seed))
		var load []placedPiece
		var room [maxSections]int64
		var heaviest, weight int64
		for i := range room {
			length := 18 + rng.Int64N(13) // de 18 a 30: quedan de 0 a 12 mm libres
			room[i] = 30 - length
			p := weightAt(1+rng.Int64N(60), 30*int64(i), length)
			p.section = i
			heaviest = max(heaviest, p.weightKG)
			weight += p.weightKG
			load = append(load, p)
		}
		rule := axleLimits{
			front:   AxleSupport{XMM: rng.Int64N(40) - 20, MaxLoadKG: 1 + rng.Int64N(weight)},
			rear:    AxleSupport{XMM: 60 + rng.Int64N(30)},
			endsXMM: [maxSections]int64{30, 60, 90},
		}
		// Entre los dos admiten justo lo que pesa la carga o poco más: ahí es donde
		// puede fallar la cuenta.
		rule.rear.MaxLoadKG = max(1, weight-rule.front.MaxLoadKG+rng.Int64N(4))

		// Cuánto pasa cada apoyo de su límite con esos corrimientos, al doble y por
		// la distancia entre apoyos. Cero o menos es que cumple.
		over := func(shifts [maxSections]int64) (front, rear int64) {
			span := 2 * (rule.rear.XMM - rule.front.XMM)
			front, rear = -rule.front.MaxLoadKG*span, -rule.rear.MaxLoadKG*span
			for i, p := range load {
				center := 2*(p.box.XMM+shifts[i]) + p.box.DXMM
				front += p.weightKG * (2*rule.rear.XMM - center)
				rear += p.weightKG * (center - 2*rule.front.XMM)
			}
			return front, rear
		}

		last := len(load) - 1
		if rule.Check(load[:last], load[last]) == "" {
			shifts := rule.Shift(load)
			front, rear := over(shifts)
			moved := 0
			for i, shift := range shifts {
				if shift < 0 || shift > room[i] {
					t.Fatalf("semilla %d: el tramo %d se recorre %d y tiene %d libres", seed, i, shift, room[i])
				}
				if shift > 0 {
					moved++
				}
			}
			if front > 0 || rear > 0 {
				t.Fatalf("semilla %d: con %v un apoyo se pasa (%d, %d)", seed, shifts, front, rear)
			}
			switch {
			case moved == 0:
				still++
			case moved > 1:
				several++
			}
			continue
		}

		rejected++
		missed := false
		for a := range room[0] + 1 {
			for b := range room[1] + 1 {
				for c := range room[2] + 1 {
					front, rear := over([maxSections]int64{a, b, c})
					if front > 0 || rear > 0 {
						continue
					}
					missed = true
					if front+rear <= -2*heaviest {
						t.Fatalf("semilla %d: rechazada, y con (%d, %d, %d) cumple con holgura", seed, a, b, c)
					}
				}
			}
		}
		if missed {
			tight++
		}
	}
	t.Logf("sin recorrer %d, con varios tramos recorridos %d, rechazadas %d, de esas con solución justa %d", still, several, rejected, tight)
	if min(still, several, rejected) < 100 || tight == 0 {
		t.Errorf("sin recorrer %d, con varios tramos %d, rechazadas %d, justas %d: son muy pocas", still, several, rejected, tight)
	}
}
