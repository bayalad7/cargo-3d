package engine

import (
	"bytes"
	"context"
	"errors"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

// handExampleInput es el ejemplo a mano de docs/src/conceptos/puntos-extremos.md
// §7: un tramo de 1 000 × 500 × 500 (largo, ancho, alto) y tres piezas. La a
// aguanta 10 kg encima, menos de lo que pesan b y c.
func handExampleInput() EngineInput {
	upright := []Orientation{OrientationLWH, OrientationWLH} // «este lado arriba»
	return EngineInput{
		SchemaVersion: Version,
		Container: Container{
			ID:           "mini",
			Sections:     []Section{{ID: "main", LengthMM: 1000, WidthMM: 500, HeightMM: 500}},
			Door:         &Door{WidthMM: 500, HeightMM: 500},
			MaxPayloadKG: 1000,
		},
		Items: []CargoItem{
			{ID: "a", LengthMM: 600, WidthMM: 500, HeightMM: 200, WeightKG: 60, Quantity: 1, AllowedOrientations: upright, MaxLoadOnTopKG: new(int64(10))},
			{ID: "b", LengthMM: 500, WidthMM: 400, HeightMM: 300, WeightKG: 40, Quantity: 1, AllowedOrientations: upright},
			{ID: "c", LengthMM: 400, WidthMM: 300, HeightMM: 200, WeightKG: 20, Quantity: 1},
		},
	}
}

// TestOptimizeHandExampleMatchesDocument revisa que Optimize dé EXACTAMENTE el
// plan del ejemplo a mano (§7): a en la esquina; b girada porque a lo largo
// no cabe; c encima de b, después de descartar el punto sobre a (aguanta
// 10 kg y c pesa 20) y el punto que flota.
func TestOptimizeHandExampleMatchesDocument(t *testing.T) {
	plan, err := Optimize(t.Context(), handExampleInput())
	if err != nil {
		t.Fatalf("Optimize regresó un error: %v", err)
	}

	want := []Placement{
		{ItemID: "a", Instance: 0, SectionID: "main", XMM: 0, YMM: 0, ZMM: 0, DXMM: 600, DYMM: 200, DZMM: 500, Orientation: OrientationLWH},
		{ItemID: "b", Instance: 0, SectionID: "main", XMM: 600, YMM: 0, ZMM: 0, DXMM: 400, DYMM: 300, DZMM: 500, Orientation: OrientationWLH},
		{ItemID: "c", Instance: 0, SectionID: "main", XMM: 600, YMM: 300, ZMM: 0, DXMM: 400, DYMM: 200, DZMM: 300, Orientation: OrientationLWH},
	}
	// Placement solo tiene campos comparables, así que slices.Equal puede
	// usar == con cada elemento.
	if !slices.Equal(plan.Placements, want) {
		t.Errorf("colocaciones:\n got %+v\nwant %+v", plan.Placements, want)
	}
	if len(plan.Unplaced) != 0 {
		t.Errorf("no colocadas = %+v, quería ninguna", plan.Unplaced)
	}
	if plan.ContainerID != "mini" || plan.SchemaVersion != Version {
		t.Errorf("encabezado del plan = %q, %q", plan.ContainerID, plan.SchemaVersion)
	}
}

// TestOptimizeHandExampleSecondVariant revisa la variante 2 del ejemplo (§7,
// «Variante 2 y elección»): con las orientaciones al revés, c queda en el
// mismo punto pero con WLH. Empata con la variante 1 en volumen y peso, así
// que Optimize se queda con la 1 (la prueba de arriba).
func TestOptimizeHandExampleSecondVariant(t *testing.T) {
	in := handExampleInput()
	p := runVariant(t, in, variants[1])

	last := p.plan.Placements[len(p.plan.Placements)-1]
	if last.ItemID != "c" || last.Orientation != OrientationWLH || last.Dimensions() != (Dimensions{DXMM: 300, DYMM: 200, DZMM: 400}) {
		t.Errorf("c en la variante 2 = %+v, quería WLH 300 × 200 × 400", last)
	}
}

// runVariant corre una sola variante con la entrada in, como lo hace
// Optimize por dentro, para revisar el resultado de cada pasada.
func runVariant(t *testing.T, in EngineInput, v variant) *packer {
	t.Helper()
	if err := in.Validate(); err != nil {
		t.Fatalf("entrada inválida: %v", err)
	}
	checks := make(map[string]itemCheck, len(in.Items))
	for _, it := range in.Items {
		checks[it.ID] = precheckItem(in.Container, it)
	}
	units := expandUnits(in.Items)
	sortUnits(units, v.order)
	section := in.Container.Sections[0]
	p, err := runPass(t.Context(), in.Container, section, activeConstraints(in, section), units, checks, v.reverseOrientations)
	if err != nil {
		t.Fatal(err)
	}
	return p
}

// TestOptimizeCS006SecondVariantWins revisa el caso que obligó a usar dos
// variantes (§4): en el reefer de 20', la variante 1 pone todos los pallets a
// lo largo (8); la 2 forma dos carriles con giros distintos (10), y Optimize
// se queda con la 2.
func TestOptimizeCS006SecondVariantWins(t *testing.T) {
	notStackable := false
	upright := []Orientation{OrientationLWH, OrientationWLH}
	in := EngineInput{
		SchemaVersion: Version,
		Container: Container{
			ID:           "c-20rf",
			Sections:     []Section{{ID: "main", LengthMM: 5450, WidthMM: 2280, HeightMM: 2159}},
			Door:         &Door{WidthMM: 2290, HeightMM: 2264},
			MaxPayloadKG: 29140,
		},
		Items: []CargoItem{
			{ID: "epal", LengthMM: 1200, WidthMM: 800, HeightMM: 2000, WeightKG: 900, Quantity: 12, AllowedOrientations: upright, Stackable: &notStackable},
		},
	}

	tests := []struct {
		name string
		v    variant
		want int
	}{
		{name: variants[0].name, v: variants[0], want: 8},
		{name: variants[1].name, v: variants[1], want: 10},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := len(runVariant(t, in, tt.v).plan.Placements); got != tt.want {
				t.Errorf("colocadas = %d, quería %d", got, tt.want)
			}
		})
	}

	plan, err := Optimize(t.Context(), in)
	if err != nil {
		t.Fatalf("Optimize regresó un error: %v", err)
	}
	if got := len(plan.Placements); got != 10 {
		t.Errorf("Optimize colocó %d, quería 10 (gana la variante 2)", got)
	}
}

