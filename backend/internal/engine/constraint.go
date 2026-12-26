package engine

import "slices"

// placedPiece es una pieza en su lugar: su caja y lo que las restricciones
// necesitan saber de ella.
//
// Se recorre millones de veces por plan, así que solo lleva lo que alguna regla
// usa: guardar aquí la pieza completa (CargoItem) hizo el motor un 50 % más
// lento en el prototipo de la sesión 2.1.1.
type placedPiece struct {
	box        Box
	weightKG   int64
	maxOnTopKG int64 // cuánto aguanta encima; noTopLimit si no tiene límite
	stop       int64 // en qué parada baja; noStop si no lo dice

	// section es el número del tramo donde está, en Container.Sections.
	//
	// Es un número y no un puntero al tramo: con él, cada restricción guarda por
	// tramo solo el dato que usa (su piso, dónde termina).
	section int
}

// constraint es una regla del patio que la carga debe cumplir
// (docs/src/conceptos/restricciones.md, ADR-0035).
//
// # Cómo funciona
//
// El algoritmo propone un lugar para una pieza y le pregunta a cada
// restricción si la carga seguiría siendo válida. load son las piezas ya
// colocadas y next, la que se quiere agregar; next ya está dentro del equipo y
// no se encima con ninguna.
//
// Check regresa por qué no se puede, o "" si se puede. Tiene que revisar los dos
// sentidos: qué le pasa a next y qué les pasa a las que ya estaban, porque una
// pieza puede entrar en el hueco que quedó debajo de otra.
//
// # Por qué así
//
// Check no guarda nada entre llamadas: con los mismos datos da la misma
// respuesta. De eso depende packer.noFit, y permite que todas las pasadas usen
// la misma restricción.
type constraint interface {
	Check(load []placedPiece, next placedPiece) UnplacedReason
}

// unitSorter es una interfaz OPCIONAL: la cumple una restricción que, además de
// rechazar lugares, necesita que las piezas se coloquen en cierto orden.
//
// # Por qué así
//
// Rechazar no alcanza para la entrega: si lo primero en bajar se coloca primero,
// se va al fondo y ya no se puede poner nada delante (CS-022: 8 de 24). Las otras
// restricciones no la cumplen y no cargan con un método vacío.
type unitSorter interface {
	// Compare dice cuál unidad se coloca antes, como un unitOrder. Cero deja la
	// decisión a la estrategia de la variante.
	Compare(a, b unit) int
}

// sorterOf busca en constraints la que pide un orden de colocación. Regresa nil
// si ninguna lo pide.
//
// Go: c.(unitSorter) es una aserción de tipo hacia otra INTERFAZ: pregunta si lo
// que hay dentro de c también tiene el método Compare (capítulo 07, §8).
func sorterOf(constraints []constraint) unitSorter {
	for _, c := range constraints {
		if sorter, ok := c.(unitSorter); ok {
			return sorter
		}
	}
	return nil
}

// loadShifter es otra interfaz OPCIONAL: la cumple una restricción que acepta un
// plan a condición de recorrer la carga hacia la puerta.
//
// # Por qué así
//
// Los ejes la necesitan: el algoritmo acomoda desde la nariz, y ahí una carga
// corta y pesada recarga el apoyo delantero (CS-023: 2 rollos de 3).
//
// Si todas las piezas de un tramo avanzan lo mismo, no cambia el apoyo, ni el
// apilado, ni la entrega. Y cada tramo puede avanzar distinto, porque dos piezas de
// tramos distintos nunca comparten largo: ninguna sostiene a la otra ni le tapa un
// lado (ADR-0037).
type loadShifter interface {
	// Shift dice cuántos milímetros hay que recorrer hacia la puerta la carga de
	// cada tramo para que load cumpla. Ceros si ya cumple donde está.
	Shift(load []placedPiece) [maxSections]int64
}

// placedAt arma la placedPiece de una unidad de la pieza c puesta en box, en el
// tramo número section.
func (c CargoItem) placedAt(box Box, section int) placedPiece {
	return placedPiece{box: box, weightKG: c.WeightKG, maxOnTopKG: c.maxOnTopKG(), stop: c.stop(), section: section}
}

// activeConstraints regresa las restricciones que aplican a la entrada in, en el
// orden en que se consultan. El orden importa: decide el motivo de una pieza que no se coloca (packer.best).
//
// El apilado solo entra si alguna pieza tiene límite, y la entrega, si hay más de
// una parada: si no, nunca rechazarían nada, y preguntar cuesta tiempo. Los ejes,
// si el equipo trae sus apoyos.
func activeConstraints(in EngineInput) []constraint {
	// Lo que las restricciones usan de cada tramo, por su número. Go: son arreglos
	// ([maxSections]int64), no slices: el tamaño es parte del tipo y se copian
	// completos al asignarlos, así que nadie comparte memoria. Los tramos que el
	// equipo no tiene se quedan en 0.
	var floorsYMM, endsXMM [maxSections]int64
	for i, s := range in.Container.Sections {
		floorsYMM[i], endsXMM[i] = s.YMM, s.Box().maxX()
	}

	active := []constraint{
		minSupport{percent: in.supportPercent(), floorsYMM: floorsYMM},
	}
	// Go: ContainsFunc pregunta si algún elemento cumple la función.
	if slices.ContainsFunc(in.Items, func(it CargoItem) bool { return it.maxOnTopKG() != noTopLimit }) {
		active = append(active, stacking{})
	}
	if hasSeveralStops(in.Items) {
		active = append(active, delivery{hasDoor: in.Container.Door != nil})
	}
	// Validate ya revisó que sean dos y que el del frente vaya primero.
	if supports := in.Container.AxleSupports; len(supports) == 2 {
		active = append(active, axleLimits{front: supports[0], rear: supports[1], endsXMM: endsXMM})
	}
	return active
}
