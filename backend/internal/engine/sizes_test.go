package engine

import (
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

// TestSizesMatchTheGuide revisa que la tabla de tamaños del capítulo 06 de la guía
// diga lo que miden los tipos del motor. Agregar un campo a un struct lo hace
// crecer, y durante el sprint 2.1 la tabla se quedó atrasada sin que nadie lo notara.
//
// Go: Type.Size() da los mismos bytes que unsafe.Sizeof: los del struct, sin contar
// lo que está detrás de sus punteros, slices y textos. Los tamaños valen para
// equipos de 64 bits.
func TestSizesMatchTheGuide(t *testing.T) {
	path := filepath.Join("..", "..", "..", "docs", "src", "aprendizaje", "go", "06-punteros.md")
	guide, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}

	for _, typ := range []reflect.Type{
		reflect.TypeFor[OverhangValues](), reflect.TypeFor[Box](), reflect.TypeFor[Candidate](),
		reflect.TypeFor[Section](), reflect.TypeFor[Container](), reflect.TypeFor[Placement](),
		reflect.TypeFor[CargoItem](), reflect.TypeFor[EngineInput](), reflect.TypeFor[LoadPlan](),
	} {
		// En la tabla, el nombre y su tamaño son dos celdas seguidas.
		if cells := fmt.Sprintf("`%s` | %d |", typ.Name(), typ.Size()); !strings.Contains(string(guide), cells) {
			t.Errorf("%s mide %d bytes y la tabla de %s no lo dice", typ.Name(), typ.Size(), path)
		}
	}
}
