package main

import (
	"bufio"         // leer un archivo línea por línea
	"bytes"         // copiar los bytes de cada línea
	"fmt"           // armar mensajes
	"os"            // abrir y leer archivos
	"path/filepath" // buscar archivos por patrón
	"strings"       // revisar el final del nombre
)

// maxLineBytes es el largo máximo de una línea de un .jsonl. Las de BR15, las
// más largas, tienen unos 12 000 bytes.
const maxLineBytes = 1 << 20 // 1 MiB (un 1 seguido de 20 ceros en binario)

// bankCase es una entrada del banco, todavía en JSON, y de dónde salió.
type bankCase struct {
	file string // desde la raíz del repo y con "/", igual en todos los sistemas
	line int    // línea dentro del archivo; 1 si el archivo es una sola entrada
	data []byte
}

// bankSource es un grupo de archivos del banco.
type bankSource struct {
	pattern string // patrón de filepath.Glob, desde la raíz del repo
	lines   bool   // true: una entrada por línea; false: el archivo es una entrada
}

// bankSources son los tres grupos del banco. El revisor de packages/validator
// tiene su propia lista (bank/bank.ts): si aquí se olvidara un grupo, allá
// aparecerían entradas sin plan.
var bankSources = []bankSource{
	{pattern: "engine/fixtures/casos/cs-*/input*.json"},
	{pattern: "engine/fixtures/br/br*.jsonl", lines: true},
	{pattern: "build/bank/random.jsonl", lines: true},
}

// readBank lee todas las entradas del banco. Es un error que un grupo salga
// vacío: con una ruta equivocada, el banco pasaría sin probar nada.
func readBank(root string) ([]bankCase, error) {
	var cases []bankCase
	for _, source := range bankSources {
		// FromSlash cambia "/" por el separador del sistema. Glob regresa las
		// rutas que cumplen el patrón, en orden alfabético.
		paths, err := filepath.Glob(filepath.Join(root, filepath.FromSlash(source.pattern)))
		if err != nil {
			return nil, err
		}

		before := len(cases)
		for _, path := range paths {
			// Los .expect.json también empiezan con "input": no son entradas.
			if strings.HasSuffix(path, ".expect.json") {
				continue
			}
			found, err := readCases(root, path, source.lines)
			if err != nil {
				return nil, err
			}
			// "found..." agrega cada elemento de found por separado.
			cases = append(cases, found...)
		}
		if len(cases) == before {
			return nil, fmt.Errorf("no hay entradas en %s", source.pattern)
		}
	}
	return cases, nil
}

// readCases lee las entradas de un archivo: una sola, o una por línea.
//
// # Nota de aprendizaje: bufio.Scanner
//
// Scan avanza a la siguiente línea y regresa false al terminar; Bytes da la
// línea sin su salto. Tiene tres trampas:
//
//   - Sin Buffer, una línea de más de 64 KiB lo detiene.
//   - Scan regresa false igual si terminó bien que si falló: hay que preguntar
//     a Err al salir del ciclo, o un archivo cortado parecería completo.
//   - Bytes regresa memoria que el siguiente Scan puede reutilizar: para
//     guardar la línea hay que copiarla.
func readCases(root, path string, lines bool) ([]bankCase, error) {
	relative, err := filepath.Rel(root, path)
	if err != nil {
		return nil, err
	}
	name := filepath.ToSlash(relative)

	if !lines {
		data, err := os.ReadFile(path)
		if err != nil {
			return nil, err
		}
		return []bankCase{{file: name, line: 1, data: data}}, nil
	}

	file, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	// Al leer, el error de Close no dice nada útil: ya se tiene el contenido.
	defer file.Close()

	var cases []bankCase
	scanner := bufio.NewScanner(file)
	scanner.Buffer(nil, maxLineBytes)
	for scanner.Scan() {
		cases = append(cases, bankCase{file: name, line: len(cases) + 1, data: bytes.Clone(scanner.Bytes())})
	}
	if err := scanner.Err(); err != nil {
		return nil, fmt.Errorf("%s:%d: %w", name, len(cases)+1, err)
	}
	return cases, nil
}
