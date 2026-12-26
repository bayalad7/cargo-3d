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
	// sections son los tramos del equipo, del frente hacia la puerta. No comparten
	// largo (Validate), así que la x de un punto o de una pieza dice en cuál está
	// (sectionAt).
	sections []Section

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

// newPacker prepara una pasada vacía en el equipo c, con las restricciones que se van a respetar.
//
// Los puntos iniciales son la esquina mínima de cada tramo (§1, «Punto inicial»). El
// margen no necesita el suyo: la pieza más ancha que el tramo se centra sola
// (Section.centeredZ), sin importar la z del punto.
func newPacker(c Container, constraints []constraint) *packer {
	p := &packer{
		sections:     c.Sections,
		maxPayloadKG: c.MaxPayloadKG,
		constraints:  constraints,
		plan:         NewLoadPlan(c.ID),
	}

	for _, s := range c.Sections {
		p.points = append(p.points, Point{XMM: s.XMM, YMM: s.YMM, ZMM: s.ZMM})
	}
	p.points = sortPoints(p.points)

	// Go: &packer{...} crea el struct y regresa su dirección. Go lo guarda en
	// un lugar que sigue vivo después de que newPacker termina, así que
	// regresar la dirección es seguro (capítulo 06).
	return p
}

// sectionAt regresa el número del tramo donde cae xMM: el último que empieza ahí o
// antes. Los puntos y las piezas siempre están dentro de alguno.
func (p *packer) sectionAt(xMM int64) int {
	i := len(p.sections) - 1
	for i > 0 && xMM < p.sections[i].XMM {
		i--
	}
	return i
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
// válida dentro de su tramo nominal, recorriendo los puntos en orden (x, y, z) y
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
// Con varios tramos no cambia nada: los puntos del de adelante tienen una x menor,
// así que se llena primero, y candidatesIn no deja que una pieza se salga de su
// tramo (ADR-0037).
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

	// furthest es cuántas restricciones cumplió, a lo más, una candidata
	// rechazada; −1 mientras no se haya rechazado ninguna.
	furthest := -1
	reason = ReasonNoSpaceAvailable

	for _, pt := range p.points {
		n := p.sectionAt(pt.XMM)
		for _, c := range it.candidatesIn(pt, p.sections[n], orientations) {
			next := it.placedAt(c.Box, n)
			if p.overlaps(next) {
				continue
			}
			if passed, rejected := p.checkConstraints(next); rejected != "" {
				if passed > furthest {
					furthest, reason = passed, rejected
				}
				continue
			}
			if c.Box.ContainedIn(p.sections[n].Box()) {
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

// overlaps dice si next se encima con alguna pieza colocada (§2, regla 3). La 1 y
// la 2 ya las garantizan precheckItem y candidatesIn; la 4 y la 5 son
// restricciones (minSupport y stacking).
func (p *packer) overlaps(next placedPiece) bool {
	for _, q := range p.placed {
		if next.box.Intersects(q.box) {
			return true
		}
	}
	return false
}

// place coloca la unidad u en la candidata cand: la agrega al plan y a las
// cajas colocadas, suma su peso y volumen, y actualiza los puntos extremos.
func (p *packer) place(u unit, cand Candidate, oog bool) {
	b := cand.Box
	n := p.sectionAt(b.XMM)

	p.plan.AddPlacement(Placement{
		ItemID:      u.item.ID,
		Instance:    u.number,
		SectionID:   p.sections[n].ID,
		XMM:         b.XMM,
		YMM:         b.YMM,
		ZMM:         b.ZMM,
		DXMM:        b.DXMM,
		DYMM:        b.DYMM,
		DZMM:        b.DZMM,
		Orientation: cand.Orientation,
		OutOfGauge:  oog,
	})
	p.placed = append(p.placed, u.item.placedAt(b, n))
	p.noFit = "" // cambió lo colocado: lo que no cabía puede caber ahora
	p.loadedKG += u.item.WeightKG
	p.loadedVolumeMM3 += b.DXMM * b.DYMM * b.DZMM
	if oog {
		p.outOfGauge++
	}

	p.addPoints(b)
}

// shiftLoad recorre la carga de cada tramo hacia la puerta lo que pida una restricción
// (loadShifter). Se llama una vez, con la pasada terminada: los puntos extremos no
// se recorren, así que después ya no se puede colocar nada.
func (p *packer) shiftLoad() {
	for _, c := range p.constraints {
		shifter, ok := c.(loadShifter)
		if !ok {
			continue
		}
		shifts := shifter.Shift(p.placed)
		for i := range p.placed {
			shift := shifts[p.placed[i].section]
			p.placed[i].box.XMM += shift
			p.plan.Placements[i].XMM += shift
		}
	}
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
//  3. Se descartan los que quedan fuera del tramo de b o dentro de una caja, y se
//     quitan los puntos viejos que b tapó.
//  4. Se ordena la lista y se quitan los repetidos.
//
// Una caja que rebasa por la izquierda empieza antes del tramo: sus esquinas F y A
// se toman donde empieza el tramo. Si no, sus proyecciones hacia abajo y hacia el
// fondo caerían en el margen y se perderían.
func (p *packer) addPoints(b Box) {
	// nominal es la caja de su tramo sin margen: ahí viven los puntos extremos.
	nominal := p.sections[p.sectionAt(b.XMM)].Box()
	left := max(b.ZMM, nominal.ZMM)
	front := Point{XMM: b.maxX(), YMM: b.YMM, ZMM: left}
	above := Point{XMM: b.XMM, YMM: b.maxY(), ZMM: left}
	side := Point{XMM: b.XMM, YMM: b.YMM, ZMM: b.maxZ()}

	// Go: una lista literal de structs; cada elemento es un Point.
	fresh := []Point{
		p.projectDown(front, nominal), p.projectLeft(front, nominal),
		p.projectBack(above, nominal), p.projectLeft(above, nominal),
		p.projectBack(side, nominal), p.projectDown(side, nominal),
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
		if p.usable(q, nominal) {
			p.points = append(p.points, q)
		}
	}

	p.points = sortPoints(p.points)
}

// usable dice si el punto q sirve: dentro de nominal, el tramo sin su margen (con rango
// semiabierto, así que un punto justo en la pared de enfrente, arriba o a la
// derecha no sirve) y fuera de todas las cajas colocadas.
func (p *packer) usable(q Point, nominal Box) bool {
	if !nominal.containsPoint(q) {
		return false
	}
	for _, c := range p.placed {
		if c.box.containsPoint(q) {
			return false
		}
	}
	return true
}

// projectDown baja el punto q (en −y) hasta el piso del tramo nominal o hasta la
// cara de arriba de la caja más alta que tenga debajo (§1, «Proyección»).
//
// Una caja está «debajo» si su cara de arriba no pasa de q (maxY ≤ q.y) y su
// rango en x y en z contiene a q, con rango semiabierto.
func (p *packer) projectDown(q Point, nominal Box) Point {
	floor := nominal.YMM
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
func (p *packer) projectBack(q Point, nominal Box) Point {
	wall := nominal.XMM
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
// izquierda del tramo o hasta la cara derecha de la caja más cercana que tenga a
// su izquierda.
func (p *packer) projectLeft(q Point, nominal Box) Point {
	wall := nominal.ZMM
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