// TestBaseAreaVariantWinsWhenVolumeOrderLosesSpace revisa el porqué de las
// variantes por área de base (§4): en el problema 1 de BR3, ordenar por volumen
// llena 79,6 % y ordenar por área, 84,4 %.
func TestBaseAreaVariantWinsWhenVolumeOrderLosesSpace(t *testing.T) {
	in := brInput(t, 3, 1)

	var byVolumeOnly int64 // el mejor volumen con las dos variantes por volumen
	for _, v := range variants[:2] {
		byVolumeOnly = max(byVolumeOnly, runVariant(t, in, v).loadedVolumeMM3)
	}
	plan, err := Optimize(t.Context(), in)
	if err != nil {
		t.Fatal(err)
	}
	if plan.Metrics.LoadedVolumeMM3 <= byVolumeOnly {
		t.Errorf("Optimize cargó %d mm³; quería más que por volumen (%d)", plan.Metrics.LoadedVolumeMM3, byVolumeOnly)
	}
}

// TestIsUnbeatableOnlyWhenEverythingFitsInGauge revisa cuándo se deja de probar
// variantes: solo con todo colocado y nada sobredimensionado.
func TestIsUnbeatableOnlyWhenEverythingFitsInGauge(t *testing.T) {
	tests := []struct {
		name       string
		placed     int
		outOfGauge int64
		want       bool
	}{
		{name: "todo colocado, nada rebasa", placed: 3, outOfGauge: 0, want: true},
		{name: "falta una unidad", placed: 2, outOfGauge: 0, want: false},
		{name: "todo colocado, pero una rebasa", placed: 3, outOfGauge: 1, want: false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			p := &packer{outOfGauge: tt.outOfGauge}
			p.plan.Placements = make([]Placement, tt.placed)
			if got := p.isUnbeatable(3); got != tt.want {
				t.Errorf("isUnbeatable(3) = %v, quería %v", got, tt.want)
			}
		})
	}
}

