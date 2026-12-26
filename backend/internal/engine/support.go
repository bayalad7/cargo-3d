package engine

// minSupport es la restricción de apoyo: una pieza que no va en el piso tiene
// apoyada al menos percent de su base.
type minSupport struct {
	percent   int64              // de 1 a 100
	floorsYMM [maxSections]int64 // altura del piso de cada tramo
}

// Go: esta línea no crea nada útil al correr. Hace que el compilador revise que
// minSupport tiene el método que pide constraint; si le faltara, el error
// saldría aquí y no donde se arma la lista (capítulo 07 de la guía, §7).
var _ constraint = minSupport{}

// Check regresa NO_SPACE_AVAILABLE si next no tiene suficiente apoyo, o "" si lo
// tiene.
//
// # Cómo funciona
//
// Suma el área de contacto con cada pieza de abajo y la compara con la base:
//
//	apoyo × 100 ≥ percent × base
//
// Multiplicar en lugar de dividir evita los decimales y el redondeo: justo en el
// límite, pasa. Los números caben de sobra en int64, porque una base mide a lo
// más 9 × 10⁸ mm² (Box.Contact).
//
// # Por qué así
//
//   - En el piso siempre hay apoyo completo, aunque una pieza sobredimensionada
//     rebase el tramo por los lados: cuánto puede rebasar lo dice el margen.
//   - El piso es el de su tramo. A la altura del tramo alto, una pieza del bajo
//     está en el aire.
//   - Solo se revisa a next: agregar una pieza nunca le quita apoyo a otra.
//   - percent es al menos 1 (Validate), así que una pieza sin nada debajo nunca
//     pasa. Con eso, «nada flota» queda incluido en esta regla.
func (m minSupport) Check(load []placedPiece, next placedPiece) UnplacedReason {
	if next.box.YMM == m.floorsYMM[next.section] {
		return ""
	}

	var supported int64
	for _, below := range load {
		supported += next.box.Contact(below.box)
	}
	if supported*100 < m.percent*next.box.DXMM*next.box.DZMM {
		return ReasonNoSpaceAvailable
	}
	return ""
}
