package engine

import (
	"fmt"
	"math/rand/v2"
	"reflect"
	"slices"
	"testing"
)

// testPacker arma un packer en un tramo de 1 000 × 500 × 500 (largo, ancho,
// alto) con las cajas ya colocadas que se le pasen, para probar las piezas de
// la pasada por separado. No trae restricciones: cada prueba pone las suyas.
func testPacker(placed ...placedPiece) *packer {
	c := Container{ID: "mini", Sections: []Section{{ID: "main", LengthMM: 1000, WidthMM: 500, HeightMM: 500}}, MaxPayloadKG: 1000}
	p := newPacker(c, c.Sections[0], nil)
	p.placed = placed
	return p
}

// TestProjectPointStopsAtWallOrBox revisa la proyección de §1: un punto se
// recorre en sentido negativo hasta la pared o hasta la cara de la caja más
// cercana que tenga en el camino.
func TestProjectPointStopsAtWallOrBox(t *testing.T) {
	// a ocupa x 0-600, y 0-200, z 0-500 (la pieza a del ejemplo de §7).
	a := placedPiece{box: Box{DXMM: 600, DYMM: 200, DZMM: 500}}
	p := testPacker(a)

	tests := []struct {
		name    string
		project func(Point) Point
		from    Point
		want    Point
	}{
		{
			name:    "hacia abajo, encima de a: se detiene en su cara de arriba",
			project: p.projectDown,
			from:    Point{XMM: 100, YMM: 400, ZMM: 100},
			want:    Point{XMM: 100, YMM: 200, ZMM: 100},
		},
		{
			// x = 600 es el final de a: con rango semiabierto, a no está
			// debajo y el punto llega al piso.
			name:    "hacia abajo, justo al frente de a: llega al piso",
			project: p.projectDown,
			from:    Point{XMM: 600, YMM: 400, ZMM: 100},
			want:    Point{XMM: 600, YMM: 0, ZMM: 100},
		},
		{
			name:    "hacia el fondo, a la altura de a: se detiene en su cara de enfrente",
			project: p.projectBack,
			from:    Point{XMM: 900, YMM: 100, ZMM: 0},
			want:    Point{XMM: 600, YMM: 100, ZMM: 0},
		},
		{
			// El punto A de b en el paso 2 de §7: a no lo detiene porque su
			// rango en y es [0, 200) y el punto está en y = 300.
			name:    "hacia el fondo, arriba de a: llega a la nariz",
			project: p.projectBack,
			from:    Point{XMM: 600, YMM: 300, ZMM: 0},
			want:    Point{XMM: 0, YMM: 300, ZMM: 0},
		},
		{
			name:    "hacia la izquierda sin nada en el camino: llega a la pared",
			project: p.projectLeft,
			from:    Point{XMM: 800, YMM: 0, ZMM: 300},
			want:    Point{XMM: 800, YMM: 0, ZMM: 0},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			// tt.project es un valor método: la proyección ya trae a p
			// adentro (capítulo 05b).
			if got := tt.project(tt.from); got != tt.want {
				t.Errorf("proyección de %+v = %+v, quería %+v", tt.from, got, tt.want)
			}
		})
	}
}

// TestCandidateIsRejectedWhenOverlappingOrOnNonStackable revisa las reglas 3 y 5
// de §2 (packer.valid). La 4, que nada flota, es la restricción de apoyo
// (support_test.go).
func TestCandidateIsRejectedWhenOverlappingOrOnNonStackable(t *testing.T) {
	stackable := placedPiece{box: Box{DXMM: 600, DYMM: 200, DZMM: 500}, stackable: true}
	fragile := placedPiece{box: Box{DXMM: 600, DYMM: 200, DZMM: 500}, stackable: false}
	// raised está volada: su cara de abajo queda en y = 300.
	raised := placedPiece{box: Box{YMM: 300, DXMM: 600, DYMM: 200, DZMM: 500}, stackable: true}

	tests := []struct {
		name         string
		placed       placedPiece
		box          Box
		nonStackable bool // la pieza nueva no acepta nada encima
		want         bool
	}{
		{name: "en el piso, sin tocar nada: válida", placed: stackable, box: Box{XMM: 600, DXMM: 400, DYMM: 300, DZMM: 500}, want: true},
		{name: "se encima con a: inválida", placed: stackable, box: Box{XMM: 500, DXMM: 400, DYMM: 300, DZMM: 500}, want: false},
		{name: "encima de una apilable: válida", placed: stackable, box: Box{YMM: 200, DXMM: 400, DYMM: 200, DZMM: 300}, want: true},
		{name: "encima de una no apilable: inválida", placed: fragile, box: Box{YMM: 200, DXMM: 400, DYMM: 200, DZMM: 300}, want: false},
		{
			// Solo se toca por una arista (x = 600): el contacto es 0.
			name:   "a la altura de una no apilable, pero al lado: válida",
			placed: fragile,
			box:    Box{XMM: 600, YMM: 200, DXMM: 400, DYMM: 200, DZMM: 300},
			want:   true,
		},
		{name: "apilable, justo debajo de otra: válida", placed: raised, box: Box{DXMM: 400, DYMM: 300, DZMM: 500}, want: true},
		{name: "no apilable, justo debajo de otra: inválida", placed: raised, box: Box{DXMM: 400, DYMM: 300, DZMM: 500}, nonStackable: true, want: false},
		{name: "no apilable, debajo pero sin tocarla: válida", placed: raised, box: Box{DXMM: 400, DYMM: 299, DZMM: 500}, nonStackable: true, want: true},
		{name: "no apilable, al lado de la que está volada: válida", placed: raised, box: Box{XMM: 600, DXMM: 400, DYMM: 300, DZMM: 500}, nonStackable: true, want: true},
		{name: "no apilable, encima de una apilable: válida", placed: stackable, box: Box{YMM: 200, DXMM: 400, DYMM: 200, DZMM: 300}, nonStackable: true, want: true},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			p := testPacker(tt.placed)
			if got := p.valid(placedPiece{box: tt.box, stackable: !tt.nonStackable}); got != tt.want {
				t.Errorf("valid(%+v) = %v, quería %v", tt.box, got, tt.want)
			}
		})
	}
}

