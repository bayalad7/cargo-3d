package engine

import (
	"math/rand/v2"
	"slices"
	"testing"
)

// block es una pieza de 1 000 mm de ancho para las pruebas de apilado: de x a
// x + dx y de y a y + dy, con su peso y lo que aguanta encima.
func block(x, y, dx, dy, weight, limit int64) placedPiece {
	return placedPiece{box: Box{XMM: x, YMM: y, DXMM: dx, DYMM: dy, DZMM: 1000}, weightKG: weight, maxOnTopKG: limit}
}

// topLoads calcula cuántos gramos tiene encima cada pieza, por un camino distinto
// al de stacking: de arriba hacia abajo, cada pieza empuja su parte a las que la
// sostienen. Solo con pilas chicas: compara todas contra todas.
func topLoads(pieces []placedPiece) []int64 {
	order := make([]int, len(pieces))
	for i := range order {
		order[i] = i
	}
	slices.SortFunc(order, func(a, b int) int { return int(pieces[b].box.YMM - pieces[a].box.YMM) })

	loads := make([]int64, len(pieces))
	for _, i := range order {
		var area int64
		for _, below := range pieces {
			area += pieces[i].box.Contact(below.box)
		}
		for j, below := range pieces {
			if part := (1000*pieces[i].weightKG + loads[i]) * pieces[i].box.Contact(below.box); part > 0 {
				loads[j] += part / area
				if part%area > 0 {
					loads[j]++
				}
			}
		}
	}
	return loads
}

// TestTopLoadIsSharedByContactArea revisa cuánto carga cada pieza con el ejemplo
// de docs/src/conceptos/restricciones.md: C, de 100 kg, descansa 60 % en A y
// 40 % en B.
func TestTopLoadIsSharedByContactArea(t *testing.T) {
	a := block(0, 0, 600, 500, 10, noTopLimit)
	b := block(600, 0, 400, 500, 10, noTopLimit)
	c := block(0, 500, 1000, 200, 100, noTopLimit)
	d := block(0, 700, 1000, 200, 50, noTopLimit) // encima de C

	tests := []struct {
		name string
		load []placedPiece
		next placedPiece
		want []int64 // los gramos que carga cada una de load y, al final, next
	}{
		{"C reparte 60 y 40", []placedPiece{a, b}, c, []int64{60_000, 40_000, 0}},
		{"con D encima, C reparte 150", []placedPiece{a, b, c}, d, []int64{90_000, 60_000, 50_000, 0}},
		{"la parte que vuela no reparte: lo carga todo A", []placedPiece{a}, c, []int64{100_000, 0}},
		{"medio kilo no se redondea a uno",
			[]placedPiece{block(0, 0, 500, 500, 1, noTopLimit), block(500, 0, 500, 500, 1, noTopLimit)},
			block(0, 500, 1000, 200, 101, noTopLimit), []int64{50_500, 50_500, 0}},
		{"cada parte se redondea hacia arriba al gramo", // un tercio y dos tercios de 100 kg
			[]placedPiece{block(0, 0, 300, 500, 1, noTopLimit), block(300, 0, 600, 500, 1, noTopLimit)},
			block(0, 500, 900, 200, 100, noTopLimit), []int64{33_334, 66_667, 0}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			p := pile{load: tt.load, next: tt.next}
			got := make([]int64, p.len())
			for i := range got {
				got[i] = p.onTopGrams(i)
			}
			if !slices.Equal(got, tt.want) {
				t.Errorf("gramos encima = %v, quería %v", got, tt.want)
			}
			if check := topLoads(append(slices.Clone(tt.load), tt.next)); !slices.Equal(check, tt.want) {
				t.Errorf("topLoads (la cuenta de las pruebas) = %v, quería %v", check, tt.want)
			}
		})
	}
}

