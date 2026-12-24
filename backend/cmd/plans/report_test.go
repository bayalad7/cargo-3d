package main

import (
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// TestSetsTableSummarizesEachSetInOrder revisa promedio, mínimo y máximo con
// números hechos a mano, y que BR2 salga antes que BR10 aunque lleguen al revés.
func TestSetsTableSummarizesEachSetInOrder(t *testing.T) {
	got := setsTable([]measurement{
		{file: "engine/fixtures/br/br10.jsonl", line: 1, units: 100, placed: 70, volume: 0.70, elapsed: 5 * time.Millisecond},
		{file: "engine/fixtures/br/br2.jsonl", line: 1, units: 100, placed: 90, volume: 0.80, elapsed: 1 * time.Millisecond},
		{file: "engine/fixtures/br/br2.jsonl", line: 2, units: 51, placed: 50, volume: 0.92, elapsed: 3 * time.Millisecond},
	})
	want := []string{
		"| BR2 | 75,5 | 70,0 | 86,00 % | 80,00 % | 92,00 % | 2,00 ms | 3,00 ms |",
		"| BR10 | 100,0 | 70,0 | 70,00 % | 70,00 % | 70,00 % | 5,00 ms | 5,00 ms |",
		"| **Todas** | 83,7 | 70,0 | 80,67 % | 70,00 % | 92,00 % | 3,00 ms | 5,00 ms |",
	}
	lines := strings.Split(strings.TrimSpace(got), "\n")
	// Las dos primeras líneas son el encabezado de la tabla.
	if len(lines) != 5 || strings.Join(lines[2:], "\n") != strings.Join(want, "\n") {
		t.Errorf("tabla:\n%s\nse esperaban los renglones:\n%s", got, strings.Join(want, "\n"))
	}
}

// TestRunWithReportMeasuresCasesAndBR: el reporte trae los casos y las BR, no
// las entradas al azar, y el CSV identifica cada instancia.
func TestRunWithReportMeasuresCasesAndBR(t *testing.T) {
	root := smallBank(t, smallInput+"\n"+smallInput+"\n")
	var out bytes.Buffer
	if err := run(options{root: root, random: 2, seed: 1, report: true}, &out); err != nil {
		t.Fatal(err)
	}

	report, err := os.ReadFile(filepath.Join(root, outputDir, "report.md"))
	if err != nil {
		t.Fatal(err)
	}
	// Dos cubos de 500 en un espacio de 1 000: 2 × 1/8 = 25 %.
	for _, text := range []string{"| `cs-001/input.json` | 2 | 2 | 25,00 % |", "| BR1 | 2,0 | 2,0 | 25,00 % |"} {
		if !strings.Contains(string(report), text) {
			t.Errorf("el reporte no trae %q:\n%s", text, report)
		}
	}
	if strings.Contains(string(report), "random") {
		t.Errorf("el reporte mide entradas al azar:\n%s", report)
	}

	csv, err := os.ReadFile(filepath.Join(root, outputDir, "br.csv"))
	if err != nil {
		t.Fatal(err)
	}
	want := "instance,units,placed,volume_utilization\nbr1-001,2,2,0.250000\nbr1-002,2,2,0.250000\n"
	if string(csv) != want {
		t.Errorf("br.csv:\n%s\nse esperaba:\n%s", csv, want)
	}
}
