package engine

import (
	"cmp"
	"context"
	"fmt"
	"slices"
)

// variant es una forma de correr la pasada voraz: con qué estrategia se
// ordenan las unidades y si las orientaciones se prueban al revés
// (docs/src/conceptos/puntos-extremos.md §4).
//
// Go: un campo de un struct puede ser de tipo función (order es un unitOrder);
// se usa como cualquier otro campo: v.order(a, b) o sortUnits(units, v.order).
type variant struct {
	// name describe la variante para las pruebas y los mensajes.
	name string

	// order es la estrategia para ordenar las unidades (§3).
	order unitOrder

	// reverseOrientations dice si las orientaciones útiles de cada pieza se
	// prueban en orden inverso.
	reverseOrientations bool
}

// variants son las variantes de la fase 1, en orden de preferencia: si dos
// dan planes igual de buenos, gana la primera (§4).
//
// Una sola pasada no resuelve los casos de dos carriles con giros distintos
// (CS-004, CS-006 y CS-007): la segunda variante prueba primero el giro que la
// primera deja al final. Las dos por área de base se agregaron en la sesión
// 1.4.4: suben la ocupación media de BR1 a BR15 de 79,2 a 79,8 % (P-033). La
// metaheurística del sprint 2.2 reemplaza esta lista.
//
// Las cuatro dejan al final lo que no aguanta nada encima (fragileLast); con
// paradas de entrega, al final de cada parada (variantsFor).
// TestOptimizeVariantsHaveOrders revisa que ninguna traiga una estrategia nil.
var variants = []variant{
	{name: "volumen, orientaciones de la pieza", order: fragileLast(byVolume)},
	{name: "volumen, orientaciones al revés", order: fragileLast(byVolume), reverseOrientations: true},
	{name: "área de base, orientaciones de la pieza", order: fragileLast(byBaseArea)},
	{name: "área de base, orientaciones al revés", order: fragileLast(byBaseArea), reverseOrientations: true},
}

// variantsFor regresa las variantes que se prueban con esa carga: variants o, si
// una restricción pide su propio orden, las que salen de combinarlo.
//
// # Cómo funciona
//
// Con paradas de entrega, cada variante ordena primero por parada. Si además hay
// piezas frágiles, se prueban otras cuatro, con lo frágil de todas las paradas al
// final.
//
// # Por qué así
//
// Ninguno de los dos órdenes gana siempre (sesión 2.1.4). Si la carga cabe
// holgada, ir parada por parada la completa más veces; si hay carga de más, lo
// frágil al final llena mejor, porque queda sobre lo firme de cualquier parada.
func variantsFor(items []CargoItem, constraints []constraint) []variant {
	sorter := sorterOf(constraints)
	if sorter == nil {
		return variants
	}

	list := make([]variant, 0, 2*len(variants))
	for _, v := range variants {
		v.order = sortedBy(sorter, v.order) // v es una copia: variants no cambia
		list = append(list, v)
	}
	if slices.ContainsFunc(items, func(it CargoItem) bool { return it.maxOnTopKG() == 0 }) {
		for _, v := range list[:len(variants)] {
			v.name += ", lo frágil después de todas las paradas"
			v.order = fragileLast(v.order)
			list = append(list, v)
		}
	}
	return list
}

