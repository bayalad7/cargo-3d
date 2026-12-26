package engine

import (
	"cmp"
	"slices"
)

// Este archivo es UNA pasada voraz del algoritmo de puntos extremos: coloca
// las unidades en el orden que recibe, cada una en el mejor punto extremo.
// Optimize (optimize.go) la corre una vez por variante y se queda con el mejor
// plan. El diseño completo, con dibujos y un ejemplo a mano, está en
// docs/src/conceptos/puntos-extremos.md; los comentarios citan sus secciones
// (§1, §2…).

// packer guarda el estado de una pasada: el espacio, los puntos extremos
// vivos, lo que ya se colocó y el plan que se va armando.
//
// # Por qué así
//
// Los métodos de packer cambian su estado (agregan puntos, cajas y peso), así
// que tienen receptor de puntero (*packer): con receptor por valor cambiarían
// una copia y el cambio se perdería (capítulo 06 de la guía).
type packer struct {
	// section es el tramo donde se acomoda (uno solo por ahora).
	section Section

	// nominal es la caja del tramo sin margen; space, con su margen
	// (Section.marginBox). Una caja dentro de space pero no de nominal
	// rebasa (outOfGauge).
	nominal Box
	space   Box

	// maxPayloadKG es el peso máximo de la carga (maxPayloadKg del equipo) y
	// loadedKG, lo que ya se cargó en esta pasada.
	maxPayloadKG int64
	loadedKG     int64

	// points son los puntos extremos vivos, siempre ordenados por (x, y, z)
	// y sin repetidos (§1).
	points []Point

	// placed son las cajas colocadas, en el orden en que se colocaron.
	placed []placedPiece

	// constraints son las reglas del patio que se consultan por cada candidata,
	// en orden (constraint.go).
	constraints []constraint

	// plan es el resultado de la pasada.
	plan LoadPlan

	// loadedVolumeMM3 y outOfGauge son sumas que Optimize usa para comparar
	// las variantes (§4): volumen colocado y unidades que rebasan.
	loadedVolumeMM3 int64
	outOfGauge      int64

	// noFit es el id de la última pieza para la que no hubo lugar, o "" si
	// desde entonces se colocó algo. Mientras no cambie lo colocado, otra
	// unidad igual tampoco cabe, y no hace falta buscarle lugar (P-033).
	// noFitReason es el motivo que se le dio, el mismo para las que siguen.
	noFit       string
	noFitReason UnplacedReason
}

// newPacker prepara una pasada vacía en el tramo section del equipo c, con las
// restricciones que se van a respetar.
//
// Los puntos iniciales son la esquina mínima del tramo y, si hay margen
// izquierdo, la esquina del margen (§1, «Puntos iniciales»): sin ella, una
// pieza más ancha que el tramo nunca podría rebasar por los dos lados.
func newPacker(c Container, section Section, constraints []constraint) *packer {
	p := &packer{
		section:      section,
		nominal:      section.Box(),
		space:        section.marginBox(),
		maxPayloadKG: c.MaxPayloadKG,
		constraints:  constraints,
		plan:         NewLoadPlan(c.ID),
	}

	p.points = []Point{{XMM: section.XMM, YMM: section.YMM, ZMM: section.ZMM}}
	if p.space.ZMM < p.nominal.ZMM {
		p.points = append(p.points, Point{XMM: section.XMM, YMM: section.YMM, ZMM: p.space.ZMM})
	}
	p.points = sortPoints(p.points)

	// Go: &packer{...} crea el struct y regresa su dirección. Go lo guarda en
	// un lugar que sigue vivo después de que newPacker termina, así que
	// regresar la dirección es seguro (capítulo 06).
	return p
}

