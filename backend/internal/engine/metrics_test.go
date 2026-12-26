package engine

import (
	"math"
	"path/filepath"
	"slices"
	"testing"
)

// metricsTolerance es la tolerancia con que se comparan las ocupaciones, la
// misma que usa el validador según el contrato («Metrics»).
const metricsTolerance = 0.0001

// checkMetrics compara dos Metrics: los conteos, las sumas y los ejes exactos, y las
// ocupaciones con metricsTolerance.
func checkMetrics(t *testing.T, got, want Metrics) {
	t.Helper()

	if got.PlacedCount != want.PlacedCount || got.UnplacedCount != want.UnplacedCount ||
		got.OutOfGaugeCount != want.OutOfGaugeCount || got.LoadedWeightKG != want.LoadedWeightKG ||
		got.LoadedVolumeMM3 != want.LoadedVolumeMM3 {
		t.Errorf("conteos:\n got %+v\nwant %+v", got, want)
	}
	if !slices.Equal(got.AxleLoads, want.AxleLoads) {
		t.Errorf("axleLoads = %+v, quería %+v", got.AxleLoads, want.AxleLoads)
	}
	// Go: dos float64 casi nunca se comparan con ==; se revisa que la
	// diferencia sea menor que una tolerancia. math.Abs da el valor absoluto.
	if math.Abs(got.VolumeUtilization-want.VolumeUtilization) > metricsTolerance {
		t.Errorf("volumeUtilization = %v, quería %v", got.VolumeUtilization, want.VolumeUtilization)
	}
	if math.Abs(got.WeightUtilization-want.WeightUtilization) > metricsTolerance {
		t.Errorf("weightUtilization = %v, quería %v", got.WeightUtilization, want.WeightUtilization)
	}
}

// TestComputeMetricsMatchesContractExamples calcula las métricas de cada uno
// de los 29 ejemplos de contracts/examples/ con su entrada y sus colocaciones,
// y las compara con las que trae el ejemplo. Los ejemplos se escribieron
// aparte (y los revisa packages/validator), así que sirven de comprobación
// independiente.
func TestComputeMetricsMatchesContractExamples(t *testing.T) {
	outputs := findExamples(t, "output.json")
	if len(outputs) == 0 {
		t.Fatal("no se encontró ningún ejemplo de salida")
	}

	for _, outputPath := range outputs {
		t.Run(exampleName(t, outputPath), func(t *testing.T) {
			in := decodeStrict[EngineInput](t, filepath.Join(filepath.Dir(outputPath), "input.json"))
			plan := decodeStrict[LoadPlan](t, outputPath)

			checkMetrics(t, computeMetrics(in.Container, in.Items, plan), plan.Metrics)
		})
	}
}

// TestOptimizeMetricsMatchCS001ByHand revisa las métricas de CS-001 contra un
// cálculo a mano (criterio de terminado de la sesión 1.3.4).
//
// CS-001: contenedor 20' Dry, interior 5 900 × 2 352 × 2 395 mm, carga útil
// 28 130 kg; 21 cajas de 1 180 × 1 176 × 1 197 mm y 500 kg. Caben 20 (5 a lo
// largo, 2 a lo ancho y 2 de alto) y una queda sin lugar.
//
//	volumen de una caja   1 180 × 1 176 × 1 197 =  1 661 052 960 mm³
//	volumen cargado       20 × 1 661 052 960     = 33 221 059 200 mm³
//	volumen del equipo    5 900 × 2 352 × 2 395  = 33 234 936 000 mm³
//	ocupación de volumen  33 221 059 200 / 33 234 936 000 ≈ 0,99958
//	peso cargado          20 × 500               = 10 000 kg
//	ocupación de peso     10 000 / 28 130        ≈ 0,35549
func TestOptimizeMetricsMatchCS001ByHand(t *testing.T) {
	plan, err := Optimize(t.Context(), fixtureInput(t, "cs-001/input.json"))
	if err != nil {
		t.Fatalf("Optimize regresó un error: %v", err)
	}

	checkMetrics(t, plan.Metrics, Metrics{
		PlacedCount:       20,
		UnplacedCount:     1,
		OutOfGaugeCount:   0,
		LoadedWeightKG:    10000,
		LoadedVolumeMM3:   33221059200,
		VolumeUtilization: 0.99958,
		WeightUtilization: 0.35549,
	})
}

