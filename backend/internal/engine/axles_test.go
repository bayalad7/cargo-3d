package engine

import (
	"math/rand/v2"
	"slices"
	"testing"
)

// axles regresa dos apoyos en esas posiciones, con límites que no estorban.
func axles(frontXMM, rearXMM int64) []AxleSupport {
	return []AxleSupport{{ID: "frente", XMM: frontXMM, MaxLoadKG: 200000}, {ID: "atras", XMM: rearXMM, MaxLoadKG: 200000}}
}

// oneEnd es dónde termina el único tramo de un equipo.
func oneEnd(xMM int64) [maxSections]int64 {
	return [maxSections]int64{xMM}
}

// weightAt regresa una pieza de ese peso que ocupa de x a x + length.
func weightAt(weightKG, x, length int64) placedPiece {
	return placedPiece{box: Box{XMM: x, DXMM: length, DYMM: 100, DZMM: 100}, weightKG: weightKG, maxOnTopKG: noTopLimit, stop: noStop}
}

// TestAxlesMatchCS023ByHand revisa la cuenta de CS-023 hecha a mano: tres rollos
// de 8 000 kg y 1 500 mm, con apoyos en 914 y 13 000 mm (separados 12 086).
//
//	pegados a la nariz, centros en 750, 2 250 y 3 750 (promedio 2 250):
//	  atrás  24 000 × (2 250 − 914) / 12 086 = 2 653,0 kg
//	  frente 24 000 − 2 653                  = 21 347 kg, y admite 15 979
//	hay que pasar 5 368,0 kg hacia atrás:
//	  5 368,0 × 12 086 / 24 000 = 2 703,2 → 2 704 mm
//	recorridos 2 704 mm:
//	  atrás  24 000 × (4 954 − 914) / 12 086 = 8 022,5 → 8 023 kg
//	  frente 24 000 − 8 023                  = 15 977 kg
func TestAxlesMatchCS023ByHand(t *testing.T) {
	in := fixtureInput(t, "cs-023/input.json")
	supports := in.Container.AxleSupports
	rule := axleLimits{front: supports[0], rear: supports[1], endsXMM: oneEnd(16003)}
	load := []placedPiece{weightAt(8000, 0, 1500), weightAt(8000, 1500, 1500), weightAt(8000, 3000, 1500)}

	if got := rule.Check(load[:2], load[2]); got != "" {
		t.Errorf("Check = %q, quería que cupiera", got)
	}
	if got := rule.Shift(load)[0]; got != 2704 {
		t.Errorf("Shift = %d mm, quería 2704", got)
	}

	plan, err := Optimize(t.Context(), in)
	if err != nil {
		t.Fatal(err)
	}
	want := []AxleLoad{{"perno-rey", 15977}, {"ejes-traseros", 8023}}
	if !slices.Equal(plan.Metrics.AxleLoads, want) {
		t.Errorf("axleLoads = %+v, quería %+v", plan.Metrics.AxleLoads, want)
	}

	for i := range plan.Placements {
		plan.Placements[i].XMM -= 2704
	}
	want = []AxleLoad{{"perno-rey", 21347}, {"ejes-traseros", 2653}}
	if got := axleLoads(supports, plan.Placements, map[string]int64{"rollo": 8000}); !slices.Equal(got, want) {
		t.Errorf("pegados a la nariz, axleLoads = %+v, quería %+v", got, want)
	}
}

