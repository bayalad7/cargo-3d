import type { AxleSupport, CargoItem, Container, EngineInput, LoadPlan, Metrics, Placement, UnplacedReason } from "@cargo-3d/types";
import {
  type Box,
  isInside,
  orientationsOf,
  overlaps,
  rotatedSize,
  sectionBox,
  sectionBoxWithOverhang,
  spaceFor,
  sharedFootprint,
} from "./geometry.ts";
import type { Issue, IssueCode } from "./issue.ts";
import { type ParseResult, parseDocument } from "./schema.ts";

/** Diferencia máxima entre la ocupación del plan y la calculada (el contrato la fija en 0,0001). */
const utilizationTolerance = 1e-4;

/** Parte de la base que debe ir apoyada, en porcentaje, si la entrada no lo dice (`default` del contrato). */
const defaultMinSupportPercent = 70;

/** El peso encima se reparte en gramos: en kilos, el redondeo exageraría lo que cargan las cajas ligeras. */
const gramsPerKg = 1000;

/** Una colocación con lo que hace falta para revisarla. */
interface PlacedPiece {
  /** JSON Pointer de la colocación: `/placements/3`. */
  path: string;
  placement: Placement;
  /** La pieza de la entrada, o `undefined` si el plan inventó el id. */
  item: CargoItem | undefined;
  box: Box;
}

/** Anota un problema del plan. */
type Report = (code: IssueCode, path: string, message: string, relatedPath?: string) => void;

/**
 * Revisa un plan de carga contra la entrada que lo produjo y regresa **todos** los problemas que encuentra.
 * Una lista vacía significa que el plan es válido.
 *
 * **Cómo funciona:**
 *
 * 1. La entrada y el plan se comprueban contra el contrato. Si algo falla, se regresan esos problemas y no se
 *    sigue: con datos mal formados, la geometría daría resultados sin sentido. La excepción son las métricas,
 *    que ninguna otra regla usa.
 * 2. En la entrada se revisa lo que el esquema no puede expresar (ids repetidos, tramos encimados, puerta con margen).
 * 3. En el plan se revisan referencias, geometría, peso, cuentas, motivos y métricas.
 *
 * **Por qué así:** los parámetros son `unknown` porque el validador no confía en nadie: puede recibir un JSON de
 * la API o un plan movido a mano. No reutiliza código del motor (docs/src/conceptos/validador.md).
 *
 * @param input Lo que recibió el motor (`EngineInput`).
 * @param plan Lo que devolvió (`LoadPlan`).
 */
export function validatePlan(input: unknown, plan: unknown): Issue[] {
  const parsedInput = parseDocument("EngineInput", input);
  const parsedPlan = parseDocument("LoadPlan", plan);
  const planIssues = parsedPlan.ok ? [] : parsedPlan.issues;
  const lists = planLists(parsedPlan);
  if (!parsedInput.ok || !lists) return [...(parsedInput.ok ? [] : parsedInput.issues), ...planIssues];

  // Con un id repetido no se sabe a qué pieza se refiere el plan: no se puede juzgar.
  const inputIssues = checkInput(parsedInput.value);
  if (inputIssues.length > 0) return [...inputIssues, ...planIssues];

  return [...planIssues, ...checkPlan(parsedInput.value, lists, parsedPlan.ok ? parsedPlan.value.metrics : undefined)];
}

/** El plan sin sus métricas: lo que usan todas las reglas menos la de métricas. */
type PlanLists = Omit<LoadPlan, "metrics">;

/**
 * El plan, si se puede revisar: cuando cumple el contrato o cuando solo fallan sus métricas.
 *
 * **Por qué así:** un plan con sobrepeso tiene `weightUtilization` mayor que 1, que el contrato no permite. Si
 * eso detuviera la revisión, nunca se vería el problema de verdad: que la carga pesa de más.
 */
function planLists(parsed: ParseResult<LoadPlan>): PlanLists | undefined {
  if (parsed.ok) return parsed.value;
  const onlyMetrics = parsed.issues.every(({ path }) => path === "/metrics" || path.startsWith("/metrics/"));
  return onlyMetrics ? (parsed.document as PlanLists) : undefined;
}

