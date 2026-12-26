package engine

import (
	"path/filepath"
	"testing"
)

// flatbed es una plataforma de 1 200 × 2 590 × 1 000 (largo, ancho y alto), sin
// puerta y con ese margen: una sola fila de carga, para llenarla con pocas piezas.
func flatbed(top, left, right int64) Container {
	return Container{
		ID:           "plataforma",
		MaxPayloadKG: 30000,
		Sections: []Section{{
			ID: "main", LengthMM: 1200, WidthMM: 2590, HeightMM: 1000,
			Overhang: &Overhang{TopMM: &top, LeftMM: &left, RightMM: &right},
		}},
	}
}

// upright es una pieza de 1 200 de largo que solo viaja como viene, para que el
// motor no evite el margen girándola.
func upright(id string, width, height, quantity int64, indivisible bool) CargoItem {
	return CargoItem{
		ID: id, LengthMM: 1200, WidthMM: width, HeightMM: height, WeightKG: 100, Quantity: quantity,
		AllowedOrientations: []Orientation{OrientationLWH}, Indivisible: indivisible,
	}
}

// TestOverhangIsOnlyForPiecesThatNeedIt revisa quién puede usar el margen: solo la
// pieza indivisible que no cabe sin él, y solo en el sentido en que no cabe.
func TestOverhangIsOnlyForPiecesThatNeedIt(t *testing.T) {
	tests := []struct {
		name       string
		container  Container
		item       CargoItem
		placed     int64
		outOfGauge int64
		unplaced   UnplacedReason
	}{
		{"más ancha e indivisible: usa los lados", flatbed(0, 355, 355), upright("a", 3200, 900, 1, true), 1, 1, ""},
		{"más ancha sin decir que es indivisible: no cabe", flatbed(0, 355, 355), upright("a", 3200, 900, 1, false), 0, 0, ReasonExceedsDimensions},
		{"más alta e indivisible: usa el de arriba", flatbed(400, 0, 0), upright("a", 2000, 1400, 1, true), 1, 1, ""},
		{"más alta sin decir que es indivisible: no cabe", flatbed(400, 0, 0), upright("a", 2000, 1400, 1, false), 0, 0, ReasonExceedsDimensions},
		{"más ancha y más alta: usa los dos", flatbed(400, 355, 355), upright("a", 3200, 1400, 1, true), 1, 1, ""},
		{"más ancha, pero el margen es de arriba", flatbed(400, 0, 0), upright("a", 2591, 900, 1, true), 0, 0, ReasonExceedsDimensions},
		{"más alta, pero el margen es de los lados", flatbed(0, 355, 355), upright("a", 2000, 1001, 1, true), 0, 0, ReasonExceedsDimensions},
		{"justo hasta los dos márgenes", flatbed(0, 355, 355), upright("a", 3300, 900, 1, true), 1, 1, ""},
		{"un milímetro más que los dos márgenes", flatbed(0, 355, 355), upright("a", 3301, 900, 1, true), 0, 0, ReasonExceedsDimensions},
		// Antes de la regla, la segunda se asomaba 410 mm y la novena de las angostas
		// quedaba completa en el aire, a un lado de la plataforma.
		{"dos indivisibles que juntas no caben: la segunda no se asoma", flatbed(0, 1000, 1000), upright("a", 1500, 900, 2, true), 1, 0, ReasonNoSpaceAvailable},
		{"ocho angostas llenan el piso: la novena no va en el margen", flatbed(0, 355, 355), upright("a", 320, 900, 9, true), 8, 0, ReasonNoSpaceAvailable},
		{"dos indivisibles una sobre otra: la segunda no pasa del alto", flatbed(1000, 0, 0), upright("a", 2000, 600, 2, true), 1, 0, ReasonNoSpaceAvailable},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			in := EngineInput{SchemaVersion: Version, Container: tt.container, Items: []CargoItem{tt.item}}
			plan, err := Optimize(t.Context(), in)
			if err != nil {
				t.Fatal(err)
			}
			checkPlanPhysics(t, in, plan)
			if plan.Metrics.PlacedCount != tt.placed || plan.Metrics.OutOfGaugeCount != tt.outOfGauge {
				t.Errorf("colocadas = %d y sobredimensionadas = %d, quería %d y %d",
					plan.Metrics.PlacedCount, plan.Metrics.OutOfGaugeCount, tt.placed, tt.outOfGauge)
			}
			var reason UnplacedReason
			if len(plan.Unplaced) > 0 {
				reason = plan.Unplaced[0].Reason
			}
			if reason != tt.unplaced {
				t.Errorf("motivo = %q, quería %q", reason, tt.unplaced)
			}
		})
	}
}