// TestAxleLimitIsExact: con el límite justo se acepta; con un kilo menos de
// límite, o un milímetro menos de espacio para recorrerse, no.
func TestAxleLimitIsExact(t *testing.T) {
	tests := []struct {
		name              string
		frontMax, rearMax int64
		endXMM            int64
		x                 int64
		want              UnplacedReason
		wantShift         int64
	}{
		// 1 000 kg con el centro en 5 000, justo entre los apoyos: 500 y 500.
		{"los dos en su límite", 500, 500, 5500, 4500, "", 0},
		{"un kilo de más atrás", 500, 499, 9999, 4500, ReasonAxleLimitExceeded, 0},
		// Pasar un kilo hacia atrás pide 8 mm: 1 000 × 8 / 8 000.
		{"un kilo de más al frente, con espacio", 499, 501, 5508, 4500, "", 8},
		{"un kilo de más al frente, falta 1 mm", 499, 501, 5507, 4500, ReasonAxleLimitExceeded, 0},
		{"un kilo de más al frente, atrás ya no aguanta", 499, 500, 9999, 4500, ReasonAxleLimitExceeded, 0},
		// Delante del apoyo delantero, el trasero queda en −125 y el delantero en 1 125.
		{"delante del apoyo, sin exceso", 1125, 1, 9999, -500, "", 0},
		{"delante del apoyo, un kilo de más", 1124, 1, 9999, -500, "", 8},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			rule := axleLimits{front: AxleSupport{XMM: 1000, MaxLoadKG: tt.frontMax}, rear: AxleSupport{XMM: 9000, MaxLoadKG: tt.rearMax}, endsXMM: oneEnd(tt.endXMM)}
			piece := weightAt(1000, tt.x, 1000)
			got := rule.Check(nil, piece)
			if got != tt.want {
				t.Fatalf("Check = %q, quería %q", got, tt.want)
			}
			if shift := rule.Shift([]placedPiece{piece})[0]; got == "" && shift != tt.wantShift {
				t.Errorf("Shift = %d, quería %d", shift, tt.wantShift)
			}
		})
	}
}

// TestAnyExcessMovesTheLoad: una fracción de kilo de más ya obliga a recorrer. Tres
// kilos con el centro a medio milímetro del apoyo delantero le dejan 1,5 kg, y si
// admite 1 hay que recorrerlos; con el excedente más chico posible, también.
func TestAnyExcessMovesTheLoad(t *testing.T) {
	rule := axleLimits{front: AxleSupport{XMM: 0, MaxLoadKG: 1}, rear: AxleSupport{XMM: 1, MaxLoadKG: 5}, endsXMM: oneEnd(10)}
	if got := rule.Shift([]placedPiece{weightAt(3, 0, 1)})[0]; got != 1 {
		t.Errorf("Shift = %d, quería 1", got)
	}
}

// TestShiftMatchesTryingEveryMillimeter compara la cuenta directa con probar todos
// los corrimientos, uno por uno, en cargas al azar. La carga de cada apoyo se
// calcula de otra forma: con las palancas alrededor del apoyo contrario.
func TestShiftMatchesTryingEveryMillimeter(t *testing.T) {
	var still, shifted, rejected int
	for seed := range uint64(3000) {
		rng := rand.New(rand.NewPCG(3, seed))
		rule := axleLimits{
			front:   AxleSupport{XMM: rng.Int64N(400) - 200, MaxLoadKG: 1 + rng.Int64N(300)},
			rear:    AxleSupport{XMM: 500 + rng.Int64N(500), MaxLoadKG: 1 + rng.Int64N(300)},
			endsXMM: oneEnd(1000),
		}
		var load []placedPiece
		var end int64
		for range 1 + rng.IntN(5) {
			p := weightAt(1+rng.Int64N(100), rng.Int64N(400), 1+rng.Int64N(400))
			load = append(load, p)
			end = max(end, p.box.maxX())
		}

		want := int64(-1) // el primer corrimiento que cumple, o −1 si no hay
		for shift := int64(0); end+shift <= rule.endsXMM[0] && want < 0; shift++ {
			var front, rear int64 // al doble y por la distancia entre apoyos
			for _, p := range load {
				center := 2*(p.box.XMM+shift) + p.box.DXMM
				front += p.weightKG * (2*rule.rear.XMM - center)
				rear += p.weightKG * (center - 2*rule.front.XMM)
			}
			span := 2 * (rule.rear.XMM - rule.front.XMM)
			if front <= rule.front.MaxLoadKG*span && rear <= rule.rear.MaxLoadKG*span {
				want = shift
			}
		}

		last := len(load) - 1
		accepted := rule.Check(load[:last], load[last]) == ""
		if accepted != (want >= 0) {
			t.Fatalf("semilla %d: Check acepta = %v y el corrimiento es %d\n%+v\n%+v", seed, accepted, want, rule, load)
		}
		switch {
		case !accepted:
			rejected++
			continue
		case want == 0:
			still++
		default:
			shifted++
		}
		if got := rule.Shift(load)[0]; got != want {
			t.Fatalf("semilla %d: Shift = %d, probando todos es %d", seed, got, want)
		}
	}
	if min(still, shifted, rejected) < 200 {
		t.Errorf("sin recorrer %d, recorridas %d, rechazadas %d: son muy pocas", still, shifted, rejected)
	}
}

