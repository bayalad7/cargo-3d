package engine

// axleLimits es la restricción de peso por eje: ninguno de los dos apoyos del
// equipo carga más que su máximo (docs/src/conceptos/restricciones.md, «Peso por
// eje»).
//
// # Cómo funciona
//
// El equipo descansa en dos puntos, como una tabla sobre dos caballetes. Una
// pieza carga más el apoyo que tiene más cerca:
//
//	carga en el trasero  = suma de peso × (centro − xDelantero) / (xTrasero − xDelantero)
//	carga en el delantero = peso total − carga en el trasero
//
// # Por qué así
//
// Los límites llegan resueltos en MaxLoadKG. El motor no conoce la NOM-012, igual
// que con MaxPayloadKG (ADR-0016).
//
// Todo se compara con enteros, multiplicando en lugar de dividir: así un límite
// exacto se cumple y un kilo de más no.
type axleLimits struct {
	front, rear AxleSupport
	endsXMM     [maxSections]int64 // dónde termina cada tramo: su carga no se recorre más allá
}

// Además de constraint, axleLimits cumple la interfaz opcional loadShifter.
var (
	_ constraint  = axleLimits{}
	_ loadShifter = axleLimits{}
)

// axleTotals son las sumas de una carga que hacen falta para saber cuánto recibe
// cada apoyo.
type axleTotals struct {
	weightKG int64
	moment   int64 // suma de momentAt

	// sections es lo que hace falta de cada tramo para recorrer su carga.
	sections [maxSections]struct {
		weightKG int64
		maxXMM   int64 // dónde termina su pieza más cercana a la puerta
	}
}

// add suma una pieza.
func (t *axleTotals) add(p *placedPiece, frontXMM int64) {
	t.weightKG += p.weightKG
	t.moment += momentAt(p.box, p.weightKG, frontXMM)

	// Go: &t.sections[…] da la dirección del elemento. Sin &, s sería una copia y
	// las sumas se perderían (capítulo 06).
	s := &t.sections[p.section]
	s.weightKG += p.weightKG
	s.maxXMM = max(s.maxXMM, p.box.maxX())
}

// momentAt regresa el peso por el DOBLE de la distancia del apoyo delantero al
// centro de la caja b. Es negativo si el centro queda delante del apoyo.
//
// Va al doble porque el centro de una caja de largo impar cae en medio milímetro,
// y así se queda en enteros. Con los límites del contrato no pasa de 4 × 10¹⁰: ni
// se acerca al máximo de int64.
func momentAt(b Box, weightKG, frontXMM int64) int64 {
	return weightKG * (2*b.XMM + b.DXMM - 2*frontXMM)
}

// Check regresa AXLE_LIMIT_EXCEEDED si, con next, no hay forma de recorrer la
// carga hacia la puerta para que los dos apoyos cumplan.
func (a axleLimits) Check(load []placedPiece, next placedPiece) UnplacedReason {
	totals := a.totalsOf(load)
	totals.add(&next, a.front.XMM)
	if _, ok := a.shiftFor(totals); !ok {
		return ReasonAxleLimitExceeded
	}
	return ""
}

// Shift regresa cuánto recorrer la carga de cada tramo para que load cumpla. Es para
// una carga que Check ya aceptó.
func (a axleLimits) Shift(load []placedPiece) [maxSections]int64 {
	shifts, _ := a.shiftFor(a.totalsOf(load)) // Check ya la aceptó: ok es true
	return shifts
}

// totalsOf suma las piezas de load para este par de apoyos.
func (a axleLimits) totalsOf(load []placedPiece) axleTotals {
	var totals axleTotals
	for i := range load {
		totals.add(&load[i], a.front.XMM)
	}
	return totals
}

