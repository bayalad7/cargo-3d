package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"testing"

	"github.com/bayalad7/cargo-3d/backend/internal/engine"
)

// repoRoot es la raíz del repo, relativa a esta carpeta: go test corre cada
// paquete dentro de su propia carpeta.
var repoRoot = filepath.Join("..", "..", "..")

// TestBRFixturesMatchTheOriginalSets revisa los fixtures BR convertidos: 100
// problemas por conjunto, entrada válida, el contenedor y el número de tipos
// de caja que publican los artículos, y una carga que casi llena el contenedor
// (así se generaron; una medida mal convertida se notaría aquí).
func TestBRFixturesMatchTheOriginalSets(t *testing.T) {
	tests := []struct {
		file  string
		types int // tipos de caja por problema
	}{
		{"br1", 3}, {"br2", 5}, {"br3", 8}, {"br4", 10}, {"br5", 12},
		{"br6", 15}, {"br7", 20}, {"br8", 30}, {"br9", 40}, {"br10", 50},
		{"br11", 60}, {"br12", 70}, {"br13", 80}, {"br14", 90}, {"br15", 100},
	}
	for _, tt := range tests {
		t.Run(tt.file, func(t *testing.T) {
			path := filepath.Join(repoRoot, "engine", "fixtures", "br", tt.file+".jsonl")
			cases, err := readCases(repoRoot, path, true)
			if err != nil {
				t.Fatal(err)
			}
			if len(cases) != 100 {
				t.Fatalf("tiene %d problemas; se esperaban 100", len(cases))
			}
			for _, c := range cases {
				in, err := engine.DecodeInput(bytes.NewReader(c.data))
				if err != nil {
					t.Fatalf("%s:%d no es una entrada válida: %v", c.file, c.line, err)
				}
				if len(in.Items) != tt.types {
					t.Errorf("%s:%d tiene %d tipos de caja; se esperaban %d", c.file, c.line, len(in.Items), tt.types)
				}
				section := in.Container.Sections[0]
				if section.LengthMM != 5870 || section.WidthMM != 2330 || section.HeightMM != 2200 {
					t.Errorf("%s:%d no usa el contenedor de 5870 × 2330 × 2200: %+v", c.file, c.line, section)
				}
				var cargo int64
				for _, item := range in.Items {
					cargo += item.Volume() * item.Quantity
				}
				fill := float64(cargo) / float64(section.LengthMM*section.WidthMM*section.HeightMM)
				if fill < 0.97 || fill > 1 {
					t.Errorf("%s:%d: la carga es %.3f del contenedor; se esperaba de 0.97 a 1", c.file, c.line, fill)
				}
			}
		})
	}
}

// TestBRFixtureMatchesOriginalProblem compara el problema 1 de BR1 con el
// original, copiado a mano de docs/datos/br/br1.txt:
//
//	1 108 0 76 0 30 1 40   solo el alto puede quedar en vertical
//	2 110 0 43 1 25 1 33   el ancho y el alto
//	3 92 1 81 1 55 1 39    las tres medidas
//
// La prueba de arriba no nota si la conversión intercambia dos medidas o se
// equivoca de giros: el volumen es el mismo. Los tres renglones cubren los
// tres casos de indicadores que hay en las BR.
func TestBRFixtureMatchesOriginalProblem(t *testing.T) {
	cases, err := readCases(repoRoot, filepath.Join(repoRoot, "engine", "fixtures", "br", "br1.jsonl"), true)
	if err != nil {
		t.Fatal(err)
	}
	in, err := engine.DecodeInput(bytes.NewReader(cases[0].data))
	if err != nil {
		t.Fatal(err)
	}

	want := []engine.CargoItem{
		{ID: "box-1", LengthMM: 1080, WidthMM: 760, HeightMM: 300, WeightKG: 1, Quantity: 40,
			AllowedOrientations: []engine.Orientation{"LWH", "WLH"}},
		{ID: "box-2", LengthMM: 1100, WidthMM: 430, HeightMM: 250, WeightKG: 1, Quantity: 33,
			AllowedOrientations: []engine.Orientation{"LWH", "WLH", "LHW", "HLW"}},
		{ID: "box-3", LengthMM: 920, WidthMM: 810, HeightMM: 550, WeightKG: 1, Quantity: 39},
	}
	if !reflect.DeepEqual(in.Items, want) {
		t.Errorf("piezas del problema 1 de BR1:\n%+v\nse esperaban:\n%+v", in.Items, want)
	}
}

