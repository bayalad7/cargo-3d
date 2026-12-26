package main

import (
	"fmt"          // armar los ids
	"math/rand/v2" // números al azar (v2: la versión actual del paquete)
	"slices"       // voltear el orden de los tramos

	"github.com/bayalad7/cargo-3d/backend/internal/engine"
)

// randomInput crea la entrada al azar número n (desde 1) de una semilla.
//
// # Cómo funciona
//
// Elige uno de tres equipos y de 1 a 8 tipos de pieza. Los rangos están
// escogidos para que aparezcan todas las situaciones que el motor distingue:
// equipos con puerta, plataformas con margen, tramos que no empiezan en el
// origen, piezas que no caben, que no pasan por la puerta o que agotan el peso,
// giros limitados, piezas que no aceptan nada encima o solo cierto peso,
// varios mínimos de apoyo, varias paradas, límites de peso por eje y piezas
// indivisibles.
// TestRandomBankCoversTheHardSituations comprueba que de verdad aparecen.
//
// # Por qué así
//
// En la sesión 1.4.2, 300 entradas al azar mostraron dos reglas mal puestas
// que los fixtures no veían (P-036): los fixtures prueban lo que se nos ocurrió.
// Son 8 000 porque hay errores raros: el de la pieza no apilable que entra
// debajo de otra (ADR-0028) salió en 11 de 24 000 y con 300 no se vio.
//
// # Nota de aprendizaje: azar repetible
//
// rand.NewPCG crea un generador que, con las mismas dos semillas, da siempre la
// misma secuencia. Usar n como segunda semilla hace que cada entrada tenga su
// propio generador: la número 137 es igual aunque se pidan 200 o 1 000. Las
// funciones sueltas del paquete (rand.IntN) no sirven aquí: empiezan distinto
// en cada corrida y un error no se podría repetir.
func randomInput(seed uint64, n int) engine.EngineInput {
	rng := rand.New(rand.NewPCG(seed, uint64(n)))

	container := randomContainer(rng)
	container.ID = fmt.Sprintf("random-%04d", n)

	// Aquí cada elemento se llena por su índice: "for _, item := range" daría
	// una copia y los cambios se perderían (capítulo 05).
	items := make([]engine.CargoItem, between(rng, 1, 8))
	for i := range items {
		items[i] = randomItem(rng, i+1)
	}
	in := engine.EngineInput{SchemaVersion: engine.Version, Container: container, Items: items}

	// Va al final para que el equipo y las piezas de cada número sigan siendo
	// los mismos que antes de que existiera este campo.
	if oneIn(rng, 2) {
		in.MinSupportPercent = new(between(rng, 1, 100))
	}
	// También al final, por lo mismo: una de cada tres piezas tiene un límite de
	// peso encima, que a veces es 0.
	for i := range in.Items {
		if oneIn(rng, 3) {
			in.Items[i].MaxLoadOnTopKG = new(max(0, between(rng, -100, 1200)))
		}
	}
	// Y las paradas: una de cada dos cargas baja en hasta tres, y una de cada cinco
	// piezas de esas no dice en cuál.
	if oneIn(rng, 2) {
		for i := range in.Items {
			if !oneIn(rng, 5) {
				in.Items[i].DeliverySequence = new(between(rng, 1, 3))
			}
		}
	}
	// Y los ejes, en una de cada tres: el apoyo delantero puede quedar antes del
	// tramo, como en un camión rígido, y los máximos van de holgados a no alcanzar.
	if oneIn(rng, 3) {
		section := in.Container.Sections[0]
		limit := func() int64 { return max(1, in.Container.MaxPayloadKG*between(rng, 5, 90)/100) }
		in.Container.AxleSupports = []engine.AxleSupport{
			{ID: "front", XMM: section.XMM + between(rng, -1500, 1500), MaxLoadKG: limit()},
			{ID: "rear", XMM: section.XMM + section.LengthMM*between(rng, 55, 100)/100, MaxLoadKG: limit()},
		}
	}
	// Y las indivisibles, una de cada dos piezas: sin eso, nada usaría el margen.
	for i := range in.Items {
		in.Items[i].Indivisible = oneIn(rng, 2)
	}
	// Y los tramos: de los equipos sin puerta que miden 6 m o más, la mitad tiene dos
	// o tres. En uno más corto casi ninguna pieza grande cabría en su parte.
	if whole := in.Container.Sections[0]; in.Container.Door == nil && whole.LengthMM >= 6000 && oneIn(rng, 2) {
		in.Container.Sections = splitSection(rng, whole, between(rng, 2, 3))
	}
	return in
}