// TestStoppingEarlyNeverChangesThePlan compara Optimize con correr siempre
// todas las variantes: las colocaciones tienen que ser las mismas en los casos
// simulados (varios caben completos y algunos rebasan) y en una carga que cabe.
func TestStoppingEarlyNeverChangesThePlan(t *testing.T) {
	loads := map[string]EngineInput{"sintética que cabe": syntheticInput(20, 5)}
	paths, err := filepath.Glob(filepath.Join(fixturesDir, "cs-*", "input*.json"))
	if err != nil {
		t.Fatal(err)
	}
	for _, path := range paths {
		if strings.HasSuffix(path, ".expect.json") {
			continue
		}
		name := filepath.Join(filepath.Base(filepath.Dir(path)), filepath.Base(path))
		loads[name] = fixtureInput(t, name)
	}

	stopped := 0 // en cuántas cargas bastó la primera variante
	for name, in := range loads {
		units := len(expandUnits(in.Items))
		list := variantsFor(in.Items, activeConstraints(in, in.Container.Sections[0]))
		first := runVariant(t, in, list[0])
		if first.isUnbeatable(units) {
			stopped++
		}
		best := first
		for _, v := range list[1:] {
			if result := runVariant(t, in, v); result.betterThan(best) {
				best = result
			}
		}
		best.shiftLoad() // Optimize recorre la carga al final, ya elegida la variante

		plan, err := Optimize(t.Context(), in)
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		if !slices.Equal(plan.Placements, best.plan.Placements) {
			t.Errorf("%s: el plan no es el de la mejor variante", name)
		}
	}
	// Sin ninguna carga completa, la prueba no revisaría el corte.
	if stopped < 5 {
		t.Errorf("solo %d cargas se resuelven con la primera variante; se esperaban al menos 5", stopped)
	}
}