function checkInput({ container, items }: EngineInput): Issue[] {
  const issues: Issue[] = [];
  const seen = new Set<string>();
  items.forEach(({ id }, index) => {
    if (seen.has(id)) {
      const message = `el id ${id} está repetido`;
      issues.push({ code: "DUPLICATE_ITEM_ID", source: "input", path: `/items/${index}/id`, message });
    }
    seen.add(id);
  });

  // Los tramos van uno detrás de otro y cada uno tiene su nombre (ADR-0037). Cada par se compara una vez, y el
  // problema se anota en el segundo.
  const { sections } = container;
  sections.forEach((section, index) => {
    const path = `/container/sections/${index}`;
    const before = sections.slice(0, index);
    if (before.some(({ id }) => id === section.id)) {
      const message = `el id de tramo ${section.id} está repetido`;
      issues.push({ code: "DUPLICATE_SECTION_ID", source: "input", path: `${path}/id`, message });
    }
    const sharesLength = before.find((s) => s.xMm < section.xMm + section.lengthMm && section.xMm < s.xMm + s.lengthMm);
    if (sharesLength) {
      const message = `el tramo ${section.id} comparte largo con el tramo ${sharesLength.id}`;
      issues.push({ code: "SECTIONS_OVERLAP", source: "input", path, message });
    }
  });
  if (container.door && sections.length > 1) {
    const message = "un equipo con puerta lleva un solo tramo";
    issues.push({ code: "SECTIONS_WITH_DOOR", source: "input", path: "/container/door", message });
  }

  // Un equipo cerrado no puede rebasar su techo ni sus paredes (ADR-0017).
  sections.forEach(({ overhang = {} }, index) => {
    if (container.door && Object.values(overhang).some((mm) => mm > 0)) {
      issues.push({
        code: "OVERHANG_WITH_DOOR",
        source: "input",
        path: `/container/sections/${index}/overhang`,
        message: "un equipo con puerta no puede tener margen de sobredimensión",
      });
    }
  });

  // Dos apoyos en el mismo lugar no reparten nada: la cuenta del peso por eje dividiría entre cero.
  const [front, rear] = container.axleSupports ?? [];
  if (front && rear && (front.id === rear.id || front.xMm >= rear.xMm)) {
    issues.push({
      code: "INVALID_AXLE_SUPPORTS",
      source: "input",
      path: "/container/axleSupports",
      message: "los dos apoyos deben tener ids distintos e ir del frente hacia la puerta",
    });
  }
  return issues;
}

/** `metrics` es `undefined` si no cumplió el contrato: sus problemas ya están reportados. */
function checkPlan(input: EngineInput, plan: PlanLists, metrics: Metrics | undefined): Issue[] {
  const issues: Issue[] = [];
  const report: Report = (code, path, message, relatedPath) => {
    // relatedPath se agrega solo si existe: un campo opcional se omite, no se deja en undefined.
    issues.push({ code, source: "plan", path, message, ...(relatedPath === undefined ? {} : { relatedPath }) });
  };

  const items = new Map(input.items.map((item) => [item.id, item]));
  const pieces = plan.placements.map((placement, index): PlacedPiece => {
    const item = items.get(placement.itemId);
    // Las medidas salen de la entrada, no del plan: son las que la pieza tiene de verdad.
    const size = item
      ? rotatedSize(item, placement.orientation)
      : { dx: placement.dxMm, dy: placement.dyMm, dz: placement.dzMm };
    const box = { x: placement.xMm, y: placement.yMm, z: placement.zMm, ...size };
    return { path: `/placements/${index}`, placement, item, box };
  });

  if (plan.containerId !== input.container.id) {
    report("CONTAINER_MISMATCH", "/containerId", `el equipo de la entrada es ${input.container.id}`);
  }
  for (const piece of pieces) checkPlacement(piece, input.container, report);
  checkOverlaps(pieces, report);
  const supports = supportsOf(pieces);
  checkSupport(pieces, supports, input, report);
  checkTopLoad(pieces, supports, report);
  checkDelivery(pieces, supports, input.container, report);

  const loadedKg = pieces.reduce((sum, { item }) => sum + (item?.weightKg ?? 0), 0);
  if (loadedKg > input.container.maxPayloadKg) {
    const limit = input.container.maxPayloadKg;
    report("OVERWEIGHT", "/placements", `la carga pesa ${loadedKg} kg y el máximo es ${limit} kg`);
  }
  const axleLoads = axleLoadsOf(pieces, input.container);
  for (const { support, kg } of axleLoads) {
    if (kg <= support.maxLoadKg) continue;
    // Hacia arriba y con un decimal: 15 000,02 kg no se debe leer como 15 000.
    const shown = String(Math.ceil(kg * 10) / 10).replace(".", ",");
    report("AXLE_OVERLOADED", "/placements", `el apoyo ${support.id} carga ${shown} kg y admite ${support.maxLoadKg} kg`);
  }
  checkUnits(pieces, plan, input, report);
  checkUnplaced(plan, items, input, loadedKg, report);
  if (metrics) {
    checkMetrics(metrics, plan, pieces, input.container, loadedKg, report);
    checkAxleMetrics(metrics, axleLoads, loadedKg, report);
  }
  return issues;
}

