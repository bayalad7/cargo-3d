// Este programa corre el motor sobre todas las entradas del banco de pruebas y
// guarda los planes para que packages/validator los revise. Se usa con
// "pnpm bank", desde la raíz del repo (docs/src/adr/0028-banco-de-pruebas.md).
//
// Es el segundo programa del backend: cada carpeta de cmd/ con "package main"
// produce su propio binario. No forma parte del servidor ni de su imagen.
package main

import (
	"bufio"         // escribir de a bloques en lugar de línea por línea
	"bytes"         // leer bytes como si fueran un archivo
	"context"       // Optimize lo pide; aquí no hay límite de tiempo
	"encoding/json" // escribir los planes en JSON
	"errors"        // juntar varios errores en uno (errors.Join)
	"flag"          // leer las opciones de la línea de comandos
	"fmt"           // armar mensajes
	"io"            // io.Writer: cualquier lugar donde se puede escribir
	"io/fs"         // fs.ErrNotExist: «el archivo no existe»
	"os"            // archivos, carpetas y salida del programa
	"path/filepath" // unir rutas en Windows, macOS y Linux

	"github.com/bayalad7/cargo-3d/backend/internal/engine"
)

// outputDir es la carpeta de resultados, desde la raíz del repo. Está dentro de
// build/, que git ignora: los planes se vuelven a crear en cada corrida.
//
// Go: filepath.Join es una función, y una constante solo admite valores que el
// compilador puede calcular; por eso es una variable.
var outputDir = filepath.Join("build", "bank")

// maxShownFailures es cuántas entradas con error se muestran. Un cambio de
// versión del contrato las hace fallar todas, y miles de renglones iguales no
// dicen más que los primeros.
const maxShownFailures = 20

// options son las opciones del programa.
type options struct {
	root   string // carpeta raíz del repo
	random int    // cuántas entradas al azar se crean
	seed   uint64 // semilla: la misma da siempre las mismas entradas
	report bool   // además, medir tiempo y ocupación (report.go)
}

// planRecord es una línea de plans.jsonl: el plan y de qué entrada salió.
//
// Lleva la ruta y la línea de la entrada, no la entrada: el validador la lee
// del archivo original. Si el motor leyera mal un campo, una copia escrita por
// el motor escondería el error.
type planRecord struct {
	File string          `json:"file"` // archivo de la entrada, desde la raíz y con "/"
	Line int             `json:"line"` // línea dentro del archivo, desde 1
	Plan engine.LoadPlan `json:"plan"`
}

// main lee las opciones, corre el programa y traduce un error a un código de
// salida distinto de 0, que es como la terminal y la CI saben que algo falló.
//
// # Nota de aprendizaje: flag
//
// El paquete flag lee opciones como "-seed 7". Cada función recibe el nombre,
// el valor por omisión y la ayuda que muestra "-h". IntVar y sus hermanas
// guardan el valor en la variable cuya dirección reciben (&opts.random,
// capítulo 06). Nada se lee hasta llamar a flag.Parse.
func main() {
	var opts options
	flag.StringVar(&opts.root, "root", ".", "carpeta raíz del repo")
	flag.IntVar(&opts.random, "random", 8000, "cuántas entradas al azar crear")
	flag.Uint64Var(&opts.seed, "seed", 1, "semilla de las entradas al azar")
	flag.BoolVar(&opts.report, "report", false, "medir tiempo y ocupación de los casos y las BR (cerca de minuto y medio más)")
	flag.Parse()

	// Toda la lógica vive en run, que regresa un error. os.Exit termina el
	// programa en ese instante y los defer pendientes no corren, así que solo
	// se llama aquí, donde no hay ninguno.
	if err := run(opts, os.Stdout); err != nil {
		fmt.Fprintln(os.Stderr, "error:", err)
		os.Exit(1)
	}
}

