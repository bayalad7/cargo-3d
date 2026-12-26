/**
 * GENERADO desde contracts/engine.schema.json. No editar a mano.
 * Para regenerarlo: pnpm generate
 */

/**
 * Cómo queda girada la pieza. Las tres letras son las medidas de la pieza (L largo, W ancho, H alto) que quedan sobre los ejes del equipo en este orden: 1.ª sobre x, 2.ª sobre z, 3.ª sobre y (vertical). LWH = como viene; WLH = girada 90° sobre el eje vertical; LHW y HLW = acostada de lado; WHL y HWL = parada de punta.
 */
export type Orientation = "LWH" | "WLH" | "LHW" | "HLW" | "WHL" | "HWL";
/**
 * Por qué no se acomodó una unidad. Es uno solo: el primero que se cumpla, en este orden, y ahí se detiene la revisión: EXCEEDS_DIMENSIONS (no cabe en ningún tramo con ninguna orientación permitida; si es indivisible, ni con el margen de overhang); EXCEEDS_DOOR (cabe adentro, pero ninguna orientación que cabe pasa por la puerta); EXCEEDS_MAX_WEIGHT (una sola unidad pesa más que maxPayloadKg); WEIGHT_LIMIT_REACHED (el peso que queda no alcanza para la unidad); NO_SPACE_AVAILABLE (queda peso, pero no hay hueco válido: con espacio, apoyo suficiente y donde se pueda apilar); DELIVERY_ORDER_BLOCKED (hay hueco válido, pero en todos estorbaría a una entrega o quedaría sin salida; solo si la carga baja en paradas distintas); AXLE_LIMIT_EXCEEDED (hay hueco que no estorba a ninguna entrega, pero en todos un apoyo del equipo pasaría de su maxLoadKg, aun recorriendo la carga; solo si vienen los axleSupports); TIME_LIMIT_REACHED (el motor se detuvo por tiempo). El motivo se decide cuando le toca turno a la unidad: NO_SPACE_AVAILABLE sigue siendo correcto aunque después otras piezas agoten el peso. Los motivos de restricciones futuras (centro de gravedad) se agregan cuando existan.
 */
export type UnplacedReason =
  | "EXCEEDS_DIMENSIONS"
  | "EXCEEDS_DOOR"
  | "EXCEEDS_MAX_WEIGHT"
  | "WEIGHT_LIMIT_REACHED"
  | "NO_SPACE_AVAILABLE"
  | "DELIVERY_ORDER_BLOCKED"
  | "AXLE_LIMIT_EXCEEDED"
  | "TIME_LIMIT_REACHED";
/**
 * Identificador corto: letras sin acentos, dígitos, punto, guion y guion bajo; de 1 a 64 caracteres.
 */
export type Id = string;

/**
 * Índice de todas las definiciones del contrato. Solo existe para generar los tipos.
 */
export interface EngineSchemaDefinitions {
  EngineInput: EngineInput;
  Container: Container;
  AxleSupport: AxleSupport;
  Section: Section;
  Overhang: Overhang;
  Door: Door;
  CargoItem: CargoItem;
  Orientation: Orientation;
  LoadPlan: LoadPlan;
  Placement: Placement;
  UnplacedItem: UnplacedItem;
  UnplacedReason: UnplacedReason;
  Metrics: Metrics;
  AxleLoad: AxleLoad;
  Id: Id;
}
/**
 * Lo que recibe el motor: un equipo y la lista de piezas por acomodar.
 */
export interface EngineInput {
  /**
   * Versión de este contrato. Si no coincide con la del motor, la entrada se rechaza.
   */
  schemaVersion: "0.3.0";
  container: Container;
  /**
   * Piezas por acomodar. Cada elemento es un tipo de pieza con su cantidad. Los ids no se pueden repetir (lo revisa la validación del motor; JSON Schema no puede expresarlo).
   *
   * @minItems 1
   */
  items: CargoItem[];
  /**
   * Qué parte de su base debe tener apoyada, como mínimo, una pieza que no va en el piso, en porcentaje. Se suman todas las piezas en que se apoya. Con más de 50, una pieza con el peso parejo no se voltea al ponerla; 70 deja un margen (supuesto por validar en patio). Ver ADR-0035.
   */
  minSupportPercent?: number;
}
/**
 * El equipo donde se acomoda la carga: contenedor marítimo, caja seca o plataforma. Al motor solo le importan su geometría y sus límites; la categoría del equipo vive en el catálogo, no aquí.
 */