/** Reglas de una colocación que no dependen de las demás. */
function checkPlacement({ path, placement, item, box }: PlacedPiece, container: Container, report: Report): void {
  if (!item) {
    report("UNKNOWN_ITEM", `${path}/itemId`, `la pieza ${placement.itemId} no está en la entrada`);
  } else {
    if (!orientationsOf(item).includes(placement.orientation)) {
      report("ORIENTATION_NOT_ALLOWED", `${path}/orientation`, `${item.id} no permite ${placement.orientation}`);
    }
    if (box.dx !== placement.dxMm || box.dy !== placement.dyMm || box.dz !== placement.dzMm) {
      const expected = `${box.dx} × ${box.dy} × ${box.dz}`;
      report("DIMENSIONS_MISMATCH", path, `con ${placement.orientation} mide ${expected} mm (x, y, z)`);
    }
  }

  const { door } = container;
  if (door && !fitsDoor(box, door)) {
    report("DOOR_TOO_SMALL", path, `así girada no pasa por la puerta de ${door.widthMm} × ${door.heightMm} mm`);
  }

  const section = container.sections.find(({ id }) => id === placement.sectionId);
  if (!section) {
    report("UNKNOWN_SECTION", `${path}/sectionId`, `el tramo ${placement.sectionId} no existe`);
    return;
  }
  if (!isInside(box, sectionBoxWithOverhang(section))) {
    report("OUT_OF_BOUNDS", path, `se sale del tramo ${section.id} y de su margen`);
    return;
  }
  if (item && !isInside(box, spaceFor(section, item, box))) {
    const why = item.indivisible ? "en ese sentido cabe sin él" : "no es indivisible";
    report("OVERHANG_NOT_ALLOWED", path, `usa el margen del tramo ${section.id}, pero ${why}`);
  }
  // Dentro del margen pero fuera del tramo nominal: viaja sobredimensionada y el plan debe decirlo.
  const outOfGauge = !isInside(box, sectionBox(section));
  if (outOfGauge !== (placement.outOfGauge === true)) {
    const message = outOfGauge ? "rebasa el tramo: debe llevar outOfGauge" : "no rebasa el tramo: sobra outOfGauge";
    report("WRONG_OUT_OF_GAUGE", `${path}/outOfGauge`, message);
  }
}

/** La pieza entra a lo largo de x: la puerta limita su ancho (z) y su alto (y). */
const fitsDoor = ({ dy, dz }: { dy: number; dz: number }, door: NonNullable<Container["door"]>): boolean =>
  dz <= door.widthMm && dy <= door.heightMm;

/**
 * Nombre de una colocación para los mensajes: «base (unidad 1)».
 *
 * El contrato cuenta las unidades desde 0; las personas y el visor 3D, desde 1. `path` sí usa la cuenta del contrato.
 */
