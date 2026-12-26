package engine

import (
	"slices"
	"testing"
)

// TestPrecheckItemReturnsFirstReason revisa la revisión previa (§5): cada
// pieza sale con el PRIMER motivo que se cumpla en el orden del contrato, o
// con sus orientaciones útiles (las que caben y pasan por la puerta).
func TestPrecheckItemReturnsFirstReason(t *testing.T) {
	// Un contenedor de 1 000 × 500 × 500 con una puerta más baja que el
	// interior (400 de alto): algo de 450 de alto cabe adentro pero no pasa.
	container := Container{
		ID:           "mini",
		Sections:     []Section{{ID: "main", LengthMM: 1000, WidthMM: 500, HeightMM: 500}},
		Door:         &Door{WidthMM: 500, HeightMM: 400},
		MaxPayloadKG: 1000,
	}
	upright := []Orientation{OrientationLWH, OrientationWLH}

	tests := []struct {
		name       string
		item       CargoItem
		wantReason UnplacedReason
		wantUseful []Orientation
	}{
		{
			name:       "cabe y pasa: sus orientaciones útiles, en el orden de la pieza",
			item:       CargoItem{ID: "x", LengthMM: 300, WidthMM: 200, HeightMM: 100, WeightKG: 10, Quantity: 1, AllowedOrientations: upright},
			wantUseful: upright,
		},
		{
			// WLH pone 600 sobre z, más que los 500 de ancho: solo queda LWH.
			name:       "una orientación no cabe: queda fuera de las útiles",
			item:       CargoItem{ID: "x", LengthMM: 600, WidthMM: 300, HeightMM: 100, WeightKG: 10, Quantity: 1, AllowedOrientations: upright},
			wantUseful: []Orientation{OrientationLWH},
		},
		{
			name:       "más alta que el interior: EXCEEDS_DIMENSIONS",
			item:       CargoItem{ID: "x", LengthMM: 300, WidthMM: 200, HeightMM: 600, WeightKG: 10, Quantity: 1, AllowedOrientations: upright},
			wantReason: ReasonExceedsDimensions,
		},
		{
			name:       "cabe adentro pero no pasa la puerta: EXCEEDS_DOOR",
			item:       CargoItem{ID: "x", LengthMM: 300, WidthMM: 200, HeightMM: 450, WeightKG: 10, Quantity: 1, AllowedOrientations: upright},
			wantReason: ReasonExceedsDoor,
		},
		{
			name:       "una unidad pesa más que la carga útil: EXCEEDS_MAX_WEIGHT",
			item:       CargoItem{ID: "x", LengthMM: 300, WidthMM: 200, HeightMM: 100, WeightKG: 1001, Quantity: 1},
			wantReason: ReasonExceedsMaxWeight,
		},
		{
			// No cabe Y pesa de más: gana el primero del contrato.
			name:       "no cabe y pesa de más: gana EXCEEDS_DIMENSIONS",
			item:       CargoItem{ID: "x", LengthMM: 2000, WidthMM: 2000, HeightMM: 2000, WeightKG: 5000, Quantity: 1},
			wantReason: ReasonExceedsDimensions,
		},
		{
			// Acostada (LHW) mide 450 sobre z y 300 sobre y: pasa la puerta.
			// Con las 6 orientaciones, la lista útil guarda las que pasan.
			name:       "sin lista de orientaciones: solo las que caben y pasan",
			item:       CargoItem{ID: "x", LengthMM: 300, WidthMM: 300, HeightMM: 450, WeightKG: 10, Quantity: 1},
			wantUseful: []Orientation{OrientationLHW, OrientationHLW, OrientationWHL, OrientationHWL},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := precheckItem(container, tt.item)
			if got.reason != tt.wantReason {
				t.Errorf("motivo = %q, quería %q", got.reason, tt.wantReason)
			}
			if !slices.Equal(got.useful, tt.wantUseful) {
				t.Errorf("útiles = %v, quería %v", got.useful, tt.wantUseful)
			}
		})
	}
}

// TestPrecheckItemGivesMarginOnlyToIndivisible revisa que en un tramo abierto una
// pieza más ancha que el tramo entre con el margen solo si es indivisible.
func TestPrecheckItemGivesMarginOnlyToIndivisible(t *testing.T) {
	side := int64(100)
	container := Container{
		ID:           "plataforma",
		Sections:     []Section{{ID: "main", LengthMM: 1000, WidthMM: 500, HeightMM: 500, Overhang: &Overhang{LeftMM: &side, RightMM: &side}}},
		MaxPayloadKG: 1000,
	}
	item := CargoItem{ID: "ancha", LengthMM: 400, WidthMM: 650, HeightMM: 300, WeightKG: 10, Quantity: 1, AllowedOrientations: []Orientation{OrientationLWH}}

	if got := precheckItem(container, item); got.reason != ReasonExceedsDimensions {
		t.Errorf("sin indivisible: precheckItem = %+v, quería %s", got, ReasonExceedsDimensions)
	}
	item.Indivisible = true
	if got := precheckItem(container, item); got.reason != "" || !slices.Equal(got.useful, []Orientation{OrientationLWH}) {
		t.Errorf("indivisible: precheckItem = %+v, quería LWH útil (650 ≤ 500 + 100 + 100)", got)
	}
}

// TestCandidatesInFollowsGivenOrder revisa que candidatesIn respete el orden
// de la lista que recibe: con dos orientaciones que dan la misma caja, se
// queda la primera DE ESA LISTA (en la variante invertida, la otra).
func TestCandidatesInFollowsGivenOrder(t *testing.T) {
	square := CargoItem{ID: "sq", LengthMM: 1000, WidthMM: 1000, HeightMM: 500, WeightKG: 10, Quantity: 1}
	section := Section{LengthMM: 5000, WidthMM: 2000, HeightMM: 2000}

	tests := []struct {
		name  string
		order []Orientation
		want  Orientation
	}{
		{name: "LWH primero", order: []Orientation{OrientationLWH, OrientationWLH}, want: OrientationLWH},
		{name: "WLH primero", order: []Orientation{OrientationWLH, OrientationLWH}, want: OrientationWLH},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := square.candidatesIn(Point{}, section, tt.order)
			if len(got) != 1 || got[0].Orientation != tt.want {
				t.Errorf("candidatas = %+v, quería una sola, %s", got, tt.want)
			}
		})
	}
}
