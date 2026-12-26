package engine

import (
	"encoding/json"
	"testing"
)

// TestMinSupportAcceptsOnlyEnoughBase revisa el límite exacto del apoyo mínimo:
// con el porcentaje justo pasa y con 1 mm² menos no.
//
// La pieza nueva mide 1 000 × 1 000 de base, así que cada 10 mm de apoyo a todo
// lo ancho son 1 %.
func TestMinSupportAcceptsOnlyEnoughBase(t *testing.T) {
	// base arma una pieza de abajo que empieza en x, con su cara de arriba a la
	// altura top.
	base := func(x, dx, dz, top int64) placedPiece {
		return placedPiece{box: Box{XMM: x, DXMM: dx, DYMM: top, DZMM: dz}, maxOnTopKG: noTopLimit}
	}
	// at es la pieza nueva a la altura y.
	at := func(y int64) placedPiece {
		return placedPiece{box: Box{YMM: y, DXMM: 1000, DYMM: 300, DZMM: 1000}, maxOnTopKG: noTopLimit}
	}

	tests := []struct {
		name    string
		percent int64
		floor   int64
		load    []placedPiece
		next    placedPiece
		want    UnplacedReason
	}{
		{name: "en el piso: siempre", percent: 100, next: at(0)},
		{name: "justo 70 %: pasa", percent: 70, load: []placedPiece{base(0, 700, 1000, 200)}, next: at(200)},
		{name: "un milímetro menos de largo: no", percent: 70, load: []placedPiece{base(0, 699, 1000, 200)}, next: at(200), want: ReasonNoSpaceAvailable},
		{
			// 700 × 999 + 1 × 699 = 699 999 mm², uno menos que el 70 %.
			name:    "1 mm² menos: no",
			percent: 70,
			load: []placedPiece{
				base(0, 700, 999, 200),
				{box: Box{ZMM: 999, DXMM: 699, DYMM: 200, DZMM: 1}, maxOnTopKG: noTopLimit},
			},
			next: at(200),
			want: ReasonNoSpaceAvailable,
		},
		{name: "dos apoyos en las orillas se suman", percent: 70, load: []placedPiece{base(0, 350, 1000, 200), base(650, 350, 1000, 200)}, next: at(200)},
		{name: "el mismo apoyo con un mínimo mayor: no", percent: 71, load: []placedPiece{base(0, 700, 1000, 200)}, next: at(200), want: ReasonNoSpaceAvailable},
		{name: "una pieza más baja no cuenta", percent: 70, load: []placedPiece{base(0, 600, 1000, 200), base(600, 400, 1000, 199)}, next: at(200), want: ReasonNoSpaceAvailable},
		{name: "100 %: la base completa", percent: 100, load: []placedPiece{base(0, 1200, 1200, 200)}, next: at(200)},
		{name: "1 %, sin nada debajo: flota", percent: 1, load: []placedPiece{base(0, 1000, 1000, 199)}, next: at(200), want: ReasonNoSpaceAvailable},
		{name: "solo se toca por una arista: flota", percent: 1, load: []placedPiece{base(1000, 500, 1000, 200)}, next: at(200), want: ReasonNoSpaceAvailable},
		{name: "el piso del tramo no está en y = 0", percent: 100, floor: 500, next: at(500)},
		{name: "y = 0 no es el piso de ese tramo", percent: 100, floor: 500, next: at(0), want: ReasonNoSpaceAvailable},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			rule := minSupport{percent: tt.percent, floorsYMM: [maxSections]int64{tt.floor}}
			if got := rule.Check(tt.load, tt.next); got != tt.want {
				t.Errorf("Check = %q, quería %q", got, tt.want)
			}
		})
	}
}

