package engine

import "slices" // buscar en un slice

// Point es un punto en coordenadas del equipo, en mm (x hacia la puerta, y
// hacia arriba, z hacia la derecha; ADR-0015). Es donde el algoritmo prueba
// poner la esquina mínima de una pieza: los puntos extremos del sprint 1.3
// serán una lista de Point.
type Point struct {
	XMM int64
	YMM int64
	ZMM int64
}

// Candidate es una forma posible de poner una pieza en un punto: con qué
// orientación y qué caja ocuparía.
type Candidate struct {
	// Orientation es cómo queda girada la pieza.
	Orientation Orientation

	// Box es la caja que ocuparía, con las medidas de
	// CargoItem.RotatedDimensions en esa orientación y su esquina mínima en el
	// punto probado. Si es más ancha que el tramo, la z no es la del punto, sino la
	// que la deja centrada (Section.centeredZ).
	Box Box
}

// Candidates devuelve las cajas que puede ocupar una unidad de la pieza con su
// esquina mínima en at, una por cada orientación permitida que cabe en el tramo
// section. Si dos orientaciones dan la misma caja (piezas cúbicas o con dos lados
// iguales), solo regresa la primera. Si ninguna cabe, regresa nil.
//
// # Cómo funciona
//
//  1. Recorre c.Orientations() en su orden: el del contrato si no vino la
//     lista, o el de allowedOrientations si vino.
//  2. Para cada orientación saca las medidas giradas y arma la caja en at.
//  3. Si la pieza es indivisible y más ancha que el tramo, la centra sobre z.
//  4. Descarta la caja si se sale del espacio que le toca (Section.spaceFor) o si
//     ya salió otra con las mismas medidas.
//
// # Por qué así
//
// El resultado es determinista: el orden lo da el slice de orientaciones.
//
// Las repetidas se buscan recorriendo la lista de candidatas, no con un mapa.
// Son a lo más seis: comparar tres números unas pocas veces cuesta menos que
// calcular dónde va cada llave en un mapa. Lo midió BenchmarkCandidates en la
// sesión 1.4.4 (P-030, capítulo 05 de la guía).
//
// Recibe el tramo y no una caja porque el espacio depende de la pieza y de cada
// giro: la misma pieza puede usar el margen en uno y en otro no (ADR-0036).
//
// "Este lado arriba" no necesita nada aparte: allowedOrientations =
// ["LWH", "WLH"] deja solo los giros sobre el eje vertical.
//
// Una orientación desconocida se salta sin panic: la validación la rechaza
// antes, y esto es la segunda línea de defensa.
//
// [aprendizaje: slices-maps-y-ciclos] — capítulo 05 de la guía de Go.
func (c CargoItem) Candidates(at Point, section Section) []Candidate {
	return c.candidatesIn(at, section, c.Orientations())
}

// candidatesIn hace el trabajo de Candidates, pero con la lista de
// orientaciones que da quien llama, en el orden en que la da.
//
// # Por qué así
//
// El algoritmo no prueba todas las orientaciones permitidas, sino las ÚTILES
// (las que caben y pasan por la puerta, precheckItem) y en el orden de la
// variante, que puede ser el de la pieza o el inverso
// (docs/src/conceptos/puntos-extremos.md §2 y §4). Con dos orientaciones que
// dan la misma caja, se queda la primera DE ESTA LISTA: en la variante
// invertida, la última de la pieza.
//
// Candidates sigue igual por fuera: le pasa c.Orientations().
func (c CargoItem) candidatesIn(at Point, section Section, orientations []Orientation) []Candidate {

	// Go: "var x []T" declara un slice nil: no tiene arreglo de fondo y mide 0.
	// append lo crece solo (aparta memoria con el primer elemento), así que si
	// ninguna orientación cabe se regresa así, nil, sin apartar nada.
	var candidates []Candidate

	// Casi todas las piezas van dentro del tramo sin margen: su caja se calcula una
	// sola vez. Preguntarle a spaceFor en cada giro hacía esta función, la que más
	// se llama, de un 30 a un 125 % más lenta (medido en la sesión 2.1.5b).
	nominal := section.Box()

	// Go: "for _, o := range orientations" recorre el slice en orden; en cada
	// vuelta o es una COPIA del elemento. El _ descarta el índice, que aquí no
	// se usa.
	for _, o := range orientations {
		d, ok := c.RotatedDimensions(o)
		if !ok {
			// Go: continue salta a la siguiente vuelta del ciclo.
			continue
		}

		// ¿Ya salió otra candidata con estas medidas? Go: slices.ContainsFunc
		// recorre el slice y regresa true en cuanto la función da true para un
		// elemento; con un slice nil regresa false. La función usa d, que es
		// de afuera: es un cierre (capítulo 05b).
		repeated := slices.ContainsFunc(candidates, func(prev Candidate) bool {
			return prev.Box.DXMM == d.DXMM && prev.Box.DYMM == d.DYMM && prev.Box.DZMM == d.DZMM
		})
		if repeated {
			continue
		}

		box := Box{
			XMM: at.XMM, YMM: at.YMM, ZMM: at.ZMM,
			DXMM: d.DXMM, DYMM: d.DYMM, DZMM: d.DZMM,
		}
		space := nominal
		if c.Indivisible {
			space = section.spaceFor(d, true)
			if d.DZMM > section.WidthMM {
				box.ZMM = section.centeredZ(d.DZMM)
			}
		}
		if !box.ContainedIn(space) {
			continue
		}

		// Go: append regresa el slice que resulta, y hay que guardarlo: si no
		// cabía en la capacidad, append crea un arreglo nuevo y el slice viejo
		// no ve el elemento agregado.
		candidates = append(candidates, Candidate{Orientation: o, Box: box})
	}

	return candidates
}