const unitName = ({ placement }: Pick<PlacedPiece, "placement">): string => `${placement.itemId} (unidad ${placement.instance + 1})`;

/** Describe un grupo por su primera pieza: «base (unidad 2) y 3 más». */
const namesOf = (first: PlacedPiece, total: number): string =>
  total > 1 ? `${unitName(first)} y ${total - 1} más` : unitName(first);

/**
 * Ninguna pieza ocupa el espacio de otra. Reporta un problema por cada **pieza** encimada, no por cada pareja.
 *
 * **Por qué así:** con 10 000 piezas en el mismo lugar hay casi 50 millones de parejas, y la lista agotaría la
 * memoria. Por pieza, la lista nunca es más larga que el plan, y todas las afectadas quedan marcadas.
 *
 * **Cómo funciona:** con las piezas ordenadas por x, cada una se compara solo hasta la primera que empieza
 * después de donde ella termina.
 */
function checkOverlaps(pieces: readonly PlacedPiece[], report: Report): void {
  // Por cada pieza encimada: una con la que choca y con cuántas choca en total.
  const clashes = new Map<PlacedPiece, { other: PlacedPiece; total: number }>();
  const addClash = (piece: PlacedPiece, other: PlacedPiece) => {
    const clash = clashes.get(piece);
    if (clash) clash.total++;
    else clashes.set(piece, { other, total: 1 });
  };

  const byX = pieces.toSorted((a, b) => a.box.x - b.box.x);
  byX.forEach((a, index) => {
    for (let next = index + 1; next < byX.length; next++) {
      const b = byX[next];
      if (!b || b.box.x >= a.box.x + a.box.dx) break;
      if (overlaps(a.box, b.box)) {
        addClash(a, b);
        addClash(b, a);
      }
    }
  });

  for (const piece of pieces) {
    const clash = clashes.get(piece);
    if (!clash) continue;
    const message = `${unitName(piece)} se encima con ${namesOf(clash.other, clash.total)}`;
    report("OVERLAP", piece.path, message, clash.other.path);
  }
}

/** Una pieza que sostiene a otra, y el área que tocan, en mm². */
interface Support {
  piece: PlacedPiece;
  area: number;
}

/** Sobre qué piezas descansa cada una. La lista queda vacía si está en el piso o si flota. */
function supportsOf(pieces: readonly PlacedPiece[]): ReadonlyMap<PlacedPiece, readonly Support[]> {
  // Piezas agrupadas por la altura de su cara de arriba: solo esas pueden sostener a otra que empieza ahí.
  const byTop = new Map<number, PlacedPiece[]>();
  for (const piece of pieces) {
    const top = piece.box.y + piece.box.dy;
    const group = byTop.get(top);
    if (group) group.push(piece);
    else byTop.set(top, [piece]);
  }
  return new Map(
    pieces.map((piece) => {
      const candidates = (byTop.get(piece.box.y) ?? []).map((other) => ({ piece: other, area: sharedFootprint(piece.box, other.box) }));
      return [piece, candidates.filter(({ area }) => area > 0)];
    }),
  );
}

/**
 * Cada pieza está en el piso de su tramo o tiene apoyada la parte mínima de su base, y nada queda sobre una pieza no
 * apilable.
 *
 * **Por qué así:** no tener **ningún** apoyo (`FLOATING`) y tener poco (`INSUFFICIENT_SUPPORT`) son códigos distintos
 * porque la causa suele serlo: una posición equivocada o una pieza que vuela de más (ADR-0035).
 */