// TestOptimizeFillsMetricsInEdgeCases revisa las métricas que entrega
// Optimize en casos armados a propósito: el ejemplo de §7, el peso que se
// acaba antes que el espacio, nada colocado y carga que rebasa. También revisa
// el motivo de las no colocadas, para que la métrica cuadre por la razón
// correcta.
func TestOptimizeFillsMetricsInEdgeCases(t *testing.T) {
	// weightFirst: ocho cajas de 200 × 200 × 200 y 100 kg en un espacio de
	// 1 000 × 500 × 500, con 250 kg de carga útil. En espacio caben todas;
	// en peso, solo dos.
	weightFirst := EngineInput{
		SchemaVersion: Version,
		Container: Container{
			ID:           "mini",
			Sections:     []Section{{ID: "main", LengthMM: 1000, WidthMM: 500, HeightMM: 500}},
			MaxPayloadKG: 250,
		},
		Items: []CargoItem{{ID: "pesada", LengthMM: 200, WidthMM: 200, HeightMM: 200, WeightKG: 100, Quantity: 8}},
	}

	// nothing: la única pieza es más alta que el equipo y no se puede acostar
	// («este lado arriba»); no se coloca nada. Sin la lista de orientaciones,
	// el motor la acostaría: 900 sobre el largo de 1 000 sí cabe.
	nothing := weightFirst
	nothing.Items = []CargoItem{{ID: "alta", LengthMM: 200, WidthMM: 200, HeightMM: 900, WeightKG: 10, Quantity: 3,
		AllowedOrientations: []Orientation{OrientationLWH, OrientationWLH}}}

	// wide: una pieza más ancha que el tramo que rebasa por los dos lados.
	// 1 000 × 700 × 500 en un tramo de 1 000 × 500 × 500 con 100 mm de margen
	// a cada lado: ocupa 350 000 000 mm³ de 250 000 000 nominales (1,4).
	side := int64(100)
	wide := EngineInput{
		SchemaVersion: Version,
		Container: Container{
			ID:           "plataforma",
			Sections:     []Section{{ID: "main", LengthMM: 1000, WidthMM: 500, HeightMM: 500, Overhang: &Overhang{LeftMM: &side, RightMM: &side}}},
			MaxPayloadKG: 1000,
		},
		Items: []CargoItem{{ID: "ancha", LengthMM: 1000, WidthMM: 700, HeightMM: 500, WeightKG: 500, Quantity: 1, AllowedOrientations: []Orientation{OrientationLWH}, Indivisible: true}},
	}

	tests := []struct {
		name string
		in   EngineInput
		want Metrics
		// unplaced son los grupos de no colocadas esperados (nil si no hay).
		unplaced []UnplacedItem
	}{
		{
			// §7: 144 000 000 de 250 000 000 mm³ (57,6 %) y 120 de 1 000 kg (12 %).
			name: "ejemplo a mano de §7",
			in:   handExampleInput(),
			want: Metrics{PlacedCount: 3, LoadedWeightKG: 120, LoadedVolumeMM3: 144000000, VolumeUtilization: 0.576, WeightUtilization: 0.12},
		},
		{
			// Dos cajas: 200 kg de 250 (0,8) y 16 000 000 de 250 000 000 mm³
			// (0,064). Las otras seis quedan con WEIGHT_LIMIT_REACHED.
			name:     "el peso se acaba antes que el espacio",
			in:       weightFirst,
			want:     Metrics{PlacedCount: 2, UnplacedCount: 6, LoadedWeightKG: 200, LoadedVolumeMM3: 16000000, VolumeUtilization: 0.064, WeightUtilization: 0.8},
			unplaced: []UnplacedItem{{ItemID: "pesada", Quantity: 6, Reason: ReasonWeightLimitReached}},
		},
		{
			name:     "nada colocado: todo en cero",
			in:       nothing,
			want:     Metrics{UnplacedCount: 3},
			unplaced: []UnplacedItem{{ItemID: "alta", Quantity: 3, Reason: ReasonExceedsDimensions}},
		},
		{
			name: "carga que rebasa: volumeUtilization pasa de 1",
			in:   wide,
			want: Metrics{PlacedCount: 1, OutOfGaugeCount: 1, LoadedWeightKG: 500, LoadedVolumeMM3: 350000000, VolumeUtilization: 1.4, WeightUtilization: 0.5},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			plan, err := Optimize(t.Context(), tt.in)
			if err != nil {
				t.Fatalf("Optimize regresó un error: %v", err)
			}
			checkMetrics(t, plan.Metrics, tt.want)
			// slices.Equal trata nil y vacío como iguales.
			if !slices.Equal(plan.Unplaced, tt.unplaced) {
				t.Errorf("no colocadas = %+v, quería %+v", plan.Unplaced, tt.unplaced)
			}
		})
	}
}

// TestFractionNeverReturnsNaNOrInf revisa que fraction regrese 0 cuando el
// denominador no es positivo: una división de float64 entre 0 daría +Inf o
// NaN, que encoding/json no puede escribir.
func TestFractionNeverReturnsNaNOrInf(t *testing.T) {
	tests := []struct {
		name        string
		part, whole int64
		want        float64
	}{
		{name: "división normal", part: 10000, whole: 28130, want: 10000.0 / 28130.0},
		{name: "parte en cero", part: 0, whole: 100, want: 0},
		{name: "denominador en cero", part: 5, whole: 0, want: 0},
		{name: "cero entre cero", part: 0, whole: 0, want: 0},
		{name: "denominador negativo", part: 5, whole: -1, want: 0},
	}
	// Aquí sí se compara con ==. Una división de float64 da el cociente
	// exacto redondeado una vez, y la constante 10000.0 / 28130.0 también (Go
	// la calcula exacta al compilar y la redondea una vez): las dos llegan al
	// mismo float64, bit por bit. La tolerancia hace falta cuando se llega al
	// número por otro camino (otro orden de sumas, un valor escrito a mano).
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := fraction(tt.part, tt.whole)
			if math.IsNaN(got) || math.IsInf(got, 0) {
				t.Fatalf("fraction(%d, %d) = %v", tt.part, tt.whole, got)
			}
			if got != tt.want {
				t.Errorf("fraction(%d, %d) = %v, quería %v", tt.part, tt.whole, got, tt.want)
			}
		})
	}
}