// TestAxlesOnlyMoveTheWholeLoad: mientras los ejes no rechacen nada, el plan es el
// mismo que sin apoyos, con todas las piezas recorridas lo mismo. Aquí hay además
// paradas y piezas frágiles, y checkPlanPhysics revisa que sigan cumpliendo.
func TestAxlesOnlyMoveTheWholeLoad(t *testing.T) {
	in := withStops(syntheticInput(30, 2), 3, true)
	free, err := Optimize(t.Context(), in)
	if err != nil {
		t.Fatal(err)
	}
	in.Container.AxleSupports = []AxleSupport{{ID: "frente", XMM: 900, MaxLoadKG: 35}, {ID: "atras", XMM: 13000, MaxLoadKG: 60}}
	plan, err := Optimize(t.Context(), in)
	if err != nil {
		t.Fatal(err)
	}
	checkPlanPhysics(t, in, plan)

	if len(free.Unplaced) > 0 || len(plan.Placements) != len(free.Placements) {
		t.Fatalf("colocadas: %d sin apoyos y %d con ellos; quería todas", len(free.Placements), len(plan.Placements))
	}
	shift := plan.Placements[0].XMM - free.Placements[0].XMM
	if shift <= 0 {
		t.Fatalf("la carga se recorrió %d mm: la prueba no sirve si no se mueve", shift)
	}
	for i, want := range free.Placements {
		want.XMM += shift
		if plan.Placements[i] != want {
			t.Errorf("colocación %d = %+v, quería %+v", i, plan.Placements[i], want)
		}
	}
	if free.Metrics.AxleLoads != nil {
		t.Errorf("sin apoyos, axleLoads = %+v, quería nil", free.Metrics.AxleLoads)
	}
}

// TestAxleReasonOnlyWhenThereIsRoom: el motivo de los ejes solo sale si había un
// hueco. Si no lo había, es NO_SPACE_AVAILABLE, aunque el equipo traiga apoyos.
func TestAxleReasonOnlyWhenThereIsRoom(t *testing.T) {
	in := validInput() // interior de 5 898 mm; las piezas pesan 500 kg
	in.Items[0].LengthMM, in.Items[0].WidthMM, in.Items[0].HeightMM = 2500, 2300, 2200
	in.Items[0].Quantity = 3 // caben dos
	in.Container.AxleSupports = axles(500, 5000)

	for _, tt := range []struct {
		name       string
		rearMaxKG  int64
		wantPlaced int
		want       UnplacedReason
	}{{"los ejes aguantan", 200000, 2, ReasonNoSpaceAvailable}, {"atrás no aguanta la segunda", 200, 1, ReasonAxleLimitExceeded}} {
		in.Container.AxleSupports[1].MaxLoadKG = tt.rearMaxKG
		plan, err := Optimize(t.Context(), in)
		if err != nil {
			t.Fatal(err)
		}
		if len(plan.Placements) != tt.wantPlaced || len(plan.Unplaced) != 1 || plan.Unplaced[0].Reason != tt.want {
			t.Errorf("%s: colocadas %d y sin colocar %+v; quería %d y %s", tt.name, len(plan.Placements), plan.Unplaced, tt.wantPlaced, tt.want)
		}
	}
}