// Optimize acomoda las piezas de in en su equipo y regresa el plan de carga.
//
// # Cómo funciona
//
// Sigue el diseño de docs/src/conceptos/puntos-extremos.md (ADR-0025):
//
//  1. Revisa la entrada con Validate; si es inválida, regresa el error.
//  2. Revisa cada pieza una vez (precheckItem, §5): o un motivo por el que no
//     entra, o sus orientaciones útiles.
//  3. Por cada variante (§4, variantsFor): expande y ordena las unidades (§3) y corre una
//     pasada voraz de puntos extremos (§1 y §2). Si una ya colocó todo sin
//     rebasar, no se prueban las demás.
//  4. Se queda con el mejor plan: más volumen colocado; si empatan, menos
//     unidades que rebasan; si siguen empatados, más peso; al final, la
//     primera variante.
//  5. Revisa que el plan cuadre con la entrada (cada unidad exactamente una
//     vez, colocada o sin colocar); si no, regresa ErrPlanAccounting.
//  6. Recorre la carga de cada tramo hacia la puerta si los ejes lo piden (loadShifter).
//  7. Calcula las métricas del plan (computeMetrics).
//
// # Por qué así
//
// Nunca hace panic: una entrada mala o un error del algoritmo salen como
// error. El resultado es determinista: con la misma entrada, el mismo plan,
// aunque las piezas vengan en otro orden.
//
// # Cómo se detiene
//
// Una carga grande puede tardar más de un minuto (P-041). ctx le pone límite:
// si se cancela o se le acaba el tiempo, Optimize regresa un error que cumple
// errors.Is con context.Canceled o context.DeadlineExceeded, y ningún plan. No
// entrega la mejor variante terminada porque el resultado dependería de qué tan
// rápido corrió (ADR-0029).
//
// # Nota de aprendizaje: context.Context
//
// Un Context lleva la orden de «ya no sigas» desde quien pide un trabajo hasta
// quien lo hace. Por convención es el primer parámetro y se llama ctx. No
// detiene nada por sí mismo: la función tiene que preguntar, con ctx.Err(), y
// salir. Quien no necesita límite pasa context.Background(), que nunca se
// cancela.
func Optimize(ctx context.Context, in EngineInput) (LoadPlan, error) {
	// 1. La entrada puede venir de DecodeInput (ya validada) o armada a mano
	// en Go; se valida aquí también para que Optimize nunca trabaje con
	// datos que no cumplen el contrato. Validar cuesta poco junto al acomodo.
	if err := in.Validate(); err != nil {
		// Go: LoadPlan{} es el valor cero del struct, el «sin plan» que se
		// regresa junto con un error.
		return LoadPlan{}, err
	}

	// Los tramos pueden venir en cualquier orden y el algoritmo los usa del frente
	// hacia la puerta. Go: in es una copia, pero in.Container.Sections apunta a los
	// tramos de quien llamó; por eso se ordena un clon (capítulo 05).
	in.Container.Sections = slices.Clone(in.Container.Sections)
	slices.SortFunc(in.Container.Sections, func(a, b Section) int { return cmp.Compare(a.XMM, b.XMM) })

	// 2. La revisión previa, una vez por pieza. checks se consulta por id; un
	// mapa aquí no afecta el orden del resultado porque solo se lee por llave,
	// nunca se recorre.
	checks := make(map[string]itemCheck, len(in.Items))
	for _, it := range in.Items {
		checks[it.ID] = precheckItem(in.Container, it)
	}

	// Las restricciones no guardan nada entre consultas, así que todas las
	// variantes usan la misma lista.
	constraints := activeConstraints(in)

	// units se expande una sola vez; cada variante ordena su propia copia.
	units := expandUnits(in.Items)

	// 3 y 4. best es el mejor resultado hasta ahora. Go: un puntero nil
	// significa «todavía no hay ninguno».
	var best *packer
	for _, v := range variantsFor(in.Items, constraints) {
		// slices.Clone hace una copia del slice con su propio arreglo de
		// fondo: ordenar la copia no cambia units (capítulo 05).
		ordered := slices.Clone(units)
		sortUnits(ordered, v.order)

		result, err := runPass(ctx, in.Container, constraints, ordered, checks, v.reverseOrientations)
		if err != nil {
			return LoadPlan{}, err
		}
		if best == nil || result.betterThan(best) {
			best = result
		}
		// Go: break sale del ciclo; las variantes que faltan no se corren.
		if best.isUnbeatable(len(units)) {
			break
		}
	}

	// 5. La revisión de cuentas (P-026).
	if err := checkAccounting(in.Items, best.plan); err != nil {
		return LoadPlan{}, err
	}

	// 6. La carga se recorre si los ejes lo piden. Las variantes se comparan sin
	// recorrer: no cambia ni cuántas caben ni cuáles.
	best.shiftLoad()

	// 7. Las métricas, calculadas desde el plan final (metrics.go).
	plan := best.plan
	plan.Metrics = computeMetrics(in.Container, in.Items, plan)

	return plan, nil
}

// runPass corre una pasada voraz: coloca units en ese orden en el equipo c,
// respetando constraints, y regresa el packer con el plan y sus sumas.
//
// checks es la revisión previa de cada pieza (por id); si reverse es true,
// las orientaciones útiles se prueban en orden inverso.
//
// Antes de cada unidad revisa ctx, y si ya se canceló regresa su error. No basta
// con revisarlo entre variantes: una sola pasada puede tardar decenas de
// segundos. Preguntar cuesta unos nanosegundos y colocar una unidad, miles.
func runPass(ctx context.Context, c Container, constraints []constraint, units []unit, checks map[string]itemCheck, reverse bool) (*packer, error) {
	p := newPacker(c, constraints)

	// orientations guarda, por pieza, las orientaciones útiles en el orden de
	// esta variante. Se calcula una vez por pieza, no por unidad.
	orientations := make(map[string][]Orientation, len(checks))
	for id, chk := range checks {
		// Go: recorrer un mapa da las llaves en un orden distinto en cada
		// ejecución, pero aquí solo se llena otro mapa: el orden no importa.
		list := slices.Clone(chk.useful)
		if reverse {
			// slices.Reverse invierte el slice en su lugar; por eso se
			// trabaja sobre la copia y no sobre chk.useful.
			slices.Reverse(list)
		}
		orientations[id] = list
	}

	for _, u := range units {
		// Go: ctx.Err() es nil mientras se pueda seguir; después es
		// context.Canceled o context.DeadlineExceeded. %w lo envuelve para que
		// quien llama lo reconozca con errors.Is (capítulo 04).
		if err := ctx.Err(); err != nil {
			return nil, fmt.Errorf("el cálculo se detuvo: %w", err)
		}
		p.pack(u, orientations[u.item.ID], checks[u.item.ID].reason)
	}

	return p, nil
}