// TestPieceOfTheExactSizeCannotSlideIntoTheMargin revisa el límite: la pieza que
// mide justo lo que el tramo cabe sin margen, así que no se puede asomar ni 1 mm. La
// que mide 1 mm más ya lo usa, pero solo si es indivisible.
func TestPieceOfTheExactSizeCannotSlideIntoTheMargin(t *testing.T) {
	section := flatbed(100, 100, 100).Sections[0]
	tests := []struct {
		name string
		item CargoItem
		at   Point
		want int
	}{
		{"justo a lo ancho, en su lugar", upright("a", 2590, 500, 1, true), Point{}, 1},
		{"justo a lo ancho, corrida 1 mm", upright("a", 2590, 500, 1, true), Point{ZMM: 1}, 0},
		{"1 mm más ancha", upright("a", 2591, 500, 1, true), Point{ZMM: 1}, 1},
		{"1 mm más ancha, sin ser indivisible", upright("a", 2591, 500, 1, false), Point{}, 0},
		{"justo a lo alto, en el piso", upright("a", 500, 1000, 1, true), Point{}, 1},
		{"justo a lo alto, a 1 mm del piso", upright("a", 500, 1000, 1, true), Point{YMM: 1}, 0},
		{"1 mm más alta", upright("a", 500, 1001, 1, true), Point{YMM: 1}, 1},
		{"1 mm más alta, sin ser indivisible", upright("a", 500, 1001, 1, false), Point{}, 0},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := tt.item.Candidates(tt.at, section); len(got) != tt.want {
				t.Errorf("candidatas = %+v, quería %d", got, tt.want)
			}
		})
	}
}

// TestWidePieceIsCentered revisa la z de una pieza más ancha que el tramo, que
// mide 2 000 de ancho y empieza en z = 100.
func TestWidePieceIsCentered(t *testing.T) {
	tests := []struct {
		name        string
		left, right int64
		width       int64
		want        int64
	}{
		{"rebasa lo mismo de cada lado", 300, 300, 2400, 100 - 200},
		{"el milímetro impar va a la derecha", 300, 300, 2401, 100 - 200},
		{"un solo milímetro de más", 300, 300, 2001, 100},
		{"el margen izquierdo no alcanza: se recorre a la derecha", 50, 400, 2400, 100 - 50},
		{"el margen derecho no alcanza: se recorre a la izquierda", 400, 50, 2400, 100 - 350},
		{"solo hay margen a la derecha", 0, 400, 2400, 100},
		{"solo hay margen a la izquierda", 400, 0, 2400, 100 - 400},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			section := Section{
				ID: "main", ZMM: 100, LengthMM: 1200, WidthMM: 2000, HeightMM: 1000,
				Overhang: &Overhang{LeftMM: &tt.left, RightMM: &tt.right},
			}
			// La z del punto no cuenta: la pieza se centra igual desde donde sea.
			for _, z := range []int64{100, 900} {
				got := upright("ancha", tt.width, 500, 1, true).Candidates(Point{ZMM: z}, section)
				if len(got) != 1 || got[0].Box.ZMM != tt.want {
					t.Errorf("desde z = %d: candidatas = %+v, quería una en z = %d", z, got, tt.want)
				}
			}
		})
	}
}

// TestCS028KeepsSparePartsInsideTheFlatbed es la regla de CS-028 con permiso: el
// intercambiador va centrado, con 305 mm de cada lado, y las tarimas de refacciones
// no usan el margen del permiso.
//
// Con 2 tarimas sobra piso y ninguna necesitaría el margen: no demostrarían nada.
// Por eso prueba también con 13, donde caben 8 y las demás solo entrarían
// asomándose. En esa carga el intercambiador va como apilable (encima no cabe
// nada) para que se coloque primero: lo que no lo es va al final (fragileLast).
func TestCS028KeepsSparePartsInsideTheFlatbed(t *testing.T) {
	in := decodeStrict[EngineInput](t, filepath.Join(fixturesDir, "cs-028", "input-con-permiso.json"))
	width := in.Container.Sections[0].WidthMM

	for _, pallets := range []int64{2, 13} {
		in.Items[1].Quantity = pallets
		in.Items[0].Stackable = new(pallets > 2)
		plan, err := Optimize(t.Context(), in)
		if err != nil {
			t.Fatal(err)
		}
		checkPlanPhysics(t, in, plan)

		exchangers, spares := 0, int64(0)
		for _, pl := range plan.Placements {
			switch pl.ItemID {
			case "intercambiador":
				exchangers++
				if pl.ZMM != -305 || !pl.OutOfGauge {
					t.Errorf("con %d tarimas: intercambiador = %+v, quería z = -305 y sobredimensionado", pallets, pl)
				}
			case "refacciones":
				spares++
				if pl.ZMM < 0 || pl.ZMM+pl.DZMM > width || pl.OutOfGauge {
					t.Errorf("con %d tarimas: %+v se sale del ancho de la plataforma", pallets, pl)
				}
			}
		}
		if exchangers != 1 {
			t.Errorf("con %d tarimas: %d intercambiadores colocados, quería 1", pallets, exchangers)
		}
		if want := min(pallets, 8); spares != want {
			t.Errorf("con %d tarimas: %d colocadas, quería %d", pallets, spares, want)
		}
	}
}
