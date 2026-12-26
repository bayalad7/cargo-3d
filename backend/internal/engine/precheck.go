package engine

// itemCheck es el resultado de revisar una pieza antes de acomodarla: o el
// motivo por el que ninguna de sus unidades puede entrar, o las orientaciones
// con las que sí vale la pena buscarle lugar.
//
// Todas las unidades de una pieza son iguales, así que la revisión se hace UNA
// vez por pieza, no por unidad (docs/src/conceptos/puntos-extremos.md §5).
type itemCheck struct {
	// reason es el motivo por el que la pieza no entra (EXCEEDS_DIMENSIONS,
	// EXCEEDS_DOOR o EXCEEDS_MAX_WEIGHT). Vacío ("") si sí puede entrar.
	reason UnplacedReason

	// useful son las orientaciones permitidas que caben en el tramo (con su
	// margen, si la pieza es indivisible) y pasan por la puerta, en el orden de
	// la pieza. Vacío si reason no lo está.
	useful []Orientation
}

// precheckItem revisa si la pieza it puede entrar en el equipo c y con qué
// orientaciones.
//
// # Cómo funciona
//
// Los motivos se revisan en el orden del contrato y gana el primero que se
// cumpla (UnplacedReason, ADR-0016):
//
//  1. EXCEEDS_DIMENSIONS: ninguna orientación permitida cabe en el tramo; si la
//     pieza es indivisible, ni con su margen.
//  2. EXCEEDS_DOOR: alguna cabe, pero ninguna de las que caben pasa por la
//     puerta (dz ≤ ancho y dy ≤ alto de la puerta; la pieza entra a lo largo
//     de x).
//  3. EXCEEDS_MAX_WEIGHT: una sola unidad pesa más que maxPayloadKg.
//
// Si la pieza pasa las tres, regresa sus orientaciones útiles.
//
// # Por qué así
//
// Lo que se decide aquí no depende de dónde estén las demás piezas, así que
// se calcula una sola vez y vale para todas las variantes de Optimize. Las
// orientaciones útiles se le dan a candidatesIn: así nunca se prueba en un
// punto una orientación que no pasaría por la puerta.
//
// Recorre todos los tramos, aunque hoy el contrato acepta uno
// solo (los equipos de varios tramos llegan en la sesión 2.1.6).
func precheckItem(c Container, it CargoItem) itemCheck {
	// fits son las orientaciones que caben en algún tramo; useful, las que
	// además pasan por la puerta. Las dos empiezan nil (vacías).
	var fits, useful []Orientation

	for _, o := range it.Orientations() {
		d, ok := it.RotatedDimensions(o)
		if !ok {
			// Una orientación desconocida no llega aquí (Validate la
			// rechaza); si llegara, se salta en vez de detener el motor.
			continue
		}

		// ¿Cabe en algún tramo? spaceFor incluye el margen solo si la pieza lo
		// puede usar: entonces viaja sobredimensionada, pero cabe.
		inside := false
		for _, s := range c.Sections {
			space := s.spaceFor(d, it.Indivisible)
			if d.DXMM <= space.DXMM && d.DYMM <= space.DYMM && d.DZMM <= space.DZMM {
				inside = true
				// Go: break sale del ciclo más cercano (el de los tramos); el
				// de las orientaciones sigue.
				break
			}
		}
		if !inside {
			continue
		}
		fits = append(fits, o)

		// Un equipo sin puerta (plataforma abierta) no limita el paso: Door
		// es un puntero y nil significa "no vino".
		if c.Door == nil || (d.DZMM <= c.Door.WidthMM && d.DYMM <= c.Door.HeightMM) {
			useful = append(useful, o)
		}
	}

	// Go: switch sin expresión revisa cada case de arriba abajo y entra al
	// primero que es verdadero; es la forma clara de escribir "el primer
	// motivo que se cumpla".
	switch {
	case len(fits) == 0:
		return itemCheck{reason: ReasonExceedsDimensions}
	case len(useful) == 0:
		return itemCheck{reason: ReasonExceedsDoor}
	case it.WeightKG > c.MaxPayloadKG:
		return itemCheck{reason: ReasonExceedsMaxWeight}
	}

	return itemCheck{useful: useful}
}