// TestOptimizeIsDeterministic revisa que la misma carga dé exactamente el
// mismo plan, corriendo dos veces y con las piezas en otro orden (al revés y
// rotadas). Incluye cargas con muchos empates, donde un orden que dependiera
// de la entrada (por ejemplo, recorrer un mapa) sí se notaría.
func TestOptimizeIsDeterministic(t *testing.T) {
	// ties son seis piezas con el mismo volumen (960 000 000 mm³): tres con
	// las mismas medidas y distinto id, y tres con las medidas giradas.
	// Ninguna estrategia las distingue: decide el desempate por id.
	ties := handExampleInput()
	ties.Container = Container{
		ID:           "c-20dv",
		Sections:     []Section{{ID: "main", LengthMM: 5900, WidthMM: 2352, HeightMM: 2395}},
		MaxPayloadKG: 28000,
	}
	ties.Items = []CargoItem{
		{ID: "d", LengthMM: 1200, WidthMM: 800, HeightMM: 1000, WeightKG: 300, Quantity: 3},
		{ID: "a", LengthMM: 1200, WidthMM: 800, HeightMM: 1000, WeightKG: 300, Quantity: 2},
		{ID: "f", LengthMM: 800, WidthMM: 1200, HeightMM: 1000, WeightKG: 300, Quantity: 2},
		{ID: "b", LengthMM: 1000, WidthMM: 800, HeightMM: 1200, WeightKG: 300, Quantity: 3},
		{ID: "e", LengthMM: 1200, WidthMM: 800, HeightMM: 1000, WeightKG: 300, Quantity: 1},
		{ID: "c", LengthMM: 800, WidthMM: 1000, HeightMM: 1200, WeightKG: 300, Quantity: 2},
	}

	tests := []struct {
		name string
		in   EngineInput
	}{
		{name: "ejemplo a mano de §7", in: handExampleInput()},
		{name: "CS-021", in: fixtureInput(t, "cs-021/input.json")},
		{name: "CS-022", in: fixtureInput(t, "cs-022/input.json")},
		{name: "seis piezas que empatan en volumen", in: ties},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			first, err := Optimize(t.Context(), tt.in)
			if err != nil {
				t.Fatalf("Optimize regresó un error: %v", err)
			}

			// withItems regresa una copia de tt.in con otra lista de piezas.
			// tt.in es una copia del struct, pero Items comparte su arreglo
			// de fondo: por eso cada orden se arma sobre slices.Clone.
			withItems := func(items []CargoItem) EngineInput {
				in := tt.in
				in.Items = items
				return in
			}
			reversed := slices.Clone(tt.in.Items)
			slices.Reverse(reversed)
			rotated := append(slices.Clone(tt.in.Items[1:]), tt.in.Items[0])

			others := []struct {
				name string
				in   EngineInput
			}{
				{name: "otra corrida", in: tt.in},
				{name: "piezas al revés", in: withItems(reversed)},
				{name: "piezas rotadas", in: withItems(rotated)},
			}
			for _, o := range others {
				got, err := Optimize(t.Context(), o.in)
				if err != nil {
					t.Fatalf("%s: Optimize regresó un error: %v", o.name, err)
				}
				if !slices.Equal(first.Placements, got.Placements) {
					t.Errorf("%s: el plan cambió:\n%+v\n%+v", o.name, first.Placements, got.Placements)
				}
			}
		})
	}
}

// fixtureInput lee y valida una entrada de engine/fixtures/casos/ (name es
// relativo a esa carpeta, por ejemplo "cs-021/input.json").
func fixtureInput(t testing.TB, name string) EngineInput {
	t.Helper()
	in, err := DecodeInput(bytes.NewReader(readFile(t, filepath.Join(fixturesDir, name))))
	if err != nil {
		t.Fatalf("el fixture %s no pasa la validación: %v", name, err)
	}
	return in
}

// TestOptimizeRejectsInvalidInput revisa que una entrada inválida salga como
// error de validación, sin plan y sin panic.
func TestOptimizeRejectsInvalidInput(t *testing.T) {
	tests := []struct {
		name   string
		change func(in *EngineInput)
		want   error
	}{
		{name: "sin piezas", change: func(in *EngineInput) { in.Items = nil }, want: ErrNoItems},
		{name: "cantidad en cero", change: func(in *EngineInput) { in.Items[0].Quantity = 0 }, want: ErrOutOfRange},
		{name: "sin tramos", change: func(in *EngineInput) { in.Container.Sections = nil }, want: ErrSectionCount},
		{name: "otra versión del contrato", change: func(in *EngineInput) { in.SchemaVersion = "9.9.9" }, want: ErrSchemaVersion},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			in := handExampleInput()
			// tt.change recibe un puntero para cambiar in, no una copia.
			tt.change(&in)

			plan, err := Optimize(t.Context(), in)
			if !errors.Is(err, tt.want) {
				t.Errorf("error = %v, quería uno de categoría %v", err, tt.want)
			}
			if len(plan.Placements) != 0 || plan.ContainerID != "" {
				t.Errorf("con error, el plan debe salir vacío; salió %+v", plan)
			}
		})
	}
}