// pack intenta colocar una unidad. orientations son las orientaciones útiles
// de su pieza en el orden de la variante; reason, el motivo de la revisión
// previa ("" si la pieza puede entrar).
//
// # Cómo funciona
//
// Cada unidad termina colocada o con UN motivo (§5):
//
//  1. si la revisión previa ya dio un motivo, ese;
//  2. si el peso que queda no alcanza, WEIGHT_LIMIT_REACHED;
//  3. si ningún punto tiene una candidata válida, el motivo que da best;
//  4. si no, se coloca en la mejor candidata y se actualizan los puntos.
//
// Buscar lugar para una unidad que no cabe es lo más caro, porque recorre
// todos los puntos. Las unidades de una pieza van seguidas, así que al fallar
// la primera, las demás de esa pieza se resuelven con noFit sin buscar. El
// plan es exactamente el mismo: place borra noFit, porque una pieza nueva
// puede dar el apoyo que faltaba.
//
// En los casos 1 a 3 la pasada sigue con la unidad siguiente: una más chica o
// más ligera todavía puede entrar.
func (p *packer) pack(u unit, orientations []Orientation, reason UnplacedReason) {
	it := u.item

	if reason != "" {
		p.plan.AddUnplaced(it.ID, 1, reason)
		return
	}

	// §5, punto 4. Los pesos son a lo más 100 000 kg por unidad (Validate),
	// así que la suma no se acerca al máximo de int64.
	if p.loadedKG+it.WeightKG > p.maxPayloadKG {
		p.plan.AddUnplaced(it.ID, 1, ReasonWeightLimitReached)
		return
	}

	// Los ids no están vacíos (Validate), así que "" nunca coincide.
	if p.noFit == it.ID {
		p.plan.AddUnplaced(it.ID, 1, p.noFitReason)
		return
	}

	cand, oog, noFitReason := p.best(it, orientations)
	if noFitReason != "" {
		p.noFit, p.noFitReason = it.ID, noFitReason
		p.plan.AddUnplaced(it.ID, 1, noFitReason)
		return
	}

	p.place(u, cand, oog)
}

// best busca la mejor candidata para la pieza it (§2): la primera candidata
// válida dentro del tramo nominal, recorriendo los puntos en orden (x, y, z) y
// las orientaciones en el orden dado. Si no hay ninguna normal, la primera
// válida que rebasa. Regresa la candidata y si rebasa (oog); o, si no hay
// ninguna, el motivo (reason), que está vacío cuando sí hay.
//
// # Qué motivo da
//
// El de la restricción que rechazó a la candidata que llegó más lejos: las
// restricciones se consultan en orden, así que rechazar en la última quiere
// decir que las anteriores sí se cumplían en ese lugar. Si ninguna candidata
// llegó a las restricciones, NO_SPACE_AVAILABLE.
//
// # Por qué así
//
// El puntaje de §2 es la tupla (rebasa, x, y, z, lugar de la orientación) y
// gana la menor. Como los puntos ya están ordenados y candidatesIn respeta el
// orden de las orientaciones, la primera candidata normal válida es la menor
// de todas: no hace falta evaluar las demás.
//
// Que sea una función aparte permite salir de los dos ciclos (puntos y
// candidatas) con un return en cuanto aparece la ganadora, sin etiquetas ni
// variables de control.
func (p *packer) best(it CargoItem, orientations []Orientation) (cand Candidate, oog bool, reason UnplacedReason) {
	// fallback es la primera candidata válida que rebasa, por si no aparece
	// ninguna normal. Go: los valores de regreso con nombre (cand, oog,
	// reason) nacen en su valor cero, como variables normales.
	var fallback Candidate
	haveFallback := false
	stackable := it.IsStackable()

	// furthest es cuántas restricciones cumplió, a lo más, una candidata
	// rechazada; −1 mientras no se haya rechazado ninguna.
	furthest := -1
	reason = ReasonNoSpaceAvailable

	for _, pt := range p.points {
		for _, c := range it.candidatesIn(pt, p.space, orientations) {
			next := placedPiece{box: c.Box, stackable: stackable}
			if !p.valid(next) {
				continue
			}
			if passed, rejected := p.checkConstraints(next); rejected != "" {
				if passed > furthest {
					furthest, reason = passed, rejected
				}
				continue
			}
			if c.Box.ContainedIn(p.nominal) {
				return c, false, ""
			}
			if !haveFallback {
				fallback, haveFallback = c, true
			}
		}
	}

	if haveFallback {
		return fallback, true, ""
	}
	return Candidate{}, false, reason
}

// checkConstraints consulta las restricciones en orden y se detiene en la
// primera que rechaza a next. Regresa cuántas se cumplieron antes y el motivo,
// que está vacío si se cumplen todas.
func (p *packer) checkConstraints(next placedPiece) (int, UnplacedReason) {
	for i, c := range p.constraints {
		if reason := c.Check(p.placed, next); reason != "" {
			return i, reason
		}
	}
	return len(p.constraints), ""
}