// betterThan dice si el resultado de la pasada p es mejor que el de other
// (§4): más volumen colocado; si empatan, menos unidades que rebasan; si
// siguen empatados, más peso. Si todo empata regresa false, así que se queda
// el que llegó primero.
func (p *packer) betterThan(other *packer) bool {
	if p.loadedVolumeMM3 != other.loadedVolumeMM3 {
		return p.loadedVolumeMM3 > other.loadedVolumeMM3
	}
	if p.outOfGauge != other.outOfGauge {
		return p.outOfGauge < other.outOfGauge
	}
	return p.loadedKG > other.loadedKG
}

// isUnbeatable dice si ninguna otra variante puede superar este resultado:
// colocó las units unidades de la entrada y ninguna rebasa el tramo.
//
// # Por qué así
//
// Con todo colocado, el volumen y el peso ya son los máximos, y con cero
// unidades que rebasan no hay nada que mejorar en betterThan. Otra variante a
// lo más empata, y en un empate gana la primera. Por eso cortar aquí da el
// mismo plan que correr todas (TestStoppingEarlyNeverChangesThePlan).
func (p *packer) isUnbeatable(units int) bool {
	return len(p.plan.Placements) == units && p.outOfGauge == 0
}

// unitKey identifica una unidad: su pieza y cuál de sus unidades es.
type unitKey struct {
	id       string
	instance int64
}

// checkAccounting revisa que plan cuadre con las piezas de la entrada: cada
// unidad aparece exactamente una vez, colocada (con un instance de 0 a
// quantity − 1, sin repetir) o dentro de un grupo de no colocadas, y no
// aparece ninguna pieza que no esté en items.
//
// # Por qué así
//
// Es la solución de P-026. LoadPlan.AddUnplaced ignora una cantidad menor que
// 1 (el contrato no admite grupos vacíos); si el algoritmo se equivocara, una
// unidad podría perderse sin que nadie lo notara. En lugar de cuidar cada
// llamada, se revisa el resultado completo al final: atrapa cualquier unidad
// perdida o repetida, venga de donde venga.
func checkAccounting(items []CargoItem, plan LoadPlan) error {
	// quantity guarda cuántas unidades tiene cada pieza y counted, cuántas
	// se han contado en el plan.
	quantity := make(map[string]int64, len(items))
	counted := make(map[string]int64, len(items))
	for _, it := range items {
		quantity[it.ID] = it.Quantity
	}

	// seen usa un struct como llave de mapa (unitKey). Sirve porque sus dos
	// campos son comparables: dos llaves con la misma pieza e instance son la
	// misma llave (capítulo 05).
	seen := make(map[unitKey]bool)

	for _, pl := range plan.Placements {
		q, ok := quantity[pl.ItemID]
		if !ok {
			return fmt.Errorf("%w: colocó la pieza %q, que no está en la entrada", ErrPlanAccounting, pl.ItemID)
		}
		if pl.Instance < 0 || pl.Instance >= q {
			return fmt.Errorf("%w: la pieza %q tiene %d unidades y colocó la unidad %d", ErrPlanAccounting, pl.ItemID, q, pl.Instance)
		}
		key := unitKey{id: pl.ItemID, instance: pl.Instance}
		if seen[key] {
			return fmt.Errorf("%w: colocó dos veces la unidad %d de la pieza %q", ErrPlanAccounting, pl.Instance, pl.ItemID)
		}
		seen[key] = true
		counted[pl.ItemID]++
	}

	for _, u := range plan.Unplaced {
		if _, ok := quantity[u.ItemID]; !ok {
			return fmt.Errorf("%w: dejó sin colocar la pieza %q, que no está en la entrada", ErrPlanAccounting, u.ItemID)
		}
		if u.Quantity < 1 {
			return fmt.Errorf("%w: un grupo de no colocadas de la pieza %q trae %d unidades", ErrPlanAccounting, u.ItemID, u.Quantity)
		}
		counted[u.ItemID] += u.Quantity
	}

	// Se recorre items (un slice, en orden) y no el mapa, para que si hay
	// varios errores siempre se reporte el mismo primero.
	for _, it := range items {
		if counted[it.ID] != it.Quantity {
			return fmt.Errorf("%w: la pieza %q tiene %d unidades y el plan cuenta %d", ErrPlanAccounting, it.ID, it.Quantity, counted[it.ID])
		}
	}

	return nil
}