// TestOptimizeVariantsHaveOrders revisa que ninguna variante traiga una
// estrategia nil: sortUnits la ignoraría y el plan saldría peor sin aviso
// (revisión de la sesión 1.3.2).
func TestOptimizeVariantsHaveOrders(t *testing.T) {
	if len(variants) == 0 {
		t.Fatal("no hay variantes")
	}
	for _, v := range variants {
		if v.order == nil {
			t.Errorf("la variante %q no tiene estrategia de orden", v.name)
		}
	}
}

// TestAccountingDetectsLostUnits revisa la revisión de cuentas de P-026: un
// plan que pierde, repite o inventa unidades sale como ErrPlanAccounting.
func TestAccountingDetectsLostUnits(t *testing.T) {
	items := []CargoItem{{ID: "a", Quantity: 2}, {ID: "b", Quantity: 1}}
	placed := func(id string, instance int64) Placement { return Placement{ItemID: id, Instance: instance} }

	tests := []struct {
		name      string
		placed    []Placement
		unplaced  []UnplacedItem
		wantError bool
	}{
		{
			name:     "todas contadas: dos colocadas y una sin colocar",
			placed:   []Placement{placed("a", 0), placed("a", 1)},
			unplaced: []UnplacedItem{{ItemID: "b", Quantity: 1, Reason: ReasonNoSpaceAvailable}},
		},
		{
			name:      "falta una unidad",
			placed:    []Placement{placed("a", 0)},
			unplaced:  []UnplacedItem{{ItemID: "b", Quantity: 1, Reason: ReasonNoSpaceAvailable}},
			wantError: true,
		},
		{
			name:      "la misma unidad colocada dos veces",
			placed:    []Placement{placed("a", 0), placed("a", 0), placed("b", 0)},
			wantError: true,
		},
		{
			name:      "una unidad colocada y también sin colocar",
			placed:    []Placement{placed("a", 0), placed("a", 1), placed("b", 0)},
			unplaced:  []UnplacedItem{{ItemID: "b", Quantity: 1, Reason: ReasonNoSpaceAvailable}},
			wantError: true,
		},
		{
			name:      "instance fuera de la cantidad",
			placed:    []Placement{placed("a", 0), placed("a", 2), placed("b", 0)},
			wantError: true,
		},
		{
			name:      "pieza que no está en la entrada",
			placed:    []Placement{placed("a", 0), placed("a", 1), placed("b", 0), placed("z", 0)},
			wantError: true,
		},
		{
			name:      "grupo de no colocadas con cero unidades",
			placed:    []Placement{placed("a", 0), placed("a", 1), placed("b", 0)},
			unplaced:  []UnplacedItem{{ItemID: "a", Quantity: 0, Reason: ReasonNoSpaceAvailable}},
			wantError: true,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			plan := LoadPlan{Placements: tt.placed, Unplaced: tt.unplaced}
			err := checkAccounting(items, plan)
			if tt.wantError && !errors.Is(err, ErrPlanAccounting) {
				t.Errorf("error = %v, quería ErrPlanAccounting", err)
			}
			if !tt.wantError && err != nil {
				t.Errorf("error inesperado: %v", err)
			}
		})
	}
}

