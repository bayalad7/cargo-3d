package engine

import (
	"bytes"
	"cmp"
	"math"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

// TestOptimizeMatchesCaseFixtures corre Optimize con cada fixture de
// engine/fixtures/casos/ y revisa dos cosas:
//
//  1. que el plan dé lo que dice su .expect.json: unidades colocadas, unidades
//     que rebasan, peso cargado y no colocadas con su motivo (sin importar el
//     orden de los grupos);
//  2. que el plan sea físicamente posible (checkPlanPhysics), con revisiones
//     escritas aparte, sin usar el código del algoritmo.
//
// Corre los 45 fixtures, no solo los de fase 1: en la sesión 1.3.1 se comprobó
// que los de fases posteriores también dan su resultado esperado. Las reglas
// de texto que ya se cumplen y no se ven en los números (CS-021 a CS-024 y CS-029) se
// revisan en checkCaseRules; las demás esperan a la sesión que dice su "from".
func TestOptimizeMatchesCaseFixtures(t *testing.T) {
	inputs, err := filepath.Glob(filepath.Join(fixturesDir, "cs-*", "input*.json"))
	if err != nil {
		t.Fatalf("no se pudieron listar los fixtures: %v", err)
	}

	count := 0
	for _, inputPath := range inputs {
		if strings.HasSuffix(inputPath, ".expect.json") {
			continue
		}
		count++

		name, err := filepath.Rel(fixturesDir, inputPath)
		if err != nil {
			t.Fatalf("ruta inesperada %s: %v", inputPath, err)
		}

		t.Run(filepath.ToSlash(name), func(t *testing.T) {
			in, err := DecodeInput(bytes.NewReader(readFile(t, inputPath)))
			if err != nil {
				t.Fatalf("el fixture no pasa la validación:\n%v", err)
			}
			exp := decodeStrict[caseExpectation](t, strings.TrimSuffix(inputPath, ".json")+".expect.json")

			plan, err := Optimize(t.Context(), in)
			if err != nil {
				t.Fatalf("Optimize regresó un error: %v", err)
			}

			checkPlanPhysics(t, in, plan)
			checkPlanMatchesExpectation(t, in, plan, exp)
			checkCaseRules(t, exp.Case, plan)
		})
	}

	// Si la ruta estuviera mal, el ciclo no correría y la prueba pasaría sin
	// revisar nada.
	if count == 0 {
		t.Fatalf("no se encontró ningún fixture en %s", fixturesDir)
	}
}

// checkPlanMatchesExpectation compara el plan con la sección expected del
// .expect.json.
func checkPlanMatchesExpectation(t *testing.T, in EngineInput, plan LoadPlan, exp caseExpectation) {
	t.Helper()

	// weightOf da el peso de una unidad de cada pieza, por id.
	weightOf := make(map[string]int64, len(in.Items))
	for _, it := range in.Items {
		weightOf[it.ID] = it.WeightKG
	}

	// volume suma dx·dy·dz con los campos de cada colocación, sin
	// Placement.Volume, para que la cuenta no dependa del código que revisa.
	var outOfGauge, loaded, volume int64
	for _, pl := range plan.Placements {
		if pl.OutOfGauge {
			outOfGauge++
		}
		loaded += weightOf[pl.ItemID]
		volume += pl.DXMM * pl.DYMM * pl.DZMM
	}

	if got := int64(len(plan.Placements)); got != exp.Expected.PlacedCount {
		t.Errorf("colocadas = %d, el caso espera %d", got, exp.Expected.PlacedCount)
	}
	if outOfGauge != exp.Expected.OutOfGaugeCount {
		t.Errorf("sobredimensionadas = %d, el caso espera %d", outOfGauge, exp.Expected.OutOfGaugeCount)
	}
	if loaded != exp.Expected.LoadedWeightKG {
		t.Errorf("peso cargado = %d kg, el caso espera %d", loaded, exp.Expected.LoadedWeightKG)
	}

	// Las métricas del plan tienen que decir lo mismo que el .expect.json y
	// que las cuentas de arriba, hechas aparte de computeMetrics.
	var unplacedUnits int64
	for _, u := range exp.Expected.Unplaced {
		unplacedUnits += u.Quantity
	}
	m := plan.Metrics
	if m.PlacedCount != exp.Expected.PlacedCount || m.OutOfGaugeCount != exp.Expected.OutOfGaugeCount ||
		m.LoadedWeightKG != exp.Expected.LoadedWeightKG || m.UnplacedCount != unplacedUnits ||
		m.LoadedVolumeMM3 != volume {
		t.Errorf("métricas %+v no cuadran con el caso (colocadas %d, sobredimensionadas %d, peso %d, no colocadas %d, volumen %d)",
			m, exp.Expected.PlacedCount, exp.Expected.OutOfGaugeCount, exp.Expected.LoadedWeightKG, unplacedUnits, volume)
	}
	// Las ocupaciones se comparan con la tolerancia del contrato: la cuenta de
	// aquí es otra forma de llegar al mismo número, no la misma operación.
	// El volumen va entre el volumen NOMINAL (Container.Volume): en los casos
	// con overhang, volumeUtilization puede pasar de 1.
	if want := float64(loaded) / float64(in.Container.MaxPayloadKG); math.Abs(m.WeightUtilization-want) > metricsTolerance {
		t.Errorf("weightUtilization = %v, quería %v", m.WeightUtilization, want)
	}
	if want := float64(volume) / float64(in.Container.Volume()); math.Abs(m.VolumeUtilization-want) > metricsTolerance {
		t.Errorf("volumeUtilization = %v, quería %v", m.VolumeUtilization, want)
	}

	// Los grupos de no colocadas se comparan sin importar su orden: se ordenan
	// las dos listas por pieza y motivo. Se ordenan copias para no cambiar el
	// plan ni la expectativa.
	byItemAndReason := func(a, b UnplacedItem) int {
		return cmp.Or(cmp.Compare(a.ItemID, b.ItemID), cmp.Compare(a.Reason, b.Reason))
	}
	got := slices.Clone(plan.Unplaced)
	want := slices.Clone(exp.Expected.Unplaced)
	slices.SortFunc(got, byItemAndReason)
	slices.SortFunc(want, byItemAndReason)
	// slices.Equal trata nil y vacío como iguales: el caso sin no colocadas
	// puede venir como [] y el plan también.
	if !slices.Equal(got, want) {
		t.Errorf("no colocadas = %+v, el caso espera %+v", got, want)
	}
}

// checkCaseRules revisa las reglas de texto de los casos que el motor debe
// cumplir.
func checkCaseRules(t *testing.T, caseID string, plan LoadPlan) {
	t.Helper()

	// CS-021: «Ninguna tarima queda encima de una pantalla».
	if caseID == "CS-021" {
		for _, screen := range plan.Placements {
			for _, above := range plan.Placements {
				if screen.ItemID == "pantalla" && above.Box().Contact(screen.Box()) > 0 {
					t.Errorf("CS-021: %s #%d quedó encima de la pantalla #%d", above.ItemID, above.Instance, screen.Instance)
				}
			}
		}
	}

	// CS-022: «Las de Colima junto a la puerta y las de León al fondo». Que
	// ninguna estorbe a otra lo revisa checkPlanPhysics.
	if caseID == "CS-022" {
		// Suma de x de las ocho tarimas de cada destino: con la misma cantidad,
		// comparar sumas es comparar promedios.
		sum := make(map[string]int64)
		for _, pl := range plan.Placements {
			sum[pl.ItemID] += pl.XMM
		}
		if !(sum["leon"] < sum["guadalajara"] && sum["guadalajara"] < sum["colima"]) {
			t.Errorf("CS-022: del fondo a la puerta deben ir León, Guadalajara y Colima; suma de x = %v", sum)
		}
	}

	// CS-023: «Los tres rollos se recorren juntos 2 704 mm hacia la puerta». La
	// cuenta a mano está en TestAxlesMatchCS023ByHand.
	if caseID == "CS-023" {
		for i, pl := range plan.Placements {
			if want := 2704 + 1500*int64(i); pl.XMM != want {
				t.Errorf("CS-023: el rollo #%d quedó en x = %d, quería %d", pl.Instance, pl.XMM, want)
			}
		}
	}

	// CS-029: «La prensa queda en el tramo bajo y las cuatro cajas en el alto». Que
	// ninguna cruce el escalón lo revisa checkPlanPhysics.
	if caseID == "CS-029" {
		want := map[string]string{"prensa": "bajo", "caja": "alto"}
		for _, pl := range plan.Placements {
			// El fixture de un solo tramo, «main», no tiene escalón.
			if pl.SectionID != "main" && pl.SectionID != want[pl.ItemID] {
				t.Errorf("CS-029: %s #%d quedó en el tramo %s", pl.ItemID, pl.Instance, pl.SectionID)
			}
		}
	}

	// CS-024: «El refrigerador queda acostado: su alto de 2450 no va sobre y».
	if caseID == "CS-024" {
		for _, pl := range plan.Placements {
			if pl.ItemID == "refrigerador" && pl.DYMM == 2450 {
				t.Errorf("CS-024: el refrigerador #%d quedó parado (dy = 2450)", pl.Instance)
			}
		}
	}
}

// checkPlanPhysics revisa que el plan sea físicamente posible, sin usar el
// código del algoritmo (packer): si el algoritmo tiene un error, estas
// revisiones no lo comparten.
//
//   - cada colocación es de una pieza de la entrada, con una orientación
//     permitida, sus medidas corresponden a esa orientación y pasa por la
//     puerta;
//   - queda completa dentro de su tramo, o de su margen si es indivisible y no cabe sin él;
//     con los márgenes iguales, centrada; y outOfGauge es true solo si rebasa;
//   - ningún par de cajas se encima;
//   - lo que no va en el piso tiene apoyada la parte mínima de su base, y nada
//     queda encima de una pieza no apilable;
//   - ninguna pieza carga encima más de su maxLoadOnTopKg;
//   - cada pieza puede salir en su parada sin mover la carga de las siguientes;
//   - el peso cargado no pasa de maxPayloadKg, y ningún apoyo del equipo, de su
//     carga máxima;
//   - cada unidad aparece exactamente una vez (checkAccounting).
func checkPlanPhysics(t *testing.T, in EngineInput, plan LoadPlan) {
	t.Helper()

	items := make(map[string]CargoItem, len(in.Items))
	for _, it := range in.Items {
		items[it.ID] = it
	}
	door := in.Container.Door

	// El 70 se escribe aquí otra vez, en lugar de usar el valor del motor: si
	// alguien lo cambia sin querer, esta revisión lo nota.
	minSupportPercent := int64(70)
	if in.MinSupportPercent != nil {
		minSupportPercent = *in.MinSupportPercent
	}

	var loaded int64
	for i, pl := range plan.Placements {
		it, ok := items[pl.ItemID]
		if !ok {
			t.Errorf("colocación %d: la pieza %q no está en la entrada", i, pl.ItemID)
			continue
		}
		loaded += it.WeightKG

		if !slices.Contains(it.Orientations(), pl.Orientation) {
			t.Errorf("%s#%d: orientación %s no permitida", pl.ItemID, pl.Instance, pl.Orientation)
		}
		d, ok := it.RotatedDimensions(pl.Orientation)
		if !ok {
			t.Errorf("%s#%d: orientación desconocida %q", pl.ItemID, pl.Instance, pl.Orientation)
		} else if d != pl.Dimensions() {
			t.Errorf("%s#%d: medidas %+v no corresponden a %s (%+v)", pl.ItemID, pl.Instance, pl.Dimensions(), pl.Orientation, d)
		}
		if door != nil && (pl.DZMM > door.WidthMM || pl.DYMM > door.HeightMM) {
			t.Errorf("%s#%d: no pasa por la puerta", pl.ItemID, pl.Instance)
		}
		// Todo lo que sigue se revisa con SU tramo: así, una pieza que cruza el
		// escalón se sale del suyo.
		n := slices.IndexFunc(in.Container.Sections, func(s Section) bool { return s.ID == pl.SectionID })
		if n < 0 {
			t.Errorf("%s#%d: el tramo %q no existe", pl.ItemID, pl.Instance, pl.SectionID)
			continue
		}
		section := in.Container.Sections[n]

		box := pl.Box()
		// El margen se vuelve a escribir aquí, sin usar spaceFor ni centeredZ: si
		// una de las dos se equivoca, esta revisión lo nota.
		var top, left, right int64
		if it.Indivisible {
			if m := section.Margin(); pl.DZMM > section.WidthMM {
				left, right = m.LeftMM, m.RightMM
			}
			if pl.DYMM > section.HeightMM {
				top = section.Margin().TopMM
			}
		}
		if pl.XMM < section.XMM || pl.XMM+pl.DXMM > section.XMM+section.LengthMM ||
			pl.YMM < section.YMM || pl.YMM+pl.DYMM > section.YMM+section.HeightMM+top ||
			pl.ZMM < section.ZMM-left || pl.ZMM+pl.DZMM > section.ZMM+section.WidthMM+right {
			t.Errorf("%s#%d: se sale del tramo o usa un margen que no le toca: %+v", pl.ItemID, pl.Instance, box)
		}
		// Con los dos márgenes iguales, lo que rebasa a los lados queda centrado.
		overLeft, overRight := section.ZMM-pl.ZMM, pl.ZMM+pl.DZMM-section.ZMM-section.WidthMM
		if left == right && left > 0 && overRight-overLeft != (overLeft+overRight)%2 {
			t.Errorf("%s#%d: rebasa %d mm por la izquierda y %d por la derecha; debía quedar centrada",
				pl.ItemID, pl.Instance, overLeft, overRight)
		}
		if rebasa := !box.ContainedIn(section.Box()); pl.OutOfGauge != rebasa {
			t.Errorf("%s#%d: outOfGauge = %v, pero rebasa = %v", pl.ItemID, pl.Instance, pl.OutOfGauge, rebasa)
		}

		// Se compara cada par una sola vez (j > i).
		var support int64
		for j, other := range plan.Placements {
			if j > i && box.Intersects(other.Box()) {
				t.Errorf("%s#%d y %s#%d se enciman", pl.ItemID, pl.Instance, other.ItemID, other.Instance)
			}
			if area := box.Contact(other.Box()); area > 0 {
				support += area
				if !items[other.ItemID].IsStackable() {
					t.Errorf("%s#%d está encima de %s#%d, que no es apilable", pl.ItemID, pl.Instance, other.ItemID, other.Instance)
				}
			}
		}
		if base := box.DXMM * box.DZMM; box.YMM > section.YMM && support*100 < minSupportPercent*base {
			t.Errorf("%s#%d está en y = %d y solo apoya %d de los %d mm² de su base; se pide %d %%",
				pl.ItemID, pl.Instance, box.YMM, support, base, minSupportPercent)
		}
	}

	// El límite se lee directo de la entrada, sin maxOnTopKG.
	pieces := make([]placedPiece, len(plan.Placements))
	for i, pl := range plan.Placements {
		pieces[i] = placedPiece{box: pl.Box(), weightKG: items[pl.ItemID].WeightKG, stop: noStop}
		if stop := items[pl.ItemID].DeliverySequence; stop != nil {
			pieces[i].stop = *stop
		}
	}
	for i, pl := range plan.Placements {
		if isTrapped(pieces, i, door != nil) {
			t.Errorf("%s#%d no puede salir en su parada", pl.ItemID, pl.Instance)
		}
	}
	for i, grams := range topLoads(pieces) {
		pl := plan.Placements[i]
		if limit := items[pl.ItemID].MaxLoadOnTopKG; limit != nil && grams > 1000**limit {
			t.Errorf("%s#%d carga %d g encima y aguanta %d kg", pl.ItemID, pl.Instance, grams, *limit)
		}
	}

	if loaded > in.Container.MaxPayloadKG {
		t.Errorf("peso cargado %d kg pasa de maxPayloadKg %d", loaded, in.Container.MaxPayloadKG)
	}
	for i, support := range in.Container.AxleSupports {
		// Palancas alrededor del OTRO apoyo: así ninguno se calcula restando.
		other := in.Container.AxleSupports[1-i]
		var torque int64
		for _, pl := range plan.Placements {
			torque += items[pl.ItemID].WeightKG * (2*pl.XMM + pl.DXMM - 2*other.XMM)
		}
		load := float64(torque) / float64(2*(support.XMM-other.XMM))
		if load > float64(support.MaxLoadKG) {
			t.Errorf("el apoyo %s carga %.3f kg y admite %d", support.ID, load, support.MaxLoadKG)
		}
		if got := plan.Metrics.AxleLoads[i].LoadKG; math.Abs(float64(got)-load) > 0.5 {
			t.Errorf("axleLoads dice %d kg en %s y son %.3f", got, support.ID, load)
		}
	}
	if err := checkAccounting(in.Items, plan); err != nil {
		t.Errorf("las cuentas no cuadran: %v", err)
	}
}
