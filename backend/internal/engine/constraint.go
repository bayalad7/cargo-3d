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

// placedAt arma la placedPiece de una unidad de la pieza c puesta en box.
func (c CargoItem) placedAt(box Box) placedPiece {
	return placedPiece{box: box, weightKG: c.WeightKG, maxOnTopKG: c.maxOnTopKG()}
}

// activeConstraints regresa las restricciones que aplican a la entrada in al
// acomodar en el tramo section, en el orden en que se consultan. El orden
// importa: decide el motivo de una pieza que no se coloca (packer.best).
//
// El apilado solo entra si alguna pieza tiene límite: sin ninguno nunca
// rechazaría nada, y preguntar cuesta tiempo.
func activeConstraints(in EngineInput, section Section) []constraint {
	active := []constraint{
		minSupport{percent: in.supportPercent(), floorYMM: section.YMM},
	}
	// Go: ContainsFunc pregunta si algún elemento cumple la función.
	if slices.ContainsFunc(in.Items, func(it CargoItem) bool { return it.maxOnTopKG() != noTopLimit }) {
		active = append(active, stacking{})
	}
	return active
}
