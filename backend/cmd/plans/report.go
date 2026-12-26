package main

import (
	"bytes"         // leer bytes como si fueran un archivo
	"context"       // Optimize lo pide; aquí no hay límite de tiempo
	"fmt"           // armar los renglones
	"io"            // io.Writer
	"os"            // escribir los archivos
	"path"          // nombre de un archivo en una ruta con "/"
	"path/filepath" // unir rutas del sistema
	"strings"       // armar textos largos
	"time"          // medir cuánto tarda

	"github.com/bayalad7/cargo-3d/backend/internal/engine"
)

// reportRuns es cuántas veces se resuelve cada entrada para medirla. Se
// conserva el tiempo MENOR: lo que alarga una corrida (otro programa, el
// recolector de memoria) no es del algoritmo.
const reportRuns = 5

// Los archivos que escribe writeReport, dentro de build/bank/.
const (
	reportFile    = "report.md" // las tablas de la línea base
	instancesFile = "br.csv"    // una instancia BR por renglón
)

// measurement es el resultado de medir una entrada del banco.
type measurement struct {
	file    string        // archivo de la entrada, desde la raíz del repo
	line    int           // línea dentro del archivo, desde 1
	units   int64         // unidades de la entrada
	placed  int64         // unidades colocadas
	volume  float64       // ocupación de volumen, de 0 a 1
	elapsed time.Duration // el menor tiempo de Optimize
}

// writeReport mide los casos y las BR y guarda en dir dos archivos:
//
//   - report.md, con las tablas de la línea base, para copiarlas a la bitácora;
//   - br.csv, con el resultado de cada instancia BR, sin tiempos: así solo
//     cambia si cambian los planes, no la computadora.
//
// # Por qué así
//
// go test -bench mide con cuidado unas pocas entradas. Esto mide las 1 542 a
// la vez, con menos precisión, y junta tiempo y ocupación: sirve para comparar
// dos versiones del algoritmo sobre todo el banco.
func writeReport(dir string, cases []bankCase, out io.Writer) error {
	var simulated, academic []measurement
	for _, c := range cases {
		// Las entradas al azar buscan errores; su ocupación no dice nada.
		isCase := strings.HasPrefix(c.file, "engine/fixtures/casos/")
		if !isCase && !strings.HasPrefix(c.file, "engine/fixtures/br/") {
			continue
		}
		m, err := measure(c)
		if err != nil {
			return fmt.Errorf("%s:%d: %w", c.file, c.line, err)
		}
		if isCase {
			simulated = append(simulated, m)
		} else {
			academic = append(academic, m)
		}
	}

	report := casesTable(simulated) + "\n" + setsTable(academic)
	if err := os.WriteFile(filepath.Join(dir, reportFile), []byte(report), 0o644); err != nil {
		return err
	}
	if err := os.WriteFile(filepath.Join(dir, instancesFile), []byte(instancesCSV(academic)), 0o644); err != nil {
		return err
	}
	_, err := fmt.Fprintf(out, "Reporte: %s y %s en %s\n", reportFile, instancesFile, outputDir)
	return err
}

// measure resuelve una entrada reportRuns veces y se queda con el menor
// tiempo. Leer el JSON no cuenta.
func measure(c bankCase) (measurement, error) {
	in, err := engine.DecodeInput(bytes.NewReader(c.data))
	if err != nil {
		return measurement{}, err
	}

	m := measurement{file: c.file, line: c.line}
	for i := range reportRuns {
		// Go: time.Now guarda también un reloj que nunca retrocede, y
		// time.Since lo usa: un ajuste de la hora no estropea la medida.
		start := time.Now()
		plan, err := engine.Optimize(context.Background(), in)
		elapsed := time.Since(start)
		if err != nil {
			return measurement{}, err
		}

		if i == 0 || elapsed < m.elapsed {
			m.elapsed = elapsed
		}
		// El plan es el mismo en todas las corridas (el motor es determinista).
		m.units = plan.Metrics.PlacedCount + plan.Metrics.UnplacedCount
		m.placed = plan.Metrics.PlacedCount
		m.volume = plan.Metrics.VolumeUtilization
	}
	return m, nil
}