// TestStackingRespectsWhatEachPieceHolds revisa el límite exacto: justo lo que
// aguanta pasa y 1 kg más no.
func TestStackingRespectsWhatEachPieceHolds(t *testing.T) {
	// plank vuela 400 mm sobre una base; abajo queda un hueco de x = 500 a 900.
	base := block(0, 0, 500, 500, 10, noTopLimit)
	plank := block(0, 500, 900, 200, 100, noTopLimit)
	// Otro hueco, a media altura y sobre una pieza baja, para next de 30 kg.
	tower := block(500, 0, 500, 500, 10, noTopLimit)
	beam := block(0, 500, 1000, 200, 100, noTopLimit)
	low := func(limit int64) placedPiece { return block(0, 0, 500, 200, 10, limit) }
	// Una base con dos piezas de 10 kg encima, una del doble de largo que la otra.
	thirds := func(limit int64) []placedPiece {
		return []placedPiece{block(0, 0, 900, 500, 10, limit), block(0, 500, 300, 200, 10, noTopLimit), block(300, 500, 600, 200, 10, noTopLimit)}
	}

	tests := []struct {
		name string
		load []placedPiece
		next placedPiece
		fits bool
	}{
		{"en el piso, junto a una frágil", []placedPiece{block(0, 0, 500, 500, 10, 0)}, block(500, 0, 500, 500, 10, 0), true},
		{"justo lo que aguanta", []placedPiece{block(0, 0, 1000, 500, 10, 100)}, block(0, 500, 1000, 200, 100, 0), true},
		{"1 kg más", []placedPiece{block(0, 0, 1000, 500, 10, 99)}, block(0, 500, 1000, 200, 100, 0), false},
		{"sobre una frágil, ni 1 kg", []placedPiece{block(0, 0, 1000, 500, 10, 0)}, block(0, 500, 1000, 200, 1, 0), false},
		{"a la altura de una frágil, pero al lado", []placedPiece{block(0, 0, 500, 500, 10, 0)}, block(500, 500, 500, 200, 10, 0), true},

		// Solo toca 500 kg, pero la de abajo carga 1 000.
		{"tercer nivel: la de abajo aguanta los dos", []placedPiece{block(0, 0, 1000, 700, 500, 1000), block(0, 700, 1000, 700, 500, 1000)}, block(0, 1400, 1000, 700, 500, 1000), true},
		{"tercer nivel: la de abajo no aguanta los dos", []placedPiece{block(0, 0, 1000, 700, 500, 999), block(0, 700, 1000, 700, 500, 999)}, block(0, 1400, 1000, 700, 500, 999), false},

		// Encima hay 120 kg justos, repartidos en tercios: el redondeo suma 1 g.
		{"el gramo del redondeo también cuenta", thirds(120), block(0, 700, 900, 200, 100, 0), false},
		{"1 kg de sobra absorbe el redondeo", thirds(121), block(0, 700, 900, 200, 100, 0), true},

		// next entra debajo del tablón y le toca 100 × 400 / 900 = 44,4 kg.
		{"debajo de otra: aguanta su parte", []placedPiece{base, plank}, block(500, 0, 400, 500, 10, 45), true},
		{"debajo de otra: no aguanta su parte", []placedPiece{base, plank}, block(500, 0, 400, 500, 10, 44), false},
		{"frágil debajo de otra", []placedPiece{base, plank}, block(500, 0, 400, 500, 10, 0), false},
		{"frágil debajo, sin tocarla", []placedPiece{base, plank}, block(500, 0, 400, 499, 10, 0), true},
		// next recibe 50 de la viga y le pasa 80 (50 + 30) a la de abajo.
		{"en medio: la de abajo aguanta lo que next le pasa", []placedPiece{low(80), tower, beam}, block(0, 200, 500, 300, 30, 50), true},
		{"en medio: la de abajo no lo aguanta", []placedPiece{low(79), tower, beam}, block(0, 200, 500, 300, 30, 50), false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			want := UnplacedReason("")
			if !tt.fits {
				want = ReasonNoSpaceAvailable
			}
			if got := (stacking{}).Check(tt.load, tt.next); got != want {
				t.Errorf("Check = %q, quería %q", got, want)
			}
		})
	}
}

// TestStackingMatchesCheckingEveryPiece compara Check, que solo revisa a next y
// lo que tiene debajo, con revisar todas las piezas, en pilas al azar. Atrapa
// los dos errores: dejar pasar algo y rechazar de más.
func TestStackingMatchesCheckingEveryPiece(t *testing.T) {
	accepted, rejected, under := 0, 0, 0
	for seed := range uint64(300) {
		rng := rand.New(rand.NewPCG(1, seed))
		limits := []int64{0, 40, 100, 250, noTopLimit}
		var load []placedPiece
		for range 60 {
			next := placedPiece{
				box: Box{
					XMM: 100 * rng.Int64N(8), YMM: 100 * rng.Int64N(5), ZMM: 100 * rng.Int64N(4),
					DXMM: 100 * (1 + rng.Int64N(5)), DYMM: 100 * (1 + rng.Int64N(2)), DZMM: 100 * (1 + rng.Int64N(4)),
				},
				weightKG:   1 + rng.Int64N(60),
				maxOnTopKG: limits[rng.IntN(len(limits))],
			}
			if slices.ContainsFunc(load, func(q placedPiece) bool { return next.box.Intersects(q.box) }) {
				continue
			}

			all := append(slices.Clone(load), next)
			holds := true
			for i, grams := range topLoads(all) {
				limit := all[i].maxOnTopKG
				holds = holds && (limit == noTopLimit || grams <= 1000*limit)
			}
			if got := (stacking{}).Check(load, next) == ""; got != holds {
				t.Fatalf("semilla %d: Check acepta = %v y la cuenta completa dice %v\ncarga: %+v\nnueva: %+v", seed, got, holds, load, next)
			}
			if !holds {
				rejected++
				continue
			}
			accepted++
			if topLoads(all)[len(load)] > 0 {
				under++
			}
			load = all
		}
	}
	// Sin suficientes de cada una, la comparación no probaría nada.
	if accepted < 1000 || rejected < 1000 || under < 100 {
		t.Errorf("aceptadas %d, rechazadas %d, debajo de otra %d: son muy pocas", accepted, rejected, under)
	}
}

