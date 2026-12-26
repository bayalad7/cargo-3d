package engine

import (
	"slices"
	"strconv"
	"testing"
)

// unitLabel describe una unidad como "id#número" para comparar órdenes en las
// pruebas sin escribir structs completos: "caja#2" es la tercera unidad de la
// pieza "caja".
func unitLabel(u unit) string {
	// Go: strconv.FormatInt(n, 10) escribe un int64 en base 10 ("12"), sin
	// límite de dígitos.
	return u.item.ID + "#" + strconv.FormatInt(u.number, 10)
}

// labels convierte una lista de unidades en sus etiquetas, en el mismo orden.
func labels(units []unit) []string {
	// Go: make([]string, 0, len(units)) aparta de una vez lo que se va a usar.
	out := make([]string, 0, len(units))
	for _, u := range units {
		out = append(out, unitLabel(u))
	}
	return out
}

// TestExpandUnitsRepeatsEachItemByQuantity revisa que cada pieza dé tantas
// unidades como su quantity, numeradas desde 0 y en el orden de la entrada.
func TestExpandUnitsRepeatsEachItemByQuantity(t *testing.T) {
	tests := []struct {
		name  string
		items []CargoItem
		want  []string
	}{
		{
			name:  "una pieza con una unidad",
			items: []CargoItem{{ID: "a", Quantity: 1}},
			want:  []string{"a#0"},
		},
		{
			name:  "una pieza con cinco unidades: numeradas de 0 a 4",
			items: []CargoItem{{ID: "a", Quantity: 5}},
			want:  []string{"a#0", "a#1", "a#2", "a#3", "a#4"},
		},
		{
			// Expandir no ordena: primero todas las de la primera pieza.
			name:  "varias piezas: en el orden de la entrada",
			items: []CargoItem{{ID: "z", Quantity: 2}, {ID: "a", Quantity: 3}},
			want:  []string{"z#0", "z#1", "a#0", "a#1", "a#2"},
		},
		{
			// Validate rechaza quantity < 1; si llegara, no hay panic ni
			// unidades de más.
			name:  "cantidad cero o negativa: no da unidades",
			items: []CargoItem{{ID: "a", Quantity: 0}, {ID: "b", Quantity: -3}, {ID: "c", Quantity: 1}},
			want:  []string{"c#0"},
		},
		{
			// Más de 10 unidades: los números de dos dígitos se escriben bien.
			name:  "doce unidades: la última es la 11",
			items: []CargoItem{{ID: "a", Quantity: 12}},
			want:  []string{"a#0", "a#1", "a#2", "a#3", "a#4", "a#5", "a#6", "a#7", "a#8", "a#9", "a#10", "a#11"},
		},
		{
			name:  "sin piezas: sin unidades",
			items: nil,
			want:  []string{},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := labels(expandUnits(tt.items))
			// Go: slices.Equal compara largo y elementos uno por uno. Un slice
			// nil y uno vacío son iguales para Equal (los dos miden 0).
			if !slices.Equal(got, tt.want) {
				t.Errorf("expandUnits() = %v, quería %v", got, tt.want)
			}
		})
	}
}

// TestExpandUnitsKeepsItemData revisa que cada unidad lleve los datos de su
// pieza: medidas, peso, orientaciones y reglas.
func TestExpandUnitsKeepsItemData(t *testing.T) {
	notStackable := false
	item := CargoItem{
		ID: "epal", LengthMM: 1200, WidthMM: 800, HeightMM: 1600, WeightKG: 600, Quantity: 3,
		AllowedOrientations: []Orientation{OrientationLWH, OrientationWLH},
		Stackable:           &notStackable,
	}

	units := expandUnits([]CargoItem{item})

	if len(units) != 3 {
		t.Fatalf("expandUnits() dio %d unidades, quería 3", len(units))
	}
	for _, u := range units {
		// CargoItem tiene un slice, así que no se puede comparar con ==; se
		// revisan los campos que usa el algoritmo.
		if u.item.ID != item.ID || u.item.Volume() != item.Volume() || u.item.WeightKG != item.WeightKG {
			t.Errorf("unidad %s: medidas o peso distintos de la pieza", unitLabel(u))
		}
		if !slices.Equal(u.item.Orientations(), item.Orientations()) {
			t.Errorf("unidad %s: orientaciones %v, quería %v", unitLabel(u), u.item.Orientations(), item.Orientations())
		}
		if u.item.IsStackable() {
			t.Errorf("unidad %s: quedó apilable y la pieza no lo es", unitLabel(u))
		}
	}
}