// run crea las entradas al azar, corre el motor sobre todo el banco y guarda
// los planes en build/bank/plans.jsonl. Escribe el resumen en out.
//
// # Por qué así
//
// Recibe un io.Writer en lugar de escribir directo en la terminal: la prueba
// le pasa un bytes.Buffer y no ensucia la salida. Los dos sirven porque los dos
// tienen el método Write (las interfaces son el capítulo 07).
func run(opts options, out io.Writer) error {
	dir := filepath.Join(opts.root, outputDir)
	plansPath := filepath.Join(dir, "plans.jsonl")

	// Los resultados de la corrida anterior se borran antes que nada: si esta
	// falla, el validador tiene que encontrar que no hay planes, no aprobar
	// los viejos, y nadie debe tomar un reporte viejo por nuevo. Que todavía
	// no existan no es un problema.
	for _, path := range []string{plansPath, filepath.Join(dir, reportFile), filepath.Join(dir, instancesFile)} {
		if err := os.Remove(path); err != nil && !errors.Is(err, fs.ErrNotExist) {
			return err
		}
	}

	if opts.random < 1 {
		return fmt.Errorf("-random debe ser al menos 1 y es %d", opts.random)
	}

	// MkdirAll crea la carpeta y las que falten arriba; si ya existe, no es
	// error. 0o755 es el permiso (dueño escribe, los demás leen), en octal.
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}

	// Las entradas al azar se guardan primero y después se leen del archivo,
	// como las demás: así pasan por DecodeInput y, si una falla, ahí queda
	// para repetirla.
	randomInputs := make([]engine.EngineInput, opts.random)
	for i := range randomInputs {
		randomInputs[i] = randomInput(opts.seed, i+1)
	}
	if err := writeLines(filepath.Join(dir, "random.jsonl"), randomInputs); err != nil {
		return err
	}

	cases, err := readBank(opts.root)
	if err != nil {
		return err
	}

	// failures junta los errores del motor en lugar de detenerse en el primero:
	// si un cambio rompe varias instancias, interesa ver cuántas y cuáles.
	var failures []error
	records := make([]planRecord, 0, len(cases))
	for _, c := range cases {
		plan, err := solve(c.data)
		if err != nil {
			failures = append(failures, fmt.Errorf("%s:%d: %w", c.file, c.line, err))
			continue
		}
		records = append(records, planRecord{File: c.file, Line: c.line, Plan: plan})
	}
	if len(failures) > 0 {
		return summarize(failures)
	}

	if err := writeLines(plansPath, records); err != nil {
		return err
	}
	if _, err := fmt.Fprintf(out, "Motor: %d planes en %s\n", len(records), filepath.Join(outputDir, "plans.jsonl")); err != nil {
		return err
	}

	if opts.report {
		return writeReport(dir, cases, out)
	}
	return nil
}

// summarize junta los primeros errores en uno solo y dice cuántos faltan.
func summarize(failures []error) error {
	total := len(failures)
	if total > maxShownFailures {
		// "failures[:n:n]" toma los primeros n y además limita la capacidad a
		// n: así append crea otro arreglo en lugar de escribir encima del
		// error n + 1 del original (capítulo 05).
		rest := fmt.Errorf("… y %d entradas más con error", total-maxShownFailures)
		failures = append(failures[:maxShownFailures:maxShownFailures], rest)
	}
	// errors.Join arma un solo error con todos, uno por renglón.
	return errors.Join(failures...)
}

// solve lee una entrada en JSON, igual que lo hará la API, y regresa su plan.
func solve(data []byte) (engine.LoadPlan, error) {
	in, err := engine.DecodeInput(bytes.NewReader(data))
	if err != nil {
		return engine.LoadPlan{}, err
	}
	// Background nunca se cancela: en el banco no hay prisa.
	return engine.Optimize(context.Background(), in)
}

// writeLines guarda los elementos de values en path, uno por línea (JSONL).
// Si el archivo ya existe, lo reemplaza.
//
// # Nota de aprendizaje: parámetros de tipo
//
// "[T any]" hace que la función sirva para una lista de cualquier tipo: aquí la
// usan []engine.EngineInput y []planRecord. El compilador deduce T por el
// argumento.
//
// # Nota de aprendizaje: defer y Close al escribir
//
// "defer file.Close()" cierra el archivo al salir de la función, pase lo que
// pase. Al LEER basta con eso. Al ESCRIBIR, Close puede avisar que algo no se
// guardó (disco lleno), y un defer solo tira ese error. Por eso el resultado
// tiene nombre (err): la función del defer corre después del return y todavía
// puede cambiarlo.
func writeLines[T any](path string, values []T) (err error) {
	file, err := os.Create(path)
	if err != nil {
		return err
	}
	defer func() {
		// Join ignora los nil: si todo salió bien, err sigue siendo nil.
		err = errors.Join(err, file.Close())
	}()

	// bufio.Writer junta lo escrito en memoria y lo manda al disco en bloques.
	writer := bufio.NewWriter(file)
	// Encode escribe el valor en JSON y agrega el salto de línea.
	encoder := json.NewEncoder(writer)
	for _, value := range values {
		if err := encoder.Encode(value); err != nil {
			return err
		}
	}
	// Flush manda el último bloque. Olvidarlo deja el archivo cortado, sin
	// ningún error.
	return writer.Flush()
}