function checkSupport(
  pieces: readonly PlacedPiece[],
  supports: ReadonlyMap<PlacedPiece, readonly Support[]>,
  { container, minSupportPercent }: EngineInput,
  report: Report,
): void {
  const minimum = minSupportPercent ?? defaultMinSupportPercent;
  for (const piece of pieces) {
    const { path, placement, box } = piece;
    const below = supports.get(piece) ?? [];
    const nonStackable = below.map((support) => support.piece).filter(({ item }) => item?.stackable === false);
    if (nonStackable[0]) {
      const names = namesOf(nonStackable[0], nonStackable.length);
      report("ON_NON_STACKABLE", path, `${unitName(piece)} está sobre carga no apilable: ${names}`, nonStackable[0].path);
    }
    // Sin tramo no hay piso contra qué comparar; eso ya lo reportó checkPlacement.
    const section = container.sections.find(({ id }) => id === placement.sectionId);
    if (!section || box.y <= section.yMm) continue;
    if (below.length === 0) {
      report("FLOATING", path, `flota a ${box.y - section.yMm} mm del piso, sin nada debajo`);
      continue;
    }
    const base = box.dx * box.dz;
    const supported = below.reduce((sum, { area }) => sum + area, 0);
    // Se multiplica en lugar de dividir: con enteros, justo en el límite no hay redondeo.
    if (supported * 100 < minimum * base) {
      // Hacia abajo y con un decimal: 69,96 % no se debe leer como 70 %.
      const percent = String(Math.floor((supported * 1000) / base) / 10).replace(".", ",");
      report("INSUFFICIENT_SUPPORT", path, `apoya ${percent} % de su base y el mínimo es ${minimum} %`);
    }
  }
}

/**
 * La parte de un peso que le toca a un área, redondeada hacia arriba.
 *
 * **Por qué así:** con `BigInt`, porque gramos × mm² puede pasar de `Number.MAX_SAFE_INTEGER` en una carga muy pesada
 * y grande, y el resultado tiene que ser idéntico al del motor, que usa enteros de 64 bits.
 */
const shareOf = (grams: number, area: number, totalArea: number): number =>
  Number((BigInt(grams) * BigInt(area) + BigInt(totalArea) - 1n) / BigInt(totalArea));

/**
 * Ninguna pieza carga encima más de lo que dice su `maxLoadOnTopKg`, contando todos los niveles.
 *
 * **Cómo funciona:** va de la pieza más alta a la más baja. Al llegar a una, todo lo que tiene encima ya le dejó su
 * peso; entonces reparte el suyo más ese entre las que la sostienen, según el área que tocan y redondeando cada parte
 * hacia arriba al gramo (docs/src/conceptos/restricciones.md, «Apilado»).
 *
 * **Por qué así:** el motor pregunta de abajo hacia arriba y de una pieza a la vez. Aquí el plan ya está completo, así
 * que una sola pasada alcanza, y son dos cuentas distintas que tienen que coincidir.
 *
 * Una pieza `stackable: false` no se revisa aquí: lo que tenga encima ya se reportó como `ON_NON_STACKABLE`.
 */
function checkTopLoad(
  pieces: readonly PlacedPiece[],
  supports: ReadonlyMap<PlacedPiece, readonly Support[]>,
  report: Report,
): void {
  // Por cada pieza con algo encima: cuánto carga y la primera que le dejó peso.
  const loads = new Map<PlacedPiece, { grams: number; from: PlacedPiece }>();
  for (const piece of pieces.toSorted((a, b) => b.box.y - a.box.y)) {
    const below = supports.get(piece) ?? [];
    const area = below.reduce((sum, support) => sum + support.area, 0);
    const grams = (piece.item?.weightKg ?? 0) * gramsPerKg + (loads.get(piece)?.grams ?? 0);
    for (const support of below) {
      const share = shareOf(grams, support.area, area);
      const load = loads.get(support.piece);
      if (load) load.grams += share;
      else loads.set(support.piece, { grams: share, from: piece });
    }
  }

  for (const piece of pieces) {
    const limit = piece.item?.maxLoadOnTopKg;
    const load = loads.get(piece);
    if (limit === undefined || piece.item?.stackable === false || !load || load.grams <= limit * gramsPerKg) continue;
    const kg = String(load.grams / gramsPerKg).replace(".", ",");
    const message = `${unitName(piece)} carga ${kg} kg encima y aguanta ${limit} kg`;
    report("TOP_LOAD_EXCEEDED", piece.path, message, load.from.path);
  }
}