// TestRandomInputIsRepeatable: la misma semilla y el mismo número dan la misma
// entrada; otra semilla u otro número, una distinta.
func TestRandomInputIsRepeatable(t *testing.T) {
	first := randomInput(1, 7)
	// reflect.DeepEqual compara también lo que hay detrás de los punteros y
	// los slices; EngineInput tiene slices y no se puede comparar con ==.
	if !reflect.DeepEqual(first, randomInput(1, 7)) {
		t.Error("la misma semilla dio dos entradas distintas")
	}
	// Los ids llevan el número, así que se comparan las piezas, no la entrada.
	if reflect.DeepEqual(first.Items, randomInput(2, 7).Items) {
		t.Error("dos semillas dieron las mismas piezas")
	}
	if reflect.DeepEqual(first.Items, randomInput(1, 8).Items) {
		t.Error("dos números dieron las mismas piezas")
	}
}

// changesWithout dice si el plan de in sería otro sin una regla, que clearRule
// borra de cada pieza: es decir, si en esa entrada la regla sirvió de algo.
func changesWithout(t *testing.T, in engine.EngineInput, plan engine.LoadPlan, clearRule func(*engine.CargoItem)) bool {
	t.Helper()
	in.Items = slices.Clone(in.Items)
	for i := range in.Items {
		clearRule(&in.Items[i])
	}
	free, err := engine.Optimize(t.Context(), in)
	if err != nil {
		t.Fatal(err)
	}
	return !slices.Equal(free.Placements, plan.Placements)
}