// TestOrdersPutLargestFirst revisa cada estrategia con piezas donde volumen,
// área de base y peso dan órdenes distintos, para que se note cuál se usó.
func TestOrdersPutLargestFirst(t *testing.T) {
	// Tres piezas elegidas para que cada clave mande a otra al primer lugar:
	//
	//	pieza   L × W × H          volumen         base        peso
	//	alta    500 × 500 × 2000   500 000 000     250 000     100
	//	plana  2000 × 1000 × 100   200 000 000   2 000 000     200
	//	densa   400 × 400 × 400     64 000 000     160 000     900
	items := []CargoItem{
		{ID: "densa", LengthMM: 400, WidthMM: 400, HeightMM: 400, WeightKG: 900, Quantity: 1},
		{ID: "plana", LengthMM: 2000, WidthMM: 1000, HeightMM: 100, WeightKG: 200, Quantity: 1},
		{ID: "alta", LengthMM: 500, WidthMM: 500, HeightMM: 2000, WeightKG: 100, Quantity: 1},
	}

	tests := []struct {
		name  string
		order unitOrder
		want  []string
	}{
		{name: "por volumen", order: byVolume, want: []string{"alta#0", "plana#0", "densa#0"}},
		{name: "por área de base", order: byBaseArea, want: []string{"plana#0", "alta#0", "densa#0"}},
		{name: "por peso", order: byWeight, want: []string{"densa#0", "plana#0", "alta#0"}},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			units := expandUnits(items)
			sortUnits(units, tt.order)
			if got := labels(units); !slices.Equal(got, tt.want) {
				t.Errorf("orden = %v, quería %v", got, tt.want)
			}
		})
	}
}

// TestFragileLastKeepsTheOrderWithinEachGroup: lo que no aguanta nada va al
// final, y cada grupo conserva el orden de la estrategia. Aguantar poco no es ser
// frágil.
func TestFragileLastKeepsTheOrderWithinEachGroup(t *testing.T) {
	cube := func(id string, side int64) CargoItem {
		return CargoItem{ID: id, LengthMM: side, WidthMM: side, HeightMM: side, WeightKG: 1, Quantity: 1}
	}
	firm, weak, glass, screen := cube("firme", 500), cube("aguanta-poco", 700), cube("vidrio", 900), cube("pantalla", 1000)
	weak.MaxLoadOnTopKG = new(int64(1))
	glass.MaxLoadOnTopKG = new(int64(0))
	screen.Stackable = new(false)

	units := expandUnits([]CargoItem{glass, firm, screen, weak})
	sortUnits(units, fragileLast(byVolume))
	if got, want := labels(units), []string{"aguanta-poco#0", "firme#0", "pantalla#0", "vidrio#0"}; !slices.Equal(got, want) {
		t.Errorf("orden = %v, quería %v", got, want)
	}

	// Sin piezas frágiles, el orden es el de siempre.
	in := brInput(t, 7, 1)
	units, want := expandUnits(in.Items), expandUnits(in.Items)
	sortUnits(units, fragileLast(byVolume))
	sortUnits(want, byVolume)
	if !slices.Equal(labels(units), labels(want)) {
		t.Error("sin piezas frágiles el orden cambió")
	}

	if fragileLast(nil) != nil {
		t.Error("fragileLast(nil) no es nil: escondería una variante sin estrategia")
	}
}

// TestEveryVariantPutsFragileLast revisa las variantes de verdad: la pieza frágil
// es la más grande en volumen y en base, y aun así va al final en todas.
func TestEveryVariantPutsFragileLast(t *testing.T) {
	items := []CargoItem{
		{ID: "fragil", LengthMM: 900, WidthMM: 900, HeightMM: 900, WeightKG: 1, Quantity: 1, Stackable: new(false)},
		{ID: "firme", LengthMM: 500, WidthMM: 500, HeightMM: 500, WeightKG: 1, Quantity: 1},
	}
	for _, v := range variants {
		t.Run(v.name, func(t *testing.T) {
			units := expandUnits(items)
			sortUnits(units, v.order)
			if got, want := labels(units), []string{"firme#0", "fragil#0"}; !slices.Equal(got, want) {
				t.Errorf("orden = %v, quería %v", got, want)
			}
		})
	}
}