/** En qué parada baja una pieza. Sin `deliverySequence`, después de todas. */
const stopOf = (item: CargoItem | undefined): number => item?.deliverySequence ?? Infinity;

/**
 * Cada pieza puede salir en su parada sin mover la carga de las siguientes: nada de una parada posterior está apoyado en
 * ella ni en su camino. Reporta un problema por cada pieza que no puede salir.
 *
 * **Cómo funciona:** el camino es lo que barre la pieza al salir, contado desde el piso hasta su cara de arriba. Con puerta
 * hay uno, hacia x mayor. Sin puerta hay dos, uno por lado, y basta con que uno esté libre
 * (docs/src/conceptos/restricciones.md, «Orden de descarga»).
 *
 * **Por qué así:** la pieza que la sostiene no estorba aunque se asome en el camino: la que sale pasa por encima de su
 * propio apoyo. Por eso solo cuenta lo que empieza donde la pieza termina, o más adelante.
 */
function checkDelivery(
  pieces: readonly PlacedPiece[],
  supports: ReadonlyMap<PlacedPiece, readonly Support[]>,
  { door }: Container,
  report: Report,
): void {
  if (new Set(pieces.map(({ item }) => stopOf(item))).size < 2) return;

  // Por cada pieza con algo encima que baja después: la primera de esas.
  const laterOnTop = new Map<PlacedPiece, PlacedPiece>();
  for (const [piece, below] of supports) {
    for (const { piece: support } of below) {
      if (stopOf(piece.item) > stopOf(support.item) && !laterOnTop.has(support)) laterOnTop.set(support, piece);
    }
  }

  for (const piece of pieces) {
    const stop = stopOf(piece.item);
    const onTop = laterOnTop.get(piece);
    if (onTop) {
      const message = `${unitName(piece)} baja en la entrega ${stop} y tiene encima carga que baja después: ${unitName(onTop)}`;
      report("BLOCKS_DELIVERY", piece.path, message, onTop.path);
      continue;
    }
    const { x, y, z, dx, dy, dz } = piece.box;
    // La primera pieza que tapa un camino, o undefined si está libre.
    const blockerOf = (isInTheWay: (box: Box) => boolean) =>
      pieces.find(({ item, box }) => stopOf(item) > stop && box.y < y + dy && isInTheWay(box));
    const sharesLength = (box: Box) => box.x < x + dx && box.x + box.dx > x;
    const sharesWidth = (box: Box) => box.z < z + dz && box.z + box.dz > z;
    const blockers = door
      ? [blockerOf((box) => box.x >= x + dx && sharesWidth(box))]
      : [
          blockerOf((box) => box.z + box.dz <= z && sharesLength(box)),
          blockerOf((box) => box.z >= z + dz && sharesLength(box)),
        ];
    const names = blockers.filter((blocker) => blocker !== undefined);
    if (!names[0] || names.length < blockers.length) continue; // queda un camino libre
    const exit = door ? "la salida hacia la puerta" : "los dos lados";
    const message = `${unitName(piece)} baja en la entrega ${stop} y le tapa ${exit} carga que baja después: ${names.map(unitName).join(" y ")}`;
    report("BLOCKS_DELIVERY", piece.path, message, names[0].path);
  }
}

/** Cuánta carga recibe un apoyo del equipo, sin redondear. */
interface SupportLoad {
  support: AxleSupport;
  kg: number;
}

/**
 * La carga de cada apoyo del equipo, o una lista vacía si no los trae.
 *
 * **Cómo funciona:** el equipo es una tabla sobre dos caballetes. Lo que recibe uno sale de las palancas alrededor del
 * **otro**: cada peso por su distancia, entre la distancia que separa a los dos
 * (docs/src/conceptos/restricciones.md, «Peso por eje»).
 *
 * **Por qué así:** el motor calcula un apoyo y resta para el otro. Aquí cada uno sale de su propia cuenta. Las distancias
 * van al doble para que el centro de una pieza de largo impar sea entero; así la única división es la última, y justo en
 * el límite el resultado es exacto.
 */