export interface Container {
  /**
   * Identificador del equipo dentro de este cálculo (no es el número de contenedor ISO 6346).
   */
  id: Id;
  /**
   * Texto libre para mostrar, por ejemplo «Contenedor 20' DV (22G1)».
   */
  description?: string;
  /**
   * Espacios de carga del equipo, cada uno como una caja alineada a los ejes. Un contenedor o una caja seca tienen un solo tramo; una plataforma escalonada, dos; una de doble caída, una cama baja o un RGN, hasta tres. Van uno detrás de otro a lo largo: dos tramos no pueden compartir largo, aunque estén a distinta altura, y puede quedar un hueco entre ellos. Un equipo con door lleva un solo tramo. Las dos reglas las revisa la validación del motor. Cada pieza queda completa en un tramo: no cruza el escalón ni se apoya en dos. Ver ADR-0037.
   *
   * @minItems 1
   * @maxItems 3
   */
  sections: Section[];
  door?: Door;
  /**
   * Peso máximo de carga EFECTIVO, ya resuelto fuera del motor: el menor entre la carga útil del equipo y lo que permite la NOM-012-SCT-2 para la configuración vehicular y el tipo de camino.
   */
  maxPayloadKg: number;
  /**
   * Tara del equipo. Opcional; sirve para calcular el VGM (SOLAS VI/2). El motor no la usa para acomodar.
   */
  tareKg?: number;
  /**
   * Los dos puntos donde el equipo descansa sobre los ejes, del frente hacia la puerta: en un semirremolque, el perno rey y el centro de los ejes traseros. El primero lleva un xMm menor que el segundo y sus ids son distintos (lo revisa la validación del motor). Si vienen, ningún apoyo carga más que su maxLoadKg, y el motor puede recorrer la carga hacia la puerta, toda la de un tramo lo mismo, dejando un hueco al frente que se calza en el patio. Si no vienen, no se revisa el peso por eje. Ver ADR-0035.
   *
   * @minItems 2
   * @maxItems 2
   */
  axleSupports?: AxleSupport[];
}
/**
 * Un tramo del espacio de carga: una caja con su esquina mínima en coordenadas del equipo y sus medidas útiles. En una plataforma, heightMm es la altura útil: 4 250 mm (NOM-012) menos la altura de la cama de ese tramo.
 */
export interface Section {
  /**
   * Identificador del tramo, único dentro del equipo.
   */
  id: Id;
  /**
   * Inicio del tramo sobre x (desde el fondo).
   */
  xMm: number;
  /**
   * Altura del piso del tramo sobre y (0 = el piso más bajo del equipo).
   */
  yMm: number;
  /**
   * Inicio del tramo sobre z (desde la pared izquierda).
   */
  zMm: number;
  /**
   * Largo útil del tramo, sobre x.
   */
  lengthMm: number;
  /**
   * Ancho útil del tramo, sobre z.
   */
  widthMm: number;
  /**
   * Alto útil del tramo, sobre y.
   */
  heightMm: number;
  overhang?: Overhang;
}
/**
 * Margen de sobredimensión (carga OOG, out of gauge) de un tramo abierto, como un flat rack o una plataforma: cuánto puede rebasar una pieza el tramo por arriba y a cada lado. Solo lo usan las piezas con indivisible en true que, giradas como van, no caben sin él: el de los lados, la más ancha que el tramo, que se coloca centrada o lo más cerca del centro que dejen los dos márgenes; el de arriba, la más alta. Nada más lo usa, aunque falte lugar. No hay margen al frente ni atrás. Si no viene, no se permite rebasar. Solo para tramos abiertos: un equipo con door no lleva margen mayor que cero (lo rechaza la validación del motor). Los límites legales (NOM-012: 4 250 mm de alto total y 2 600 mm de ancho en carretera) los aplica quien llama al motor al fijar estos valores. Ver ADR-0017 y ADR-0036.
 */