// valid dice si next puede ocupar su lugar sin tomar en cuenta las
// restricciones (§2, reglas 3 y 5; la 1 y la 2 ya las garantizan precheckItem y
// candidatesIn, y la 4 es la restricción de apoyo, minSupport):
//
//   - no se encima con ninguna pieza colocada;
//   - no se apoya en ninguna que no sea apilable;
//   - si next no es apilable, ninguna ya colocada queda apoyada en ella.
//
// # Por qué así
//
// La última regla hace falta porque las piezas no siempre se colocan de abajo
// hacia arriba: una puede quedar volada y otra entrar después en el hueco de
// abajo. Si mide justo lo que el hueco, la de arriba queda apoyada en ella. Lo
// encontró el banco de pruebas en 11 de 24 000 entradas al azar (ADR-0028).
//
// Las dos reglas de apilado pasan a ser una restricción en la sesión 2.1.3.
func (p *packer) valid(next placedPiece) bool {
	for _, q := range p.placed {
		if next.box.Intersects(q.box) {
			return false
		}
		if !q.stackable && next.box.Contact(q.box) > 0 {
			return false
		}
		if !next.stackable && q.box.Contact(next.box) > 0 {
			return false
		}
	}
	return true
}

// place coloca la unidad u en la candidata cand: la agrega al plan y a las
// cajas colocadas, suma su peso y volumen, y actualiza los puntos extremos.
func (p *packer) place(u unit, cand Candidate, oog bool) {
	b := cand.Box

	p.plan.AddPlacement(Placement{
		ItemID:      u.item.ID,
		Instance:    u.number,
		SectionID:   p.section.ID,
		XMM:         b.XMM,
		YMM:         b.YMM,
		ZMM:         b.ZMM,
		DXMM:        b.DXMM,
		DYMM:        b.DYMM,
		DZMM:        b.DZMM,
		Orientation: cand.Orientation,
		OutOfGauge:  oog,
	})
	p.placed = append(p.placed, placedPiece{box: b, stackable: u.item.IsStackable()})
	p.noFit = "" // cambió lo colocado: lo que no cabía puede caber ahora
	p.loadedKG += u.item.WeightKG
	p.loadedVolumeMM3 += b.DXMM * b.DYMM * b.DZMM
	if oog {
		p.outOfGauge++
	}

	p.addPoints(b)
}

// addPoints agrega los puntos extremos que deja la caja b recién colocada y
// quita los que b tapó (§1).
//
// # Cómo funciona
//
//  1. Las tres esquinas de b: F al frente (x+dx, y, z), A arriba (x, y+dy, z)
//     y L al lado (x, y, z+dz).
//  2. Cada esquina se proyecta sobre los otros dos ejes, en sentido negativo:
//     F hacia abajo y hacia la izquierda, A hacia el fondo y hacia la
//     izquierda, L hacia el fondo y hacia abajo. Salen hasta 6 puntos.
//  3. Si un punto cae en el margen izquierdo (z menor que el inicio del
//     tramo), se agrega también su gemelo con z = inicio del tramo.
//  4. Se descartan los que quedan fuera del espacio o dentro de una caja, y
//     se quitan los puntos viejos que b tapó.
//  5. Se ordena la lista y se quitan los repetidos.
func (p *packer) addPoints(b Box) {
	front := Point{XMM: b.maxX(), YMM: b.YMM, ZMM: b.ZMM}
	above := Point{XMM: b.XMM, YMM: b.maxY(), ZMM: b.ZMM}
	side := Point{XMM: b.XMM, YMM: b.YMM, ZMM: b.maxZ()}

	// Go: una lista literal de structs; cada elemento es un Point.
	fresh := []Point{
		p.projectDown(front), p.projectLeft(front),
		p.projectBack(above), p.projectLeft(above),
		p.projectBack(side), p.projectDown(side),
	}

	// El gemelo dentro del tramo (§1, «Qué puntos se descartan», punto 4).
	// Se recorre fresh por índice y hasta el largo de ANTES de agregar
	// gemelos: los gemelos tienen z = inicio del tramo y no necesitan otro.
	n := len(fresh)
	for i := range n {
		if fresh[i].ZMM < p.nominal.ZMM {
			twin := fresh[i]
			twin.ZMM = p.nominal.ZMM
			fresh = append(fresh, twin)
		}
	}

	// Primero se quitan los puntos viejos que b tapó. Go:
	// slices.DeleteFunc quita, en el mismo slice, los elementos para los que
	// la función regresa true, y regresa el slice que queda.
	//
	// b.containsPoint, sin paréntesis, es un VALOR MÉTODO: una función que ya
	// trae a b adentro y solo pide el punto, func(Point) bool, justo lo que
	// pide DeleteFunc (capítulo 05b).
	p.points = slices.DeleteFunc(p.points, b.containsPoint)

	for _, q := range fresh {
		if p.usable(q) {
			p.points = append(p.points, q)
		}
	}

	p.points = sortPoints(p.points)
}

