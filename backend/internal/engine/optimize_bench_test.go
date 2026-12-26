package engine

import (
	"bufio"
	"bytes"
	"fmt"
	"math/rand/v2"
	"os"
	"path/filepath"
	"slices"
	"testing"
)

// Los benchmarks miden cuánto tarda el código. No corren con "go test": hay
// que pedirlos con -bench.
//
//	go test -run '^$' -bench Optimize -benchmem ./backend/internal/engine
//
// -run '^$' no corre ninguna prueba normal, -bench elige los benchmarks por
// nombre y -benchmem agrega la memoria.
//
// # Nota de aprendizaje: testing.B
//
// Un benchmark se llama BenchmarkAlgo y recibe un *testing.B. Lo que se mide va
// dentro de "for b.Loop()": Go repite ese ciclo hasta juntar cerca de un
// segundo y divide el tiempo entre las vueltas. Lo que está antes del ciclo
// (leer archivos, armar la entrada) no se cuenta. Loop también evita que el
// compilador borre una llamada cuyo resultado nadie usa.

// BenchmarkOptimize mide un plan completo con cargas de varios tamaños y
// formas. Con las mismas 1 000 unidades, el tiempo cambia mucho según cuántas
// son iguales, así que hay dos cargas de ese tamaño.
//
// Además del tiempo reporta la ocupación de volumen (vol%) y las unidades de
// la entrada, para no leer una mejora de tiempo que empeoró el plan.
func BenchmarkOptimize(b *testing.B) {
	loads := []struct {
		name string
		in   EngineInput
	}{
		{"chica/CS-001", fixtureInput(b, "cs-001/input.json")},
		{"mediana/BR7-009", brInput(b, 7, 9)},
		{"grande/BR1-065", brInput(b, 1, 65)}, // la de más unidades de las 1 500
		{"cabe todo/100", syntheticInput(20, 5)},
		{"sintetica/1000 de 100 tipos", syntheticInput(100, 10)},
		{"sintetica/1000 distintas", syntheticInput(1000, 1)}, // el peor caso
		// Con límites de apilado que sí rechazan lugares (P-072).
		{"apilado/BR1-065", withTopLimits(brInput(b, 1, 65))},
		{"apilado/1000 distintas", withTopLimits(syntheticInput(1000, 1))},
		// Con tres paradas; en la segunda, además, un tercio de piezas frágiles, que
		// es cuando se prueban ocho variantes.
		{"entrega/1000 distintas", withStops(syntheticInput(1000, 1), 3, false)},
		{"entrega/1000 distintas, frágiles", withStops(syntheticInput(1000, 1), 3, true)},
		// Con ejes que sí rechazan piezas (P-072).
		{"ejes/BR1-065", withAxles(brInput(b, 1, 65), 1500)},
		{"ejes/1000 distintas", withAxles(syntheticInput(1000, 1), 700)},
	}
	for _, load := range loads {
		b.Run(load.name, func(b *testing.B) {
			var plan LoadPlan
			for b.Loop() {
				var err error
				plan, err = Optimize(b.Context(), load.in)
				if err != nil {
					b.Fatal(err)
				}
			}
			// ReportMetric agrega una columna propia a la salida.
			b.ReportMetric(100*plan.Metrics.VolumeUtilization, "vol%")
			b.ReportMetric(float64(plan.Metrics.PlacedCount+plan.Metrics.UnplacedCount), "unidades")
		})
	}
}

// BenchmarkCandidates mide la función que el algoritmo llama más veces: una
// por cada punto y cada unidad (P-030). La pieza cúbica da la misma caja en
// las seis orientaciones, así que casi todo su trabajo es quitar repetidas.
func BenchmarkCandidates(b *testing.B) {
	section := Section{LengthMM: 5900, WidthMM: 2352, HeightMM: 2395}
	items := []struct {
		name string
		item CargoItem
	}{
		{"seis giros", CargoItem{ID: "a", LengthMM: 1200, WidthMM: 800, HeightMM: 600}},
		{"cubica", CargoItem{ID: "a", LengthMM: 1000, WidthMM: 1000, HeightMM: 1000}},
		{"no cabe", CargoItem{ID: "a", LengthMM: 9000, WidthMM: 9000, HeightMM: 9000}},
	}
	for _, tt := range items {
		b.Run(tt.name, func(b *testing.B) {
			for b.Loop() {
				tt.item.Candidates(Point{}, section)
			}
		})
	}
}

