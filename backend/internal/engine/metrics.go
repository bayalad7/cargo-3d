package engine

// computeMetrics calcula el resumen del plan (Metrics, contrato «Metrics») a
// partir del equipo c, las piezas de la entrada y las colocaciones y no
// colocadas de plan.
//
// # Cómo funciona
//
//   - placedCount: cuántas colocaciones hay.
//   - unplacedCount: la suma de quantity de los grupos de no colocadas.
//   - outOfGaugeCount: las colocaciones que rebasan el tramo nominal.
//   - loadedWeightKg: el peso de las unidades colocadas. Placement no trae
//     el peso, así que se busca por el id de la pieza.
//   - loadedVolumeMm3: la suma de dx·dy·dz de las colocaciones.
//   - volumeUtilization: loadedVolumeMm3 entre el volumen NOMINAL de los
//     tramos (Container.Volume, sin el margen de overhang). Puede pasar de 1
//     si hay piezas que rebasan y ocupan el margen.
//   - weightUtilization: loadedWeightKg entre maxPayloadKg (de 0 a 1).
//   - axleLoads: la carga de cada apoyo del equipo, si los trae (axles.go).
//
// # Por qué así
//
// Las ocupaciones son FRACCIONES (0.1856, no 18.56), como pide el contrato;
// convertirlas a porcentaje le toca a quien las muestra.
//
// Se calculan desde el plan y no desde las sumas del algoritmo (packer), para
// que salgan igual sin importar cómo se armó el plan: la misma función sirve
// para revisar los ejemplos del contrato.
//
// Si un denominador es 0 (Validate ya lo impide), la ocupación sale en 0: una
// división de float64 entre 0 daría +Inf o NaN, y encoding/json no puede
// escribir ninguno de los dos.
func computeMetrics(c Container, items []CargoItem, plan LoadPlan) Metrics {
	// weightOf da el peso de UNA unidad de cada pieza, por id.
	weightOf := make(map[string]int64, len(items))
	for _, it := range items {
		weightOf[it.ID] = it.WeightKG
	}

	// Go: m nace con todos sus campos en su valor cero (0 y 0.0); solo se
	// suman encima.
	var m Metrics

	// Go: len regresa un int; el campo es int64, así que hay que convertirlo.
	// Go no convierte entre tipos numéricos por su cuenta, ni siquiera de int
	// a int64.
	m.PlacedCount = int64(len(plan.Placements))

	for _, pl := range plan.Placements {
		m.LoadedWeightKG += weightOf[pl.ItemID]
		// Placement.Volume es dx·dy·dz. Las colocaciones no se traslapan y
		// caben en el tramo con su margen, así que la suma es a lo más el
		// volumen de ese espacio. El tramo más grande del contrato mide
		// 30 000 × 3 000 × 4 250 mm; con el margen máximo (1 000 a cada lado y
		// 2 000 arriba), 30 000 × 5 000 × 6 250 ≈ 9,4 × 10¹¹ mm³: lejos del
		// máximo de int64 (9,2 × 10¹⁸) y de 2⁵³ (≈ 9 × 10¹⁵).
		m.LoadedVolumeMM3 += pl.Volume()
		if pl.OutOfGauge {
			m.OutOfGaugeCount++
		}
	}

	for _, u := range plan.Unplaced {
		m.UnplacedCount += u.Quantity
	}

	m.VolumeUtilization = fraction(m.LoadedVolumeMM3, c.Volume())
	m.WeightUtilization = fraction(m.LoadedWeightKG, c.MaxPayloadKG)
	m.AxleLoads = axleLoads(c.AxleSupports, plan.Placements, weightOf)

	return m
}

// fraction regresa part entre whole como float64, o 0 si whole no es
// positivo.
//
// Go: «part / whole» con dos int64 es una división ENTERA, que trunca:
// 10 000 / 28 130 da 0. Hay que convertir antes a float64 para obtener
// 0,3555. float64 guarda exactos los enteros hasta 2⁵³ (unos 9 × 10¹⁵); los
// volúmenes y pesos del motor quedan muy abajo, así que la conversión no
// pierde nada (capítulo 02 de la guía).
func fraction(part, whole int64) float64 {
	if whole <= 0 {
		return 0
	}
	return float64(part) / float64(whole)
}