// TestAxlesUseTheEndOfTheSection: con un tramo que no empieza en x = 0, como la
// abertura del techo de un open top, la carga se recorre hasta donde termina el
// tramo, no hasta su largo. Los rollos de CS-023 empiezan 300 mm más adelante, así
// que solo se recorren 2 404 mm en lugar de 2 704.
func TestAxlesUseTheEndOfTheSection(t *testing.T) {
	in := fixtureInput(t, "cs-023/input.json")
	in.Container.Sections[0].XMM = 300

	for _, tt := range []struct {
		name       string
		lengthMM   int64
		wantPlaced int
	}{{"espacio justo", 3*1500 + 2404, 3}, {"falta 1 mm", 3*1500 + 2403, 2}} {
		in.Container.Sections[0].LengthMM = tt.lengthMM
		plan, err := Optimize(t.Context(), in)
		if err != nil {
			t.Fatal(err)
		}
		checkPlanPhysics(t, in, plan)
		if len(plan.Placements) != tt.wantPlaced {
			t.Errorf("%s: colocadas %d, quería %d", tt.name, len(plan.Placements), tt.wantPlaced)
		}
	}
}

// TestDeliveryReasonComesBeforeAxles: una pieza que en todos los huecos estorba a
// otra entrega y además pasaría a los ejes lleva el motivo de la entrega, el primero
// en el orden del contrato.
func TestDeliveryReasonComesBeforeAxles(t *testing.T) {
	in := fixtureInput(t, "cs-032/input.json") // el segundo mueble tapa la salida
	in.Container.AxleSupports = axles(0, 7300)
	free, err := Optimize(t.Context(), in)
	if err != nil {
		t.Fatal(err)
	}
	// Los apoyos admiten lo que ya cargan y 50 kg más; el mueble pesa 300.
	for i, load := range free.Metrics.AxleLoads {
		in.Container.AxleSupports[i].MaxLoadKG = load.LoadKG + 50
	}
	plan, err := Optimize(t.Context(), in)
	if err != nil {
		t.Fatal(err)
	}
	want := []UnplacedItem{{ItemID: "muebles", Quantity: 1, Reason: ReasonDeliveryOrderBlocked}}
	if len(plan.Placements) != 3 || !slices.Equal(plan.Unplaced, want) {
		t.Errorf("colocadas %d y sin colocar %+v; quería 3 y %+v", len(plan.Placements), plan.Unplaced, want)
	}
}

// TestAxleLoadsAddUpToTheLoad: las dos cargas siempre suman el peso, también si una
// es negativa, y sin piezas son cero.
func TestAxleLoadsAddUpToTheLoad(t *testing.T) {
	supports := axles(914, 13000)
	weights := map[string]int64{"rollo": 8000}

	// Un rollo pegado a la nariz: 8 000 × (750 − 914) / 12 086 = −108,6 kg atrás.
	one := []Placement{{ItemID: "rollo", DXMM: 1500, DYMM: 1500, DZMM: 1500}}
	if got, want := axleLoads(supports, one, weights), []AxleLoad{{"frente", 8109}, {"atras", -109}}; !slices.Equal(got, want) {
		t.Errorf("un rollo en la nariz: %+v, quería %+v", got, want)
	}
	if got, want := axleLoads(supports, nil, weights), []AxleLoad{{"frente", 0}, {"atras", 0}}; !slices.Equal(got, want) {
		t.Errorf("sin piezas: %+v, quería %+v", got, want)
	}
}

// TestRoundDivGoesToTheNearest: con negativos la división de Go corta hacia cero, y
// roundDiv lo corrige. Una mitad exacta siempre sube.
func TestRoundDivGoesToTheNearest(t *testing.T) {
	tests := []struct{ a, b, want int64 }{
		{0, 5, 0}, {7, 5, 1}, {8, 5, 2}, {10, 5, 2},
		{-7, 5, -1}, {-8, 5, -2}, {-10, 5, -2},
		{5, 2, 3}, {-5, 2, -2}, // 2,5 sube a 3 y −2,5 sube a −2
	}
	for _, tt := range tests {
		if got := roundDiv(tt.a, tt.b); got != tt.want {
			t.Errorf("roundDiv(%d, %d) = %d, quería %d", tt.a, tt.b, got, tt.want)
		}
	}
}