// brInput lee un problema BR de engine/fixtures/br/: set es el conjunto y
// problem, la línea del archivo.
//
// Go: recibe testing.TB, la interfaz que cumplen *testing.T y *testing.B; así
// la misma ayuda sirve en pruebas y en benchmarks.
func brInput(tb testing.TB, set, problem int) EngineInput {
	tb.Helper()
	file, err := os.Open(filepath.Join(fixturesDir, "..", "br", fmt.Sprintf("br%d.jsonl", set)))
	if err != nil {
		tb.Fatal(err)
	}
	defer file.Close()

	scanner := bufio.NewScanner(file)
	for line := 1; scanner.Scan(); line++ {
		if line < problem {
			continue
		}
		in, err := DecodeInput(bytes.NewReader(scanner.Bytes()))
		if err != nil {
			tb.Fatalf("BR%d, problema %d: %v", set, problem, err)
		}
		return in
	}
	tb.Fatalf("BR%d no tiene problema %d (error al leer: %v)", set, problem, scanner.Err())
	return EngineInput{}
}

// withTopLimits regresa la carga in con pesos de 1 a 18 kg y piezas que aguantan
// encima de 1 a 4 veces su peso. Una de cada cinco no aguanta nada. Usa una
// semilla fija.
func withTopLimits(in EngineInput) EngineInput {
	rng := rand.New(rand.NewPCG(7, 7))
	in.Items = slices.Clone(in.Items) // para no cambiar la carga de quien llama
	for i := range in.Items {
		it := &in.Items[i]
		it.WeightKG = 1 + rng.Int64N(18)
		it.MaxLoadOnTopKG = new(it.WeightKG * rng.Int64N(5))
	}
	return in
}

// withStops regresa la carga in con cada pieza en una de stops paradas y, si
// fragile es true, una de cada tres no apilable. Le pone una puerta del tamaño del
// tramo. Usa una semilla fija.
func withStops(in EngineInput, stops int64, fragile bool) EngineInput {
	rng := rand.New(rand.NewPCG(8, 8))
	section := in.Container.Sections[0]
	in.Container.Door = &Door{WidthMM: section.WidthMM, HeightMM: section.HeightMM}
	in.Items = slices.Clone(in.Items) // para no cambiar la carga de quien llama
	for i := range in.Items {
		in.Items[i].DeliverySequence = new(1 + rng.Int64N(stops))
		if fragile && rng.IntN(3) == 0 {
			in.Items[i].Stackable = new(false)
		}
	}
	return in
}

// withAxles regresa la carga in con pesos de 1 a 18 kg y dos apoyos que admiten
// maxLoadKG cada uno. Usa una semilla fija.
func withAxles(in EngineInput, maxLoadKG int64) EngineInput {
	rng := rand.New(rand.NewPCG(9, 9))
	in.Items = slices.Clone(in.Items) // para no cambiar la carga de quien llama
	for i := range in.Items {
		in.Items[i].WeightKG = 1 + rng.Int64N(18)
	}
	length := in.Container.Sections[0].LengthMM
	in.Container.AxleSupports = []AxleSupport{
		{ID: "front", XMM: length / 18, MaxLoadKG: maxLoadKG},
		{ID: "rear", XMM: length * 8 / 10, MaxLoadKG: maxLoadKG},
	}
	return in
}

// syntheticInput arma una carga de una caja de 53' con types tipos de pieza y
// quantity unidades de cada uno. Usa una semilla fija: siempre es la misma.
//
// Una unidad que no cabe recorre todos los puntos: es lo más lento. Si hay
// varias iguales, solo lo hace la primera (packer.noFit); con todas distintas
// (quantity 1), lo hace cada una.
func syntheticInput(types int, quantity int64) EngineInput {
	rng := rand.New(rand.NewPCG(1, 1))
	side := func() int64 { return 200 + rng.Int64N(801) } // de 200 a 1 000 mm

	items := make([]CargoItem, types)
	for i := range items {
		items[i] = CargoItem{ID: fmt.Sprintf("item-%d", i), LengthMM: side(), WidthMM: side(), HeightMM: side(), WeightKG: 1, Quantity: quantity}
	}
	return EngineInput{
		SchemaVersion: Version,
		Container: Container{
			ID:           "53dv",
			Sections:     []Section{{ID: "main", LengthMM: 16000, WidthMM: 2500, HeightMM: 2700}},
			MaxPayloadKG: 20000,
		},
		Items: items,
	}
}