function axleLoadsOf(pieces: readonly PlacedPiece[], { axleSupports }: Container): SupportLoad[] {
  const [front, rear] = axleSupports ?? [];
  if (!front || !rear) return [];
  const loadOn = (support: AxleSupport, other: AxleSupport): SupportLoad => {
    const torque = pieces.reduce((sum, { box, item }) => sum + (item?.weightKg ?? 0) * (2 * box.x + box.dx - 2 * other.xMm), 0);
    return { support, kg: torque / (2 * (support.xMm - other.xMm)) };
  };
  return [loadOn(front, rear), loadOn(rear, front)];
}

/** `axleLoads` viene solo si el equipo trae apoyos, y dice la carga de cada uno al kilo más cercano. */
function checkAxleMetrics({ axleLoads }: Metrics, expected: readonly SupportLoad[], loadedKg: number, report: Report): void {
  if ((axleLoads?.length ?? 0) !== expected.length) {
    const message = axleLoads ? "sobra: la entrada no trae axleSupports" : "falta: la entrada trae axleSupports";
    report("WRONG_METRIC", "/metrics/axleLoads", message);
    return;
  }
  if (!axleLoads) return;
  expected.forEach(({ support, kg }, index) => {
    const load = axleLoads[index];
    if (load?.supportId !== support.id) {
      report("WRONG_METRIC", `/metrics/axleLoads/${index}/supportId`, `dice ${load?.supportId} y debería ser ${support.id}`);
    } else if (Math.abs(load.loadKg - kg) > 0.5) {
      report("WRONG_METRIC", `/metrics/axleLoads/${index}/loadKg`, `dice ${load.loadKg} y debería ser ${Math.round(kg)}`);
    }
  });
  const total = axleLoads.reduce((sum, { loadKg }) => sum + loadKg, 0);
  if (total !== loadedKg) report("WRONG_METRIC", "/metrics/axleLoads", `suman ${total} y la carga pesa ${loadedKg}`);
}

/** Cada unidad de la entrada aparece exactamente una vez, colocada o sin colocar. */
function checkUnits(pieces: readonly PlacedPiece[], plan: PlanLists, input: EngineInput, report: Report): void {
  const seen = new Set<string>();
  const counted = new Map<string, number>();
  const count = (itemId: string, quantity: number) => counted.set(itemId, (counted.get(itemId) ?? 0) + quantity);

  for (const { path, placement, item } of pieces) {
    const unit = `${placement.itemId}/${placement.instance}`;
    if (seen.has(unit)) report("DUPLICATE_UNIT", `${path}/instance`, `${unitName({ placement })} ya está colocada`);
    seen.add(unit);
    if (item && placement.instance >= item.quantity) {
      const message = `${unitName({ placement })} no existe: la entrada pide ${item.quantity}`;
      report("INSTANCE_OUT_OF_RANGE", `${path}/instance`, message);
    }
    count(placement.itemId, 1);
  }
  for (const { itemId, quantity } of plan.unplaced) count(itemId, quantity);

  for (const { id, quantity } of input.items) {
    const total = counted.get(id) ?? 0;
    if (total !== quantity) {
      report("QUANTITY_MISMATCH", "", `${id}: la entrada trae ${quantity} unidades y el plan cuenta ${total}`);
    }
  }
}

/** Cada grupo sin colocar existe en la entrada, no se repite y lleva el motivo que le toca. */
function checkUnplaced(
  plan: PlanLists,
  items: ReadonlyMap<string, CargoItem>,
  input: EngineInput,
  loadedKg: number,
  report: Report,
): void {
  const seen = new Set<string>();
  plan.unplaced.forEach(({ itemId, reason }, index) => {
    const path = `/unplaced/${index}`;
    const group = `${itemId}/${reason}`;
    if (seen.has(group)) report("DUPLICATE_UNPLACED", path, `${itemId} ya aparece con el motivo ${reason}`);
    seen.add(group);

    const item = items.get(itemId);
    if (!item) {
      report("UNKNOWN_ITEM", `${path}/itemId`, `la pieza ${itemId} no está en la entrada`);
      return;
    }
    const accepted = acceptedReasons(item, input, loadedKg);
    if (!accepted.includes(reason)) {
      report("WRONG_UNPLACED_REASON", `${path}/reason`, `dice ${reason} y le toca ${accepted.join(" o ")}`);
    }
  });
}