// TestAddPointsMatchesHandExample revisa los puntos de §7 después de colocar
// a y b: (0, 200, 0), (0, 300, 0) y (600, 300, 0), ordenados. El de enfrente
// y el del lado de cada caja quedan fuera del espacio, y (600, 0, 0) lo tapa b.
func TestAddPointsMatchesHandExample(t *testing.T) {
	p := testPacker()
	a := Box{DXMM: 600, DYMM: 200, DZMM: 500}
	b := Box{XMM: 600, DXMM: 400, DYMM: 300, DZMM: 500}

	p.placed = append(p.placed, placedPiece{box: a})
	p.addPoints(a)
	want := []Point{{YMM: 200}, {XMM: 600}}
	if !slices.Equal(p.points, want) {
		t.Errorf("después de a: puntos = %+v, quería %+v", p.points, want)
	}

	p.placed = append(p.placed, placedPiece{box: b, stackable: true})
	p.addPoints(b)
	want = []Point{{YMM: 200}, {YMM: 300}, {XMM: 600, YMM: 300}}
	if !slices.Equal(p.points, want) {
		t.Errorf("después de b: puntos = %+v, quería %+v", p.points, want)
	}
}

// TestPassPrefersNominalOverMargin revisa los puntos iniciales con margen
// (§1) y la preferencia de §2: lo que cabe dentro del tramo no rebasa, aunque
// la esquina del margen tenga z menor; lo que no cabe usa el margen.
func TestPassPrefersNominalOverMargin(t *testing.T) {
	left, right := int64(100), int64(100)
	c := Container{
		ID: "plataforma",
		Sections: []Section{{
			ID: "main", LengthMM: 1000, WidthMM: 500, HeightMM: 500,
			Overhang: &Overhang{LeftMM: &left, RightMM: &right},
		}},
		MaxPayloadKG: 1000,
	}
	in := EngineInput{
		SchemaVersion: Version,
		Container:     c,
		Items: []CargoItem{
			// ancha mide 650 de ancho: solo cabe usando el margen (500 + 200).
			{ID: "ancha", LengthMM: 400, WidthMM: 650, HeightMM: 300, WeightKG: 10, Quantity: 1, AllowedOrientations: []Orientation{OrientationLWH}},
			{ID: "normal", LengthMM: 300, WidthMM: 400, HeightMM: 300, WeightKG: 10, Quantity: 1, AllowedOrientations: []Orientation{OrientationLWH}},
		},
	}

	p := newPacker(c, c.Sections[0], nil)
	if want := []Point{{ZMM: -100}, {}}; !slices.Equal(p.points, want) {
		t.Errorf("puntos iniciales = %+v, quería la esquina del margen y la del tramo %+v", p.points, want)
	}

	plan, err := Optimize(t.Context(), in)
	if err != nil {
		t.Fatalf("Optimize regresó un error: %v", err)
	}
	if len(plan.Placements) != 2 {
		t.Fatalf("colocadas = %d, quería 2: %+v", len(plan.Placements), plan.Unplaced)
	}
	for _, pl := range plan.Placements {
		switch pl.ItemID {
		case "ancha":
			if !pl.OutOfGauge || pl.ZMM != -100 {
				t.Errorf("ancha = %+v, quería que rebasara desde z = -100", pl)
			}
		case "normal":
			// Va delante de la ancha y, gracias al punto gemelo, dentro del
			// tramo (z = 0), no en z = -100.
			if pl.OutOfGauge || pl.ZMM != 0 {
				t.Errorf("normal = %+v, quería que no rebasara (z = 0)", pl)
			}
		}
	}
}