// splitSection parte un tramo a lo largo en count partes iguales, como las de una
// plataforma escalonada: cada una con el piso a su altura y todas hasta el mismo alto.
// A veces queda un hueco entre dos, y a veces vienen de atrás hacia adelante.
func splitSection(rng *rand.Rand, whole engine.Section, count int64) []engine.Section {
	sections := make([]engine.Section, count)
	for i := range sections {
		s := whole // copia del tramo; las partes comparten su margen, que no cambia
		step := between(rng, 0, 900)
		s.ID = fmt.Sprintf("part-%d", i+1)
		s.LengthMM = whole.LengthMM / count
		s.XMM += s.LengthMM * int64(i)
		s.YMM += step
		s.HeightMM -= step
		if oneIn(rng, 3) {
			s.LengthMM -= between(rng, 1, 300)
		}
		sections[i] = s
	}
	if oneIn(rng, 4) {
		slices.Reverse(sections)
	}
	return sections
}

// randomContainer elige un equipo: contenedor con puerta, plataforma con margen
// de sobredimensión o equipo abierto por arriba, sin puerta ni margen.
func randomContainer(rng *rand.Rand) engine.Container {
	section := engine.Section{
		ID:       "main",
		LengthMM: between(rng, 3000, 13500),
		WidthMM:  between(rng, 2000, 2600),
		HeightMM: between(rng, 1800, 2900),
	}
	// Uno de cada tres tramos no empieza en el origen, como la abertura del
	// techo de un open top: atrapa a quien confunda coordenadas del tramo con
	// las del equipo.
	if oneIn(rng, 3) {
		section.XMM = between(rng, 1, 500)
		section.YMM = between(rng, 1, 1500)
		section.ZMM = between(rng, 1, 200)
	}

	// Una de cada dos cargas tiene un límite de peso bajo, para que se agote.
	maxPayload := between(rng, 15000, 30000)
	if oneIn(rng, 2) {
		maxPayload = between(rng, 800, 6000)
	}
	container := engine.Container{MaxPayloadKG: maxPayload}

	// El contrato no admite puerta y margen a la vez (ADR-0017).
	switch rng.IntN(3) {
	case 0:
		// La puerta puede ser más chica o un poco más grande que el interior.
		container.Door = &engine.Door{
			WidthMM:  section.WidthMM - between(rng, -50, 400),
			HeightMM: section.HeightMM - between(rng, -50, 400),
		}
	case 1:
		section.Overhang = &engine.Overhang{
			// Go: new(valor) da un puntero a ese valor (desde Go 1.26). Los
			// márgenes son *int64: nil es «no vino» (capítulo 06).
			TopMM:   new(between(rng, 0, 800)),
			LeftMM:  new(between(rng, 0, 400)),
			RightMM: new(between(rng, 0, 400)),
		}
	}
	container.Sections = []engine.Section{section}
	return container
}

// randomItem crea el tipo de pieza número n (desde 1).
func randomItem(rng *rand.Rand, n int) engine.CargoItem {
	item := engine.CargoItem{
		ID:       fmt.Sprintf("item-%d", n),
		LengthMM: between(rng, 200, 1800),
		WidthMM:  between(rng, 200, 1500),
		HeightMM: between(rng, 200, 1500),
		WeightKG: between(rng, 1, 400),
		Quantity: between(rng, 1, 15),
	}
	// Una de cada seis es grande: algunas rebasan, otras no pasan por la puerta
	// y otras no caben.
	if oneIn(rng, 6) {
		item.LengthMM = between(rng, 1800, 5000)
		item.WidthMM = between(rng, 1800, 3000)
		item.HeightMM = between(rng, 1500, 3200)
		item.Quantity = between(rng, 1, 2)
	}
	// Una de cada diez pesa mucho: a veces, más que el máximo del equipo.
	if oneIn(rng, 10) {
		item.WeightKG = between(rng, 2000, 8000)
	}

	if oneIn(rng, 3) {
		item.Stackable = new(false)
	}
	if oneIn(rng, 2) {
		all := []engine.Orientation{
			engine.OrientationLWH, engine.OrientationWLH, engine.OrientationLHW,
			engine.OrientationHLW, engine.OrientationWHL, engine.OrientationHWL,
		}
		// Shuffle revuelve la lista llamando a la función que intercambia dos
		// elementos; quedarse con los primeros da un subconjunto al azar.
		rng.Shuffle(len(all), func(i, j int) { all[i], all[j] = all[j], all[i] })
		item.AllowedOrientations = all[:between(rng, 1, 5)]
	}
	return item
}

// between da un entero al azar de low a high, incluidos los dos.
func between(rng *rand.Rand, low, high int64) int64 {
	// Int64N(n) da de 0 a n − 1; por eso el + 1.
	return low + rng.Int64N(high-low+1)
}

// oneIn da true, en promedio, una de cada n veces.
func oneIn(rng *rand.Rand, n int) bool {
	return rng.IntN(n) == 0
}