export interface Overhang {
  /**
   * Cuánto puede rebasar por arriba de heightMm.
   */
  topMm?: number;
  /**
   * Cuánto puede rebasar por la izquierda (z menor que el inicio del tramo; la colocación puede tener zMm negativo).
   */
  leftMm?: number;
  /**
   * Cuánto puede rebasar por la derecha (z mayor que el final del tramo).
   */
  rightMm?: number;
}
/**
 * Puerta trasera del equipo, en el extremo de x máxima. Opcional: si no viene (plataforma abierta), no se revisa el paso por la puerta. Una pieza entra a lo largo de x, así que debe cumplir dz ≤ widthMm y dy ≤ heightMm en alguna orientación permitida. Puede ser más grande que el interior (en el reefer la puerta es más alta que la altura útil bajo la línea de carga); en ese caso no limita.
 */
export interface Door {
  /**
   * Ancho libre de la puerta, sobre z.
   */
  widthMm: number;
  /**
   * Alto libre de la puerta, sobre y.
   */
  heightMm: number;
}
/**
 * Un apoyo del equipo: dónde está y cuánta carga admite.
 */
export interface AxleSupport {
  /**
   * Identificador del apoyo, por ejemplo «perno-rey».
   */
  id: Id;
  /**
   * Posición del apoyo sobre x, en las mismas coordenadas que los tramos. Es negativa si queda antes de la caja, como el eje delantero de un camión rígido.
   */
  xMm: number;
  /**
   * Peso máximo de CARGA en este apoyo, ya resuelto fuera del motor: lo que permite la NOM-012-SCT-2 a los ejes que lo sostienen, menos lo que el vehículo vacío ya pesa ahí. Se redondea hacia abajo.
   */
  maxLoadKg: number;
}
/**
 * Un tipo de pieza y cuántas unidades hay. Las medidas y el peso son de UNA unidad y se redondean hacia arriba al capturarlos. «Como viene» (orientación LWH) significa largo sobre x, ancho sobre z y alto sobre y.
 */
export interface CargoItem {
  /**
   * Identificador de la pieza, único dentro de la entrada.
   */
  id: Id;
  /**
   * Texto libre para mostrar.
   */
  description?: string;
  /**
   * Largo (L) de una unidad.
   */
  lengthMm: number;
  /**
   * Ancho (W) de una unidad.
   */
  widthMm: number;
  /**
   * Alto (H) de una unidad.
   */
  heightMm: number;
  /**
   * Peso de una unidad, redondeado hacia arriba (mínimo 1 kg).
   */
  weightKg: number;
  /**
   * Número de unidades iguales.
   */
  quantity: number;
  /**
   * Orientaciones permitidas. Si no viene, se permiten las 6. «Este lado arriba» = ["LWH", "WLH"].
   *
   * @minItems 1
   * @maxItems 6
   */
  allowedOrientations?: Orientation[];
  /**
   * Si se le puede poner algo encima. Con false no aguanta nada, aunque traiga maxLoadOnTopKg.
   */
  stackable?: boolean;
  /**
   * Peso máximo que soporta encima; si no viene, no hay límite. Cuenta todo lo que está arriba, no solo lo que la toca: cada pieza reparte hacia abajo su peso más el que carga, en proporción al área de contacto con cada pieza que la sostiene y con cada parte redondeada hacia arriba al gramo. Con 0 no se le puede poner nada encima. Ver docs/src/conceptos/restricciones.md.
   */
  maxLoadOnTopKg?: number;
  /**
   * Parada en que baja la pieza: 1 es la primera. Cuando llega su parada, sale sin mover la carga de las siguientes. Si unas piezas lo traen y otras no, las que no lo traen bajan después de todas. Con puerta se descarga por ella; sin puerta, por cualquiera de los dos lados. Ver docs/src/conceptos/restricciones.md.
   */
  deliverySequence?: number;
  /**
   * true si la pieza no se puede dividir en otras más chicas. Solo entonces puede usar el margen (overhang) del tramo, y solo si así girada es más ancha o más alta que él. Si no viene, la pieza tiene que caber dentro del tramo. Ver ADR-0036.
   */
  indivisible?: boolean;
}
/**
 * Lo que devuelve el motor: dónde quedó cada unidad, qué no cupo y por qué, y las métricas.
 */