// TestRandomBankCoversTheHardSituations: las primeras 500 entradas de "pnpm
// bank" (bastan para contar, y la prueba es rápida) son válidas y sus planes
// pasan por todo lo que el banco dice probar. Si alguien cambia un rango y las
// piezas no apilables dejan de salir, el banco seguiría en verde sin revisar
// nada de eso.
func TestRandomBankCoversTheHardSituations(t *testing.T) {
	counts := map[string]int{
		"equipo con puerta": 0, "equipo con margen": 0, "tramo fuera del origen": 0,
		"pieza no apilable colocada": 0, "pieza con giros limitados": 0,
		"pieza sobre otra": 0, "pieza sobredimensionada": 0,
		"apoyo mínimo indicado": 0, "pieza que vuela sobre su apoyo": 0,
		"pieza con límite de peso encima, cargando algo": 0, "el límite de peso encima cambia el plan": 0,
		"las paradas cambian el plan": 0, "las paradas cambian el plan, sin puerta": 0,
		"ser indivisible cambia el plan": 0, "indivisible que cabe, sin lugar en un equipo con margen": 0,
		string(engine.ReasonExceedsDimensions): 0, string(engine.ReasonExceedsDoor): 0,
		string(engine.ReasonExceedsMaxWeight): 0, string(engine.ReasonWeightLimitReached): 0,
		string(engine.ReasonNoSpaceAvailable): 0, string(engine.ReasonDeliveryOrderBlocked): 0,
		string(engine.ReasonAxleLimitExceeded): 0, "los ejes recorren la carga": 0,
		"equipo con dos tramos": 0, "equipo con tres tramos": 0, "tramos de atrás hacia adelante": 0,
		"carga en varios tramos": 0, "pieza sobre otra, fuera del primer tramo": 0,
		"los ejes recorren distinto cada tramo": 0,
	}
	for n := 1; n <= 500; n++ {
		in := randomInput(1, n)
		plan, err := engine.Optimize(t.Context(), in) // Optimize valida la entrada
		if err != nil {
			t.Fatalf("entrada %d: %v", n, err)
		}

		if in.MinSupportPercent != nil {
			counts["apoyo mínimo indicado"]++
		}
		section := in.Container.Sections[0]
		if in.Container.Door != nil {
			counts["equipo con puerta"]++
		}
		if section.Overhang != nil {
			counts["equipo con margen"]++
		}
		if section.XMM > 0 {
			counts["tramo fuera del origen"]++
		}
		switch sections := in.Container.Sections; len(sections) {
		case 2:
			counts["equipo con dos tramos"]++
		case 3:
			counts["equipo con tres tramos"]++
		}
		if n := len(in.Container.Sections); in.Container.Sections[n-1].XMM < section.XMM {
			counts["tramos de atrás hacia adelante"]++
		}
		// Por tramo, dónde empieza su primera pieza, contando desde donde empieza él.
		// Sin recorrer es 0: el algoritmo siempre empieza pegado al frente.
		sectionOf := make(map[string]engine.Section, len(in.Container.Sections))
		for _, s := range in.Container.Sections {
			sectionOf[s.ID] = s
		}
		shifts := make(map[string]int64)
		for _, p := range plan.Placements {
			x := p.XMM - sectionOf[p.SectionID].XMM
			if first, ok := shifts[p.SectionID]; !ok || x < first {
				shifts[p.SectionID] = x
			}
		}
		if len(shifts) > 1 {
			counts["carga en varios tramos"]++
		}
		var moved, different bool
		for _, shift := range shifts {
			moved = moved || shift > 0
			for _, other := range shifts {
				different = different || shift != other
			}
		}
		if moved {
			counts["los ejes recorren la carga"]++
		}
		if different {
			counts["los ejes recorren distinto cada tramo"]++
		}
		stackable := make(map[string]bool, len(in.Items))
		limited := make(map[string]bool, len(in.Items))
		for _, item := range in.Items {
			stackable[item.ID] = item.IsStackable()
			limited[item.ID] = item.MaxLoadOnTopKG != nil
			if item.AllowedOrientations != nil {
				counts["pieza con giros limitados"]++
			}
		}
		for _, p := range plan.Placements {
			if !stackable[p.ItemID] {
				counts["pieza no apilable colocada"]++
			}
			if own := sectionOf[p.SectionID]; p.YMM > own.YMM {
				counts["pieza sobre otra"]++
				if own.ID != section.ID {
					counts["pieza sobre otra, fuera del primer tramo"]++
				}
				var supported int64
				for _, below := range plan.Placements {
					supported += p.Box().Contact(below.Box())
				}
				if supported < p.DXMM*p.DZMM {
					counts["pieza que vuela sobre su apoyo"]++
				}
			}
			if limited[p.ItemID] && slices.ContainsFunc(plan.Placements, func(above engine.Placement) bool {
				return above.Box().Contact(p.Box()) > 0
			}) {
				counts["pieza con límite de peso encima, cargando algo"]++
			}
			if p.OutOfGauge {
				counts["pieza sobredimensionada"]++
			}
		}
		if changesWithout(t, in, plan, func(it *engine.CargoItem) { it.MaxLoadOnTopKG = nil }) {
			counts["el límite de peso encima cambia el plan"]++
		}
		if changesWithout(t, in, plan, func(it *engine.CargoItem) { it.DeliverySequence = nil }) {
			counts["las paradas cambian el plan"]++
			if in.Container.Door == nil {
				counts["las paradas cambian el plan, sin puerta"]++
			}
		}
		if changesWithout(t, in, plan, func(it *engine.CargoItem) { it.Indivisible = false }) {
			counts["ser indivisible cambia el plan"]++
		}
		// La que tentaría al motor a usar el margen para que quepa una más.
		if section.Overhang != nil && slices.ContainsFunc(plan.Unplaced, func(u engine.UnplacedItem) bool {
			return u.Reason == engine.ReasonNoSpaceAvailable && slices.ContainsFunc(in.Items, func(it engine.CargoItem) bool {
				return it.ID == u.ItemID && it.Indivisible
			})
		}) {
			counts["indivisible que cabe, sin lugar en un equipo con margen"]++
		}
		for _, u := range plan.Unplaced {
			counts[string(u.Reason)]++
		}
	}
	for situation, count := range counts {
		// 10 de 500 es poco pero no casualidad.
		if count < 10 {
			t.Errorf("%s: aparece %d veces; se esperaban al menos 10", situation, count)
		}
	}
	t.Log(counts) // se ve con go test -v
}