// TestPassStopsWhenWeightRunsOut revisa el límite de peso (§5, punto 4):
// cuando el peso se acaba antes que el espacio, las unidades que no alcanzan
// quedan con WEIGHT_LIMIT_REACHED, y una más ligera todavía entra.
func TestPassStopsWhenWeightRunsOut(t *testing.T) {
	in := EngineInput{
		SchemaVersion: Version,
		Container: Container{
			ID:           "mini",
			Sections:     []Section{{ID: "main", LengthMM: 1000, WidthMM: 500, HeightMM: 500}},
			MaxPayloadKG: 250,
		},
		Items: []CargoItem{
			// Cuatro cajas de 100 kg caben de sobra en espacio, pero solo dos
			// en peso; la ligera (40 kg) entra en los 50 kg que quedan.
			{ID: "pesada", LengthMM: 200, WidthMM: 200, HeightMM: 200, WeightKG: 100, Quantity: 4},
			{ID: "ligera", LengthMM: 100, WidthMM: 100, HeightMM: 100, WeightKG: 40, Quantity: 1},
		},
	}

	plan, err := Optimize(t.Context(), in)
	if err != nil {
		t.Fatalf("Optimize regresó un error: %v", err)
	}
	want := []UnplacedItem{{ItemID: "pesada", Quantity: 2, Reason: ReasonWeightLimitReached}}
	if !slices.Equal(plan.Unplaced, want) {
		t.Errorf("no colocadas = %+v, quería %+v", plan.Unplaced, want)
	}
	if got := len(plan.Placements); got != 3 {
		t.Errorf("colocadas = %d, quería 3 (dos pesadas y la ligera)", got)
	}
}

// TestContainsPointIsHalfOpen revisa que un punto en la cara de enfrente, la
// de arriba o la derecha de una caja quede fuera: ahí puede empezar otra.
func TestContainsPointIsHalfOpen(t *testing.T) {
	b := Box{XMM: 100, YMM: 0, ZMM: 0, DXMM: 100, DYMM: 100, DZMM: 100}
	tests := []struct {
		name string
		p    Point
		want bool
	}{
		{name: "la esquina mínima es de la caja", p: Point{XMM: 100}, want: true},
		{name: "en medio", p: Point{XMM: 150, YMM: 50, ZMM: 50}, want: true},
		{name: "en la cara de enfrente (x = maxX): fuera", p: Point{XMM: 200}, want: false},
		{name: "en la cara de arriba (y = maxY): fuera", p: Point{XMM: 100, YMM: 100}, want: false},
		{name: "en la cara derecha (z = maxZ): fuera", p: Point{XMM: 100, ZMM: 100}, want: false},
		{name: "antes de la caja: fuera", p: Point{XMM: 99}, want: false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := b.containsPoint(tt.p); got != tt.want {
				t.Errorf("containsPoint(%+v) = %v, quería %v", tt.p, got, tt.want)
			}
		})
	}
}

// TestRememberingWhatDidNotFitNeverChangesThePlan compara la pasada normal con
// una que olvida noFit antes de cada unidad y busca lugar para todas: los
// planes tienen que ser idénticos.
//
// Se prueba con el orden por volumen y con las unidades revueltas. Revueltas,
// entre dos unidades de la misma pieza se colocan otras que pueden darle el
// apoyo que faltaba: ahí se nota si noFit no se borra a tiempo.
func TestRememberingWhatDidNotFitNeverChangesThePlan(t *testing.T) {
	loads := map[string]EngineInput{"sintética": syntheticInput(20, 15)}
	for _, set := range []int{1, 4, 7, 10, 15} {
		loads[fmt.Sprintf("BR%d", set)] = brInput(t, set, 1)
	}

	for name, in := range loads {
		t.Run(name, func(t *testing.T) {
			checks := make(map[string]itemCheck, len(in.Items))
			for _, it := range in.Items {
				checks[it.ID] = precheckItem(in.Container, it)
			}
			// order 0 es el orden por volumen; los demás, revueltos con una
			// semilla fija.
			for order := range 6 {
				units := expandUnits(in.Items)
				sortUnits(units, byVolume)
				if order > 0 {
					rng := rand.New(rand.NewPCG(uint64(order), 0))
					rng.Shuffle(len(units), func(i, j int) { units[i], units[j] = units[j], units[i] })
				}

				section := in.Container.Sections[0]
				constraints := activeConstraints(in, section)
				got, err := runPass(t.Context(), in.Container, section, constraints, units, checks, false)
				if err != nil {
					t.Fatal(err)
				}

				want := newPacker(in.Container, section, constraints)
				for _, u := range units {
					want.noFit = ""
					want.pack(u, checks[u.item.ID].useful, checks[u.item.ID].reason)
				}
				if !reflect.DeepEqual(got.plan, want.plan) {
					t.Errorf("orden %d: recordar cambió el plan: %d colocadas contra %d", order, len(got.plan.Placements), len(want.plan.Placements))
				}
			}
		})
	}
}