export interface LoadPlan {
  /**
   * Versión del contrato con que se generó el plan.
   */
  schemaVersion: "0.3.0";
  /**
   * El id del equipo de la entrada.
   */
  containerId: Id;
  /**
   * Una colocación por cada unidad acomodada.
   */
  placements: Placement[];
  /**
   * Unidades que no se acomodaron, agrupadas por pieza y motivo.
   */
  unplaced: UnplacedItem[];
  metrics: Metrics;
}
/**
 * Dónde quedó una unidad. (xMm, yMm, zMm) es la esquina mínima de la pieza ya girada, en coordenadas del equipo. dxMm, dyMm y dzMm son sus medidas sobre cada eje: son redundantes con orientation a propósito, para que el visor no recalcule y el validador revise que coincidan. En Three.js, BoxGeometry está centrada: position = (x + dx/2, y + dy/2, z + dz/2).
 */
export interface Placement {
  /**
   * El id de la pieza en la entrada.
   */
  itemId: Id;
  /**
   * Qué unidad de la pieza es, de 0 a quantity − 1.
   */
  instance: number;
  /**
   * El tramo donde quedó.
   */
  sectionId: Id;
  /**
   * Esquina mínima sobre x.
   */
  xMm: number;
  /**
   * Esquina mínima sobre y.
   */
  yMm: number;
  /**
   * Esquina mínima sobre z. Puede ser negativa si la pieza rebasa por la izquierda dentro de overhang.leftMm.
   */
  zMm: number;
  /**
   * Medida de la pieza girada sobre x.
   */
  dxMm: number;
  /**
   * Medida de la pieza girada sobre y.
   */
  dyMm: number;
  /**
   * Medida de la pieza girada sobre z.
   */
  dzMm: number;
  orientation: Orientation;
  /**
   * true si la pieza rebasa el tramo nominal (usa el margen de overhang): viaja como carga sobredimensionada, con recargo o permiso. Si no viene, la pieza queda dentro del tramo.
   */
  outOfGauge?: true;
}
/**
 * Unidades de una pieza que no se acomodaron por un mismo motivo. Cada unidad lleva exactamente UN motivo, aunque incumpla varios. Una pieza puede aparecer más de una vez solo si sus unidades tienen motivos distintos.
 */
export interface UnplacedItem {
  /**
   * El id de la pieza en la entrada.
   */
  itemId: Id;
  /**
   * Cuántas unidades no se acomodaron por este motivo.
   */
  quantity: number;
  reason: UnplacedReason;
}
/**
 * Resumen del plan. Las ocupaciones son fracciones (weightUtilization de 0 a 1; volumeUtilization puede pasar de 1 con carga sobredimensionada); el validador las compara con una tolerancia de 0,0001.
 */
export interface Metrics {
  /**
   * Unidades acomodadas (largo de placements).
   */
  placedCount: number;
  /**
   * Unidades sin acomodar (suma de unplaced[].quantity).
   */
  unplacedCount: number;
  /**
   * Unidades colocadas que rebasan el tramo nominal (placements con outOfGauge).
   */
  outOfGaugeCount: number;
  /**
   * Suma del peso de las unidades acomodadas.
   */
  loadedWeightKg: number;
  /**
   * Suma de dx·dy·dz de las unidades acomodadas, en mm³. Cabe sin problema en int64 y en Number de JavaScript.
   */
  loadedVolumeMm3: number;
  /**
   * loadedVolumeMm3 entre el volumen nominal de todos los tramos (sin contar el margen de overhang). Normalmente va de 0 a 1, pero puede pasar de 1 cuando hay piezas sobredimensionadas (outOfGauge) que ocupan el margen.
   */
  volumeUtilization: number;
  /**
   * loadedWeightKg entre maxPayloadKg.
   */
  weightUtilization: number;
  /**
   * Cuánta carga recibe cada apoyo de axleSupports, en el mismo orden. Viene si, y solo si, la entrada los trae.
   *
   * @minItems 2
   * @maxItems 2
   */
  axleLoads?: AxleLoad[];
}
/**
 * La carga que recibe un apoyo del equipo. Las dos suman loadedWeightKg.
 */
export interface AxleLoad {
  /**
   * El id del apoyo en axleSupports.
   */
  supportId: Id;
  /**
   * Peso de la carga sobre el apoyo, al kilo más cercano, sin contar el peso del vehículo. Es negativo si la carga le quita peso, como cuando toda queda delante del perno rey.
   */
  loadKg: number;
}