// smallBank crea en una carpeta temporal un banco con una entrada por grupo y
// regresa su raíz. br es el contenido de br1.jsonl.
func smallBank(t *testing.T, br string) string {
	t.Helper()
	root := t.TempDir() // se borra sola al terminar la prueba
	files := map[string]string{
		"engine/fixtures/casos/cs-001/input.json":        smallInput,
		"engine/fixtures/casos/cs-001/input.expect.json": "{}", // no es una entrada
		"engine/fixtures/br/br1.jsonl":                   br,
	}
	for name, content := range files {
		path := filepath.Join(root, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return root
}

// smallInput es una entrada correcta mínima, en una línea.
const smallInput = `{"schemaVersion":"` + engine.Version + `","container":{"id":"c","sections":[{"id":"main","xMm":0,"yMm":0,"zMm":0,"lengthMm":1000,"widthMm":1000,"heightMm":1000}],"maxPayloadKg":100},"items":[{"id":"box","lengthMm":500,"widthMm":500,"heightMm":500,"weightKg":1,"quantity":2}]}`

// TestRunWritesOnePlanPerInput: cada entrada deja un plan que dice de qué
// archivo y línea salió.
func TestRunWritesOnePlanPerInput(t *testing.T) {
	root := smallBank(t, smallInput+"\n"+smallInput+"\n")
	var out bytes.Buffer
	if err := run(options{root: root, random: 2, seed: 1}, &out); err != nil {
		t.Fatal(err)
	}

	lines, err := readCases(root, filepath.Join(root, outputDir, "plans.jsonl"), true)
	if err != nil {
		t.Fatal(err)
	}
	type origin struct {
		File string `json:"file"`
		Line int    `json:"line"`
	}
	var got []origin
	for _, line := range lines {
		var o origin
		if err := json.Unmarshal(line.data, &o); err != nil {
			t.Fatal(err)
		}
		got = append(got, o)
	}
	want := []origin{
		{"engine/fixtures/casos/cs-001/input.json", 1},
		{"engine/fixtures/br/br1.jsonl", 1},
		{"engine/fixtures/br/br1.jsonl", 2},
		{"build/bank/random.jsonl", 1},
		{"build/bank/random.jsonl", 2},
	}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("planes de %v\nse esperaban %v", got, want)
	}
}

// TestRunReportsEveryBadInput: una entrada mala detiene el banco, el error
// dice el archivo y la línea de todas las que fallaron, y los planes y el
// reporte de una corrida anterior se borran para que nadie los tome por nuevos.
func TestRunReportsEveryBadInput(t *testing.T) {
	bad := strings.Replace(smallInput, `"quantity":2`, `"quantity":0`, 1)
	root := smallBank(t, bad+"\n"+smallInput+"\n"+bad+"\n")
	plansPath := filepath.Join(root, outputDir, "plans.jsonl")
	if err := os.MkdirAll(filepath.Dir(plansPath), 0o755); err != nil {
		t.Fatal(err)
	}
	stale := []string{plansPath, filepath.Join(root, outputDir, reportFile), filepath.Join(root, outputDir, instancesFile)}
	for _, path := range stale {
		if err := os.WriteFile(path, []byte("de la corrida anterior"), 0o644); err != nil {
			t.Fatal(err)
		}
	}

	err := run(options{root: root, random: 1, seed: 1}, &bytes.Buffer{})
	if !errors.Is(err, engine.ErrOutOfRange) {
		t.Fatalf("error %v; se esperaba ErrOutOfRange", err)
	}
	for _, place := range []string{"br1.jsonl:1:", "br1.jsonl:3:"} {
		if !strings.Contains(err.Error(), place) {
			t.Errorf("el error no menciona %s:\n%v", place, err)
		}
	}
	for _, path := range stale {
		if _, err := os.Stat(path); !errors.Is(err, fs.ErrNotExist) {
			t.Errorf("quedó %s aunque el banco falló (Stat regresó %v)", filepath.Base(path), err)
		}
	}
}

// TestSummarizeShowsOnlyTheFirstFailures: hasta el límite se muestran todos los
// errores; después, los primeros y cuántos faltan.
func TestSummarizeShowsOnlyTheFirstFailures(t *testing.T) {
	tests := []struct {
		name     string
		failures int
		lines    int
		last     string
	}{
		{"uno", 1, 1, "error 1"},
		{"justo el límite", maxShownFailures, maxShownFailures, "error 20"},
		{"uno más que el límite", maxShownFailures + 1, maxShownFailures + 1, "… y 1 entradas más con error"},
		{"todas", 9536, maxShownFailures + 1, "… y 9516 entradas más con error"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			var failures []error
			for i := range tt.failures {
				failures = append(failures, fmt.Errorf("error %d", i+1))
			}
			lines := strings.Split(summarize(failures).Error(), "\n")
			if len(lines) != tt.lines || lines[len(lines)-1] != tt.last {
				t.Errorf("%d renglones y el último es %q; se esperaban %d y %q", len(lines), lines[len(lines)-1], tt.lines, tt.last)
			}
		})
	}
}

// TestRunRejectsAnEmptyBank: un banco sin entradas es un error, no un éxito.
func TestRunRejectsAnEmptyBank(t *testing.T) {
	tests := []struct {
		name   string
		root   string
		random int
	}{
		{"carpeta equivocada", t.TempDir(), 1},
		{"conjunto BR vacío", smallBank(t, ""), 1},
		{"sin entradas al azar", smallBank(t, smallInput+"\n"), 0},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if err := run(options{root: tt.root, random: tt.random, seed: 1}, &bytes.Buffer{}); err == nil {
				t.Error("no reportó ningún error")
			}
		})
	}
}