// TestOptimizeKeepsNonStackableOutFromUnderPlacedCargo: un tablón queda con
// 400 mm volados sobre una base, y la tercera pieza mide justo lo que hay
// debajo. Si acepta carga encima, va en ese hueco; si no, el tablón quedaría
// apoyado en ella y tiene que ir más adelante.
//
// Lo encontró el banco de pruebas con entradas al azar (sesión 1.4.3): el motor
// solo revisaba sobre qué se apoya la pieza nueva, no qué se apoyaría en ella.
func TestOptimizeKeepsNonStackableOutFromUnderPlacedCargo(t *testing.T) {
	upright := []Orientation{OrientationLWH}
	tests := []struct {
		name      string
		stackable bool
		wantX     int64
	}{
		{name: "apilable: debajo del tablón", stackable: true, wantX: 500},
		{name: "no apilable: delante del tablón", stackable: false, wantX: 900},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			plan, err := Optimize(t.Context(), EngineInput{
				SchemaVersion: Version,
				Container: Container{
					ID:           "mini",
					Sections:     []Section{{ID: "main", LengthMM: 1400, WidthMM: 500, HeightMM: 1000}},
					MaxPayloadKG: 1000,
				},
				// De mayor a menor volumen: se colocan en este orden.
				Items: []CargoItem{
					{ID: "base", LengthMM: 500, WidthMM: 500, HeightMM: 500, WeightKG: 1, Quantity: 1, AllowedOrientations: upright},
					{ID: "plank", LengthMM: 900, WidthMM: 500, HeightMM: 270, WeightKG: 1, Quantity: 1, AllowedOrientations: upright},
					{ID: "last", LengthMM: 400, WidthMM: 500, HeightMM: 500, WeightKG: 1, Quantity: 1, AllowedOrientations: upright, Stackable: new(tt.stackable)},
				},
				// El tablón apoya 500 de sus 900 mm (55 %), menos que el 70 % por omisión.
				MinSupportPercent: new(int64(50)),
			})
			if err != nil {
				t.Fatal(err)
			}
			if len(plan.Placements) != 3 {
				t.Fatalf("colocó %d piezas; se esperaban 3", len(plan.Placements))
			}
			if last := plan.Placements[2]; last.ItemID != "last" || last.XMM != tt.wantX || last.YMM != 0 {
				t.Errorf("la tercera colocación es %s en x = %d, y = %d; se esperaba last en x = %d, y = 0", last.ItemID, last.XMM, last.YMM, tt.wantX)
			}
		})
	}
}

// slowInput es una carga creíble que tarda mucho: 3 000 cajas chicas de 30
// tipos casi iguales en una caja de 53'. Sin límite pasa de un minuto (P-041).
func slowInput() EngineInput {
	in := syntheticInput(30, 100)
	for i := range in.Items {
		n := int64(i)
		in.Items[i].LengthMM, in.Items[i].WidthMM, in.Items[i].HeightMM = 400+n, 300+n%7, 300+n%5
	}
	return in
}

// TestOptimizeStopsInTheMiddleOfAPass revisa que el límite de tiempo detenga el
// cálculo dentro de una pasada, no al terminarla, y que no salga un plan a
// medias.
func TestOptimizeStopsInTheMiddleOfAPass(t *testing.T) {
	const limit = 100 * time.Millisecond
	ctx, cancel := context.WithTimeout(t.Context(), limit)
	defer cancel()

	start := time.Now()
	plan, err := Optimize(ctx, slowInput())
	elapsed := time.Since(start)

	if !errors.Is(err, context.DeadlineExceeded) {
		t.Fatalf("error = %v, quería context.DeadlineExceeded", err)
	}
	if len(plan.Placements) != 0 || plan.ContainerID != "" {
		t.Errorf("con error, el plan debe salir vacío; trae %d colocaciones", len(plan.Placements))
	}
	// Con margen amplio, para que no falle en una computadora lenta u ocupada.
	if elapsed > 5*time.Second {
		t.Errorf("se detuvo %v después de empezar; el límite era %v", elapsed, limit)
	}
}

// TestOptimizeDoesNotStartWhenCanceled: con un ctx ya cancelado no hay plan, ni
// siquiera con una carga chica.
func TestOptimizeDoesNotStartWhenCanceled(t *testing.T) {
	ctx, cancel := context.WithCancel(t.Context())
	cancel()

	if _, err := Optimize(ctx, handExampleInput()); !errors.Is(err, context.Canceled) {
		t.Errorf("error = %v, quería context.Canceled", err)
	}
}