// shiftFor busca cuánto recorrer la carga de cada tramo para dejar a los dos apoyos
// dentro de su límite; ok es false si no se puede.
//
// # Cómo funciona
//
// Al recorrer la carga, su peso pasa del apoyo delantero al trasero, siempre al mismo
// ritmo. Se empieza por el último tramo y se recorre solo lo que falta para aliviar al
// delantero; si no alcanza el espacio, sigue el tramo anterior. Con un tramo, ese
// corrimiento es también el que menos carga al trasero: si con ese se pasa, ningún
// otro sirve. Por eso basta una cuenta, sin probar milímetro por milímetro.
//
// # Por qué así
//
// Recorrer todos los tramos lo mismo dejaría que uno lleno detuviera a los demás. Y
// el de adelante casi siempre está lleno, porque es el primero que se ocupa
// (ADR-0037).
//
// Con varios tramos la cuenta puede rechazar una carga que sí tenía solución. Se
// avanza de milímetro en milímetro y el último casi siempre alivia un poco de más: a
// lo más, lo que cambia un tramo al avanzar 1 mm, unos kilos. Otra combinación podría
// quedar más justa; no vale la pena buscarla.
func (a axleLimits) shiftFor(t axleTotals) (shifts [maxSections]int64, ok bool) {
	span := 2 * (a.rear.XMM - a.front.XMM) // al doble, igual que momentAt

	// excess es lo que le sobra al apoyo delantero, multiplicado por span.
	excess := (t.weightKG-a.front.MaxLoadKG)*span - t.moment
	moment := t.moment
	for i := maxSections - 1; i >= 0 && excess > 0; i-- {
		s := t.sections[i]
		if s.weightKG == 0 {
			continue // sin carga no hay nada que recorrer
		}
		perMM := 2 * s.weightKG // lo que pasa de un apoyo al otro por milímetro
		shifts[i] = min(ceilDiv(excess, perMM), a.endsXMM[i]-s.maxXMM)
		excess -= shifts[i] * perMM
		moment += shifts[i] * perMM
	}
	return shifts, excess <= 0 && moment <= a.rear.MaxLoadKG*span
}

// axleLoads calcula cuánta carga recibe cada apoyo con las colocaciones del plan,
// o nil si el equipo no trae apoyos. weightOf da el peso de una unidad por id.
//
// # Por qué así
//
// El delantero es el total menos el trasero ya redondeado: las dos cargas siempre
// suman el peso del plan. Y como los límites son enteros, redondear al kilo más
// cercano nunca hace que una carga que cumple parezca que se pasa.
func axleLoads(supports []AxleSupport, placements []Placement, weightOf map[string]int64) []AxleLoad {
	if len(supports) != 2 {
		return nil
	}
	front, rear := supports[0], supports[1]

	var weight, moment int64
	for _, pl := range placements {
		weight += weightOf[pl.ItemID]
		moment += momentAt(pl.Box(), weightOf[pl.ItemID], front.XMM)
	}
	onRear := roundDiv(moment, 2*(rear.XMM-front.XMM))
	return []AxleLoad{{SupportID: front.ID, LoadKG: weight - onRear}, {SupportID: rear.ID, LoadKG: onRear}}
}

// roundDiv divide a entre b y redondea al entero más cercano; una mitad exacta
// sube. b debe ser positivo.
//
// # Nota de aprendizaje: dividir enteros negativos
//
// En Go, la división de enteros corta hacia CERO, no hacia abajo: 7/2 es 3 y -7/2
// es -3. El residuo lleva el signo del dividendo: -7%2 es -1. Con positivos, cortar
// y redondear hacia abajo es lo mismo, y por eso ceilDiv no necesita cuidarse. Aquí
// a puede ser negativo (la carga le quita peso al apoyo), y hay que restar uno
// cuando hubo residuo negativo.
func roundDiv(a, b int64) int64 {
	// Sumar medio y redondear hacia abajo es redondear al más cercano. Va todo al
	// doble porque b/2 perdería la mitad si b es impar.
	n, d := 2*a+b, 2*b
	q := n / d
	if n%d < 0 {
		q--
	}
	return q
}