/**
 * Motivos que puede llevar una pieza sin colocar (ADR-0016 y ADR-0027).
 *
 * **Cómo funciona:** los tres primeros dependen solo de la pieza y del equipo, así que hay una única respuesta
 * correcta. Los demás dependen del momento en que le tocó turno, que el plan no dice:
 *
 * - falta de hueco y falta de tiempo no se pueden demostrar, y se aceptan;
 * - falta de peso sí se puede desmentir: la carga solo crece, así que si al final la pieza todavía cabía en
 *   peso, también cabía en su turno;
 * - tapar la salida de otra entrega solo puede pasar si la carga baja en más de una parada;
 * - pasar el límite de un apoyo, solo si el equipo los trae.
 */
function acceptedReasons(item: CargoItem, { container, items }: EngineInput, loadedKg: number): UnplacedReason[] {
  const fitting = orientationsOf(item)
    .map((orientation) => rotatedSize(item, orientation))
    .filter((size) =>
      container.sections.some((section) => {
        const space = spaceFor(section, item, size);
        return size.dx <= space.dx && size.dy <= space.dy && size.dz <= space.dz;
      }),
    );
  if (fitting.length === 0) return ["EXCEEDS_DIMENSIONS"];

  const { door, maxPayloadKg } = container;
  if (door && !fitting.some((size) => fitsDoor(size, door))) return ["EXCEEDS_DOOR"];
  if (item.weightKg > maxPayloadKg) return ["EXCEEDS_MAX_WEIGHT"];

  const outOfWeight = loadedKg + item.weightKg > maxPayloadKg;
  const severalStops = new Set(items.map(stopOf)).size > 1;
  return [
    ...(outOfWeight ? ["WEIGHT_LIMIT_REACHED" as const] : []),
    "NO_SPACE_AVAILABLE",
    ...(severalStops ? ["DELIVERY_ORDER_BLOCKED" as const] : []),
    ...(container.axleSupports ? ["AXLE_LIMIT_EXCEEDED" as const] : []),
    "TIME_LIMIT_REACHED",
  ];
}

/** Las métricas del plan coinciden con lo que dicen sus propias listas y la entrada. Las de los ejes van en `checkAxleMetrics`. */
function checkMetrics(
  metrics: Metrics,
  plan: PlanLists,
  pieces: readonly PlacedPiece[],
  container: Container,
  loadedKg: number,
  report: Report,
): void {
  const volumeOf = ({ dx, dy, dz }: Box) => dx * dy * dz;
  const loadedVolumeMm3 = pieces.reduce((sum, { box }) => sum + volumeOf(box), 0);
  const capacityMm3 = container.sections.reduce((sum, section) => sum + volumeOf(sectionBox(section)), 0);

  const expected: Omit<Metrics, "axleLoads"> = {
    placedCount: plan.placements.length,
    unplacedCount: plan.unplaced.reduce((sum, { quantity }) => sum + quantity, 0),
    outOfGaugeCount: plan.placements.filter(({ outOfGauge }) => outOfGauge).length,
    loadedWeightKg: loadedKg,
    loadedVolumeMm3,
    volumeUtilization: loadedVolumeMm3 / capacityMm3,
    weightUtilization: loadedKg / container.maxPayloadKg,
  };
  // Object.keys regresa string[]; aquí se sabe que son los nombres de expected.
  for (const name of Object.keys(expected) as (keyof typeof expected)[]) {
    const tolerance = name.endsWith("Utilization") ? utilizationTolerance : 0;
    if (Math.abs(metrics[name] - expected[name]) > tolerance) {
      report("WRONG_METRIC", `/metrics/${name}`, `dice ${metrics[name]} y debería ser ${expected[name]}`);
    }
  }
}