// overhangingInput es una tarima de 1 000 de largo sobre una base de baseLength,
// en un tramo donde ya no queda piso: va encima de la base o no se coloca. La
// tarima no acepta nada encima, para que no se resuelva poniéndola abajo.
func overhangingInput(baseLength int64, percent *int64) EngineInput {
	lying := []Orientation{OrientationLWH}
	return EngineInput{
		SchemaVersion: Version,
		Container: Container{
			ID:           "mini",
			Sections:     []Section{{ID: "main", LengthMM: 1000, WidthMM: 500, HeightMM: 1000}},
			MaxPayloadKG: 1000,
		},
		Items: []CargoItem{
			{ID: "base", LengthMM: baseLength, WidthMM: 500, HeightMM: 600, WeightKG: 50, Quantity: 1, AllowedOrientations: lying},
			{ID: "tarima", LengthMM: 1000, WidthMM: 500, HeightMM: 200, WeightKG: 20, Quantity: 1, AllowedOrientations: lying, Stackable: new(false)},
		},
		MinSupportPercent: percent,
	}
}

// TestOptimizeAppliesMinSupport revisa que el porcentaje de la entrada llegue al
// algoritmo y que, sin él, se use 70.
func TestOptimizeAppliesMinSupport(t *testing.T) {
	tests := []struct {
		name       string
		baseLength int64
		percent    *int64
		placed     int64
	}{
		{"sin indicarlo, 70 % de apoyo pasa", 700, nil, 2},
		{"sin indicarlo, 69 % no pasa", 690, nil, 1},
		{"con un mínimo de 60, 69 % pasa", 690, new(int64(60)), 2},
		{"con un mínimo de 100, 70 % no pasa", 700, new(int64(100)), 1},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			plan, err := Optimize(t.Context(), overhangingInput(tt.baseLength, tt.percent))
			if err != nil {
				t.Fatal(err)
			}
			if plan.Metrics.PlacedCount != tt.placed {
				t.Errorf("colocadas = %d, quería %d: %+v", plan.Metrics.PlacedCount, tt.placed, plan)
			}
			for _, u := range plan.Unplaced {
				if u.Reason != ReasonNoSpaceAvailable {
					t.Errorf("motivo de %s = %s, quería %s", u.ItemID, u.Reason, ReasonNoSpaceAvailable)
				}
			}
		})
	}
}

// TestOptimizeUsesTheSectionFloor revisa que el piso sea el del tramo y no y = 0.
//
// El tramo empieza en y = 500. Si el algoritmo tomara otro piso, a la base le
// faltaría apoyo y saldría sin colocar con NO_SPACE_AVAILABLE, un motivo que el
// validador no puede desmentir: el banco de pruebas no lo notaría.
func TestOptimizeUsesTheSectionFloor(t *testing.T) {
	in := overhangingInput(700, nil)
	in.Container.Sections[0].YMM = 500

	plan, err := Optimize(t.Context(), in)
	if err != nil {
		t.Fatal(err)
	}
	if len(plan.Placements) != 2 {
		t.Fatalf("colocadas = %d, quería 2: %+v", len(plan.Placements), plan)
	}
	// La base va en el piso del tramo y la tarima, encima de ella (500 + 600).
	want := map[string]int64{"base": 500, "tarima": 1100}
	for _, p := range plan.Placements {
		if p.YMM != want[p.ItemID] {
			t.Errorf("%s quedó en y = %d, quería %d", p.ItemID, p.YMM, want[p.ItemID])
		}
	}
}

// TestDefaultMinSupportMatchesSchema revisa que el apoyo por omisión del motor
// sea el que anuncia el contrato.
func TestDefaultMinSupportMatchesSchema(t *testing.T) {
	var schema struct {
		Defs struct {
			EngineInput struct {
				Properties struct {
					MinSupportPercent struct {
						Default int64 `json:"default"`
					} `json:"minSupportPercent"`
				} `json:"properties"`
			} `json:"EngineInput"`
		} `json:"$defs"`
	}
	if err := json.Unmarshal(readFile(t, schemaPath), &schema); err != nil {
		t.Fatal(err)
	}
	if got := schema.Defs.EngineInput.Properties.MinSupportPercent.Default; got != defaultMinSupportPercent {
		t.Errorf("el esquema dice %d y el motor usa %d", got, defaultMinSupportPercent)
	}
}
