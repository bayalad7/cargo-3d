import type { Container, Door } from "@cargo-3d/types";
import catalog from "../../../contracts/equipment.json";

/** Un equipo del catálogo, con lo que la pantalla necesita. */
export interface Equipment {
  id: string;
  name: string;
  /** Cómo se agrupa en la lista: «Caja seca». */
  group: string;
  /**
   * Medidas útiles. En un refrigerado, el alto llega a la línea roja de carga y no al techo. `null` si la fuente no publica
   * alguna: ese equipo no se puede usar todavía.
   */
  interior: { lengthMm: number; widthMm: number; heightMm: number } | null;
  door: Door | null;
  maxPayloadKg: number | null;
  tareKg: number | null;
  /** Qué falta para poder usarlo, o `null` si está completo. */
  unavailable: string | null;
  /** Lo que hay que saber antes de calcular con él. */
  notices: string[];
}

/** El nombre de cada categoría del catálogo, en el orden en que salen en la lista. */
const GROUPS: Readonly<Record<string, string>> = {
  dry: "Contenedor seco",
  reefer: "Contenedor refrigerado",
  special: "Contenedor especial",
  platform: "Plataforma marítima",
  bulk: "Contenedor a granel",
  "road-dry": "Caja seca",
  "road-reefer": "Caja refrigerada",
  "road-flatbed": "Plataforma de carretera",
};

/** Un renglón de `contracts/equipment.json`; solo los campos que se usan aquí. */
export interface CatalogEntry {
  id: string;
  name: string;
  category: string;
  mode: string;
  interiorMm: { lengthMm: number | null; widthMm: number | null; heightMm: number | null } | null;
  doorMm: { widthMm: number | null; heightMm: number | null } | null;
  /** Altura de la línea roja de carga de los refrigerados. */
  loadLineMm: number | null;
  maxPayloadKg: number | null;
  tareKg: number | null;
}

/**
 * Los equipos que no tienen puerta porque son abiertos: flat racks y plataformas.
 *
 * **Por qué así:** el catálogo no lo dice con un campo, y una puerta `null` también puede ser una medida que falta. Al
 * agregar un equipo abierto al catálogo se agrega aquí.
 */
const OPEN_EQUIPMENT: ReadonlySet<string> = new Set([
  "20fr",
  "20fr-collapsible",
  "40fr",
  "40fr-collapsible",
  "20pf",
  "40pf",
  "40fb",
  "48fb",
]);

/** Las categorías donde el aire frío circula por arriba de la carga. */
const REFRIGERATED: ReadonlySet<string> = new Set(["reefer", "road-reefer"]);

function noticesFor(entry: CatalogEntry, door: Door | null): string[] {
  const notices: string[] = [];
  const { loadLineMm, interiorMm } = entry;
  if (REFRIGERATED.has(entry.category)) {
    if (loadLineMm === null) {
      notices.push("No se conoce la línea roja de carga: el plan puede llegar hasta el techo. Revisa que quede paso para el aire.");
    } else if (loadLineMm < (interiorMm?.heightMm ?? 0)) {
      notices.push("El alto llega a la línea roja de carga, no al techo: arriba tiene que circular el aire.");
    }
  }
  if (entry.id === "48fb") {
    notices.push("Se calcula con la plataforma de 48' (14 630 mm). Si la tuya es de 53', al plan le falta largo.");
  }
  if (OPEN_EQUIPMENT.has(entry.id)) notices.push("Equipo abierto: el plan no deja que ninguna pieza sobresalga.");
  else if (door === null) notices.push("No se conoce la medida de la puerta: el plan no revisa si las piezas pasan por ella.");
  else if (entry.id.endsWith("ot")) notices.push("El plan supone que se carga por la puerta, no por el techo.");
  if (entry.mode === "road") {
    notices.push("La carga máxima es la del equipo. La NOM-012 puede permitir menos según el camión y el camino.");
  }
  return notices;
}

/** Prepara un renglón del catálogo. En el catálogo, `null` es «la fuente no lo publica», nunca cero. */
export function toEquipment(entry: CatalogEntry): Equipment {
  const { lengthMm = null, widthMm = null, heightMm: ceilingMm = null } = entry.interiorMm ?? {};
  const heightMm = ceilingMm === null ? null : Math.min(ceilingMm, entry.loadLineMm ?? ceilingMm);
  const missing = Object.entries({ largo: lengthMm, ancho: widthMm, alto: heightMm }).flatMap(([name, value]) =>
    value === null ? [name] : [],
  );
  const { widthMm: doorWidth = null, heightMm: doorHeight = null } = entry.doorMm ?? {};
  const door = doorWidth === null || doorHeight === null ? null : { widthMm: doorWidth, heightMm: doorHeight };
  return {
    id: entry.id,
    name: entry.name,
    group: GROUPS[entry.category] ?? "Otros",
    interior: lengthMm === null || widthMm === null || heightMm === null ? null : { lengthMm, widthMm, heightMm },
    door,
    maxPayloadKg: entry.maxPayloadKg,
    tareKg: entry.tareKg,
    unavailable: missing.length === 0 ? null : `falta ${missing.join(", ")} interior`,
    notices: noticesFor(entry, door),
  };
}

/** El catálogo completo, en su orden. Fuente: `contracts/equipment.json`. */
export const equipmentCatalog: readonly Equipment[] = catalog.equipment.map(toEquipment);

/** Busca un equipo por su id. */
export function findEquipment(id: string): Equipment | undefined {
  return equipmentCatalog.find((equipment) => equipment.id === id);
}

/**
 * El equipo como lo pide el motor: un solo tramo que empieza en el origen.
 *
 * @param maxPayloadKg La carga máxima que se escribió en la pantalla, que puede ser menor que la del catálogo.
 * @throws Si faltan medidas interiores. La lista no deja elegir esos equipos.
 */
export function toContainer(equipment: Equipment, maxPayloadKg: number): Container {
  if (equipment.interior === null) throw new Error(`el equipo ${equipment.id} no tiene medidas interiores`);
  return {
    id: equipment.id,
    description: equipment.name,
    sections: [{ id: "main", xMm: 0, yMm: 0, zMm: 0, ...equipment.interior }],
    ...(equipment.door === null ? {} : { door: equipment.door }),
    maxPayloadKg,
    ...(equipment.tareKg === null ? {} : { tareKg: equipment.tareKg }),
  };
}