// usable dice si el punto q sirve: dentro del espacio (con rango semiabierto,
// así que un punto justo en la pared de enfrente, arriba o a la derecha no
// sirve) y fuera de todas las cajas colocadas.
func (p *packer) usable(q Point) bool {
	if !p.space.containsPoint(q) {
		return false
	}
	for _, c := range p.placed {
		if c.box.containsPoint(q) {
			return false
		}
	}
	return true
}

// projectDown baja el punto q (en −y) hasta el piso del espacio o hasta la
// cara de arriba de la caja más alta que tenga debajo (§1, «Proyección»).
//
// Una caja está «debajo» si su cara de arriba no pasa de q (maxY ≤ q.y) y su
// rango en x y en z contiene a q, con rango semiabierto.
func (p *packer) projectDown(q Point) Point {
	floor := p.space.YMM
	for _, c := range p.placed {
		b := c.box
		if b.maxY() <= q.YMM &&
			b.XMM <= q.XMM && q.XMM < b.maxX() &&
			b.ZMM <= q.ZMM && q.ZMM < b.maxZ() {
			floor = max(floor, b.maxY())
		}
	}
	q.YMM = floor
	// q es una copia (Point llega por valor), así que cambiarla no cambia el
	// punto de quien llamó.
	return q
}

// projectBack lleva el punto q hacia el fondo (en −x) hasta la pared del
// fondo o hasta la cara de enfrente de la caja más cercana que tenga detrás.
func (p *packer) projectBack(q Point) Point {
	wall := p.space.XMM
	for _, c := range p.placed {
		b := c.box
		if b.maxX() <= q.XMM &&
			b.YMM <= q.YMM && q.YMM < b.maxY() &&
			b.ZMM <= q.ZMM && q.ZMM < b.maxZ() {
			wall = max(wall, b.maxX())
		}
	}
	q.XMM = wall
	return q
}

// projectLeft lleva el punto q hacia la izquierda (en −z) hasta la pared
// izquierda del espacio (incluido el margen) o hasta la cara derecha de la
// caja más cercana que tenga a su izquierda.
func (p *packer) projectLeft(q Point) Point {
	wall := p.space.ZMM
	for _, c := range p.placed {
		b := c.box
		if b.maxZ() <= q.ZMM &&
			b.XMM <= q.XMM && q.XMM < b.maxX() &&
			b.YMM <= q.YMM && q.YMM < b.maxY() {
			wall = max(wall, b.maxZ())
		}
	}
	q.ZMM = wall
	return q
}

// comparePoints ordena puntos por x, luego y, luego z: el orden
// fondo-abajo-izquierda de §2.
func comparePoints(a, b Point) int {
	return cmp.Or(cmp.Compare(a.XMM, b.XMM), cmp.Compare(a.YMM, b.YMM), cmp.Compare(a.ZMM, b.ZMM))
}

// sortPoints ordena la lista de puntos y quita los repetidos.
//
// Go: slices.Compact quita solo los repetidos que quedan JUNTOS (uno tras
// otro); por eso primero se ordena, para que los iguales queden contiguos.
// Compact trabaja sobre el mismo arreglo de fondo y regresa el slice ya más
// corto: hay que guardar lo que regresa, igual que con append. Por eso
// sortPoints también regresa el slice y quien llama lo guarda.
func sortPoints(points []Point) []Point {
	slices.SortFunc(points, comparePoints)
	return slices.Compact(points)
}