// casesTable arma la tabla de los casos simulados, uno por renglón.
//
// Go: un strings.Builder junta texto sin crear un string nuevo en cada suma.
// Escribir en él nunca falla; por eso no se revisa el error de Fprintf.
func casesTable(measurements []measurement) string {
	var b strings.Builder
	b.WriteString("| Entrada | Unidades | Colocadas | Ocupación de volumen | Tiempo |\n|---|---|---|---|---|\n")
	for _, m := range measurements {
		name := strings.TrimPrefix(m.file, "engine/fixtures/casos/")
		fmt.Fprintf(&b, "| `%s` | %d | %d | %s | %s |\n", name, m.units, m.placed, percent(m.volume), milliseconds(m.elapsed, 3))
	}
	return b.String()
}

// setsTable arma la tabla de las BR: un renglón por conjunto y uno con el
// promedio de todas las instancias. Las medidas llegan agrupadas por archivo.
func setsTable(measurements []measurement) string {
	// Glob da br1, br10, br11…; sets se llena por número para que la tabla
	// salga de BR1 a BR15.
	bySet := make(map[string][]measurement)
	for _, m := range measurements {
		set := strings.TrimSuffix(path.Base(m.file), ".jsonl")
		bySet[set] = append(bySet[set], m)
	}

	var b strings.Builder
	b.WriteString("| Conjunto | Unidades (media) | Colocadas (media) | Ocupación media | Mínima | Máxima | Tiempo medio | Tiempo máximo |\n|---|---|---|---|---|---|---|---|\n")
	for n := 1; n <= 15; n++ {
		// Una llave que no está da una lista vacía: ese conjunto se salta.
		if set := bySet[fmt.Sprintf("br%d", n)]; len(set) > 0 {
			b.WriteString(setRow(fmt.Sprintf("BR%d", n), set))
		}
	}
	if len(measurements) > 0 {
		b.WriteString(setRow("**Todas**", measurements))
	}
	return b.String()
}

// setRow resume un grupo de medidas en un renglón. set no puede estar vacío.
func setRow(name string, set []measurement) string {
	var units, placed int64
	var volume float64
	var elapsed, slowest time.Duration
	lowest, highest := set[0].volume, set[0].volume
	for _, m := range set {
		units += m.units
		placed += m.placed
		volume += m.volume
		elapsed += m.elapsed
		lowest = min(lowest, m.volume)
		highest = max(highest, m.volume)
		slowest = max(slowest, m.elapsed)
	}
	count := float64(len(set))
	return fmt.Sprintf("| %s | %s | %s | %s | %s | %s | %s | %s |\n", name,
		decimal(float64(units)/count, 1), decimal(float64(placed)/count, 1),
		percent(volume/count), percent(lowest), percent(highest),
		milliseconds(elapsed/time.Duration(len(set)), 2), milliseconds(slowest, 2))
}

// instancesCSV arma el detalle de las BR, una instancia por renglón y con
// punto decimal, para leerlo con cualquier programa.
func instancesCSV(measurements []measurement) string {
	var b strings.Builder
	b.WriteString("instance,units,placed,volume_utilization\n")
	for _, m := range measurements {
		set := strings.TrimSuffix(path.Base(m.file), ".jsonl")
		// %03d completa con ceros: br7-042, el id del equipo en el fixture.
		fmt.Fprintf(&b, "%s-%03d,%d,%d,%.6f\n", set, m.line, m.units, m.placed, m.volume)
	}
	return b.String()
}

// percent escribe una fracción como porcentaje: 0.8246 → "82,46 %".
func percent(fraction float64) string {
	return decimal(100*fraction, 2) + " %"
}

// milliseconds escribe una duración en milisegundos, con digits decimales:
// "4,13 ms".
func milliseconds(d time.Duration, digits int) string {
	return decimal(float64(d)/float64(time.Millisecond), digits) + " ms"
}

// decimal escribe un número con coma decimal, como el resto de la
// documentación. En "%.*f", el * toma los decimales del argumento digits.
func decimal(value float64, digits int) string {
	return strings.Replace(fmt.Sprintf("%.*f", digits, value), ".", ",", 1)
}