// TestStackingDoesNotRepeatWorkInTallPiles: cada pieza descansa en dos, así que
// hay 2⁵⁹ caminos de la cima al piso. Sin recordar lo ya calculado, esta prueba
// no terminaría.
func TestStackingDoesNotRepeatWorkInTallPiles(t *testing.T) {
	var load []placedPiece
	for level := range int64(60) {
		one := Box{YMM: 100 * level, DXMM: 1000, DYMM: 100, DZMM: 1000}
		two := one
		if level%2 == 0 { // partidas a lo largo; en los niveles impares, a lo ancho
			one.DXMM, two.DXMM, two.XMM = 500, 500, 500
		} else {
			one.DZMM, two.DZMM, two.ZMM = 500, 500, 500
		}
		load = append(load, placedPiece{box: one, weightKG: 1, maxOnTopKG: 1000}, placedPiece{box: two, weightKG: 1, maxOnTopKG: 1000})
	}
	next := block(0, 6000, 1000, 100, 1, 0)
	if got := (stacking{}).Check(load, next); got != "" {
		t.Errorf("Check = %q, quería que cupiera", got)
	}
}

// TestStackingDoesNotChangeTheLoad revisa que Check no escriba en el arreglo de
// quien llama, aunque a su slice le sobre capacidad.
func TestStackingDoesNotChangeTheLoad(t *testing.T) {
	load := make([]placedPiece, 1, 2)
	load[0] = block(0, 0, 1000, 500, 10, 100)
	stacking{}.Check(load, block(0, 500, 1000, 200, 50, 0))
	if spare := load[:2][1]; spare != (placedPiece{}) {
		t.Errorf("Check escribió %+v en el espacio que le sobra a la carga", spare)
	}
}

// TestMaxOnTopResolvesStackableAndLimit revisa cuánto aguanta una pieza según lo
// que dice la entrada.
func TestMaxOnTopResolvesStackableAndLimit(t *testing.T) {
	tests := []struct {
		name string
		item CargoItem
		want int64
	}{
		{"nada: sin límite", CargoItem{}, noTopLimit},
		{"solo el límite", CargoItem{MaxLoadOnTopKG: new(int64(300))}, 300},
		{"límite 0", CargoItem{MaxLoadOnTopKG: new(int64(0))}, 0},
		{"no apilable", CargoItem{Stackable: new(false)}, 0},
		{"no apilable gana al límite", CargoItem{Stackable: new(false), MaxLoadOnTopKG: new(int64(300))}, 0},
		{"apilable con límite", CargoItem{Stackable: new(true), MaxLoadOnTopKG: new(int64(300))}, 300},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := tt.item.maxOnTopKG(); got != tt.want {
				t.Errorf("maxOnTopKG = %d, quería %d", got, tt.want)
			}
		})
	}
}

// TestStackingIsOnlyActiveWithLimits: una carga sin límites no paga por la
// restricción de apilado.
func TestStackingIsOnlyActiveWithLimits(t *testing.T) {
	in := syntheticInput(3, 1)
	section := in.Container.Sections[0]
	if got := activeConstraints(in, section); len(got) != 1 {
		t.Errorf("sin límites hay %d restricciones, quería solo el apoyo", len(got))
	}
	in.Items[2].MaxLoadOnTopKG = new(int64(100))
	got := activeConstraints(in, section)
	if len(got) != 2 {
		t.Fatalf("con un límite hay %d restricciones, quería 2", len(got))
	}
	if _, ok := got[1].(stacking); !ok {
		t.Errorf("la segunda restricción es %T, quería stacking", got[1])
	}
}

// TestOptimizePutsFragileOnTop: la caja frágil es la más grande y, si fuera
// primero, ocuparía el piso y nada cabría encima. Va al final y caben las dos.
func TestOptimizePutsFragileOnTop(t *testing.T) {
	plan, err := Optimize(t.Context(), EngineInput{
		SchemaVersion: Version,
		Container: Container{
			ID:           "mini",
			Sections:     []Section{{ID: "main", LengthMM: 1000, WidthMM: 1000, HeightMM: 1000}},
			MaxPayloadKG: 1000,
		},
		Items: []CargoItem{
			{ID: "fragil", LengthMM: 1000, WidthMM: 1000, HeightMM: 600, WeightKG: 20, Quantity: 1, MaxLoadOnTopKG: new(int64(0))},
			{ID: "firme", LengthMM: 1000, WidthMM: 1000, HeightMM: 400, WeightKG: 90, Quantity: 1},
		},
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(plan.Placements) != 2 || plan.Placements[1].ItemID != "fragil" || plan.Placements[1].YMM != 400 {
		t.Errorf("colocaciones = %+v, quería la frágil encima de la firme", plan.Placements)
	}
}