// TestOrdersBreakTiesByIDThenUnitNumber revisa el desempate: con la clave
// igual manda el id de la pieza (orden de bytes) y, dentro de una pieza, el
// número de unidad.
func TestOrdersBreakTiesByIDThenUnitNumber(t *testing.T) {
	// Las tres piezas miden y pesan lo mismo: ninguna estrategia las distingue.
	same := func(id string, qty int64) CargoItem {
		return CargoItem{ID: id, LengthMM: 1000, WidthMM: 1000, HeightMM: 1000, WeightKG: 100, Quantity: qty}
	}
	// "B" va antes que "a": cmp.Compare compara bytes y las mayúsculas van
	// antes que las minúsculas.
	items := []CargoItem{same("b", 2), same("a", 2), same("B", 1)}
	want := []string{"B#0", "a#0", "a#1", "b#0", "b#1"}

	tests := []struct {
		name  string
		order unitOrder
	}{
		{name: "por volumen", order: byVolume},
		{name: "por área de base", order: byBaseArea},
		{name: "por peso", order: byWeight},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			units := expandUnits(items)
			sortUnits(units, tt.order)
			if got := labels(units); !slices.Equal(got, want) {
				t.Errorf("orden = %v, quería %v", got, want)
			}
		})
	}
}

// TestSortUnitsIsDeterministicForAnyInputOrder revisa que la misma carga dé
// exactamente el mismo orden aunque las piezas vengan en otro orden en el JSON.
func TestSortUnitsIsDeterministicForAnyInputOrder(t *testing.T) {
	// Mezcla de claves repetidas y distintas: dos piezas empatan en volumen
	// (a y c), otras dos en peso (b y d).
	base := []CargoItem{
		{ID: "a", LengthMM: 1200, WidthMM: 800, HeightMM: 1000, WeightKG: 300, Quantity: 2},
		{ID: "b", LengthMM: 600, WidthMM: 400, HeightMM: 400, WeightKG: 500, Quantity: 3},
		{ID: "c", LengthMM: 800, WidthMM: 1200, HeightMM: 1000, WeightKG: 250, Quantity: 1},
		{ID: "d", LengthMM: 2000, WidthMM: 1000, HeightMM: 200, WeightKG: 500, Quantity: 2},
	}

	// reversed y rotated regresan copias de base en otro orden. slices.Clone
	// copia el slice para que Reverse no cambie base.
	reversed := slices.Clone(base)
	slices.Reverse(reversed)
	rotated := append(slices.Clone(base[2:]), base[:2]...)

	orders := []struct {
		name  string
		order unitOrder
	}{
		{name: "por volumen", order: byVolume},
		{name: "por área de base", order: byBaseArea},
		{name: "por peso", order: byWeight},
	}

	for _, o := range orders {
		t.Run(o.name, func(t *testing.T) {
			units := expandUnits(base)
			sortUnits(units, o.order)
			want := labels(units)

			for name, items := range map[string][]CargoItem{"al revés": reversed, "rotada": rotated} {
				units := expandUnits(items)
				sortUnits(units, o.order)
				if got := labels(units); !slices.Equal(got, want) {
					t.Errorf("entrada %s: orden = %v, quería %v", name, got, want)
				}
			}
		})
	}
}

// TestSortUnitsWithNoUnits revisa que ordenar una lista vacía o nil no
// truene.
func TestSortUnitsWithNoUnits(t *testing.T) {
	var none []unit
	sortUnits(none, byVolume)
	sortUnits([]unit{}, byVolume)
	if len(none) != 0 {
		t.Errorf("sortUnits(nil) dejó %d unidades, quería 0", len(none))
	}
}

// TestSortUnitsWithNilOrderLeavesUnitsAsTheyAre revisa que una estrategia
// nil (error de programación) no detenga el motor: deja el orden de la
// entrada.
func TestSortUnitsWithNilOrderLeavesUnitsAsTheyAre(t *testing.T) {
	units := expandUnits([]CargoItem{{ID: "b", Quantity: 1}, {ID: "a", Quantity: 1}})
	sortUnits(units, nil)
	if got, want := labels(units), []string{"b#0", "a#0"}; !slices.Equal(got, want) {
		t.Errorf("orden = %v, quería %v", got, want)
	}
}
