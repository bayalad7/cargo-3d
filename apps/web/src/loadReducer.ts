import { findEquipment } from "./equipment.ts";
import { NO_ERRORS, type Load, type LoadErrors } from "./load.ts";
import { EMPTY_PIECE, isBlank, type PieceData, type PieceErrors, type PieceRow } from "./pieces.ts";

/** El estado de la captura. */
export interface LoadState {
  load: Load;
  errors: LoadErrors;
  /** Lo que hay que avisar de lo último que se pegó o se quitó. */
  notices: readonly string[];
  /** Los renglones de antes de pegar, vaciar o quitar uno, y qué dice el botón que los regresa. `null` si no hay nada que deshacer. */
  undo: { rows: readonly PieceRow[]; label: string } | null;
  /** El `key` del siguiente renglón nuevo. Nunca se repite. */
  nextKey: number;
}

/** Todo lo que le puede pasar a la captura. */
export type LoadAction =
  | { type: "chooseEquipment"; id: string }
  | { type: "editPayload"; text: string }
  | { type: "editPiece"; key: number; change: Partial<PieceData> }
  | { type: "addRow" }
  | { type: "removeRow"; key: number }
  | { type: "paste"; pieces: readonly PieceData[]; notices: readonly string[] }
  | { type: "pasteFailed"; error: string }
  | { type: "clearRows" }
  | { type: "undo" }
  | { type: "showErrors"; errors: LoadErrors };

/** La pantalla recién abierta: sin equipo y con un renglón vacío. */
export const initialLoadState: LoadState = {
  load: { equipmentId: "", maxPayloadKg: "", rows: [{ ...EMPTY_PIECE, key: 0 }] },
  errors: NO_ERRORS,
  notices: [],
  undo: null,
  nextKey: 1,
};

/** Quita los errores de los campos que se acaban de corregir; los demás siguen a la vista. */
function withoutErrors(errors: PieceErrors | undefined, change: Partial<PieceData>): PieceErrors {
  return Object.fromEntries(Object.entries(errors ?? {}).filter(([field]) => !(field in change)));
}

/** Le pone nombre a las piezas que se pegaron sin él: `pieza-1`, `pieza-2`… saltando los que ya se usan en la tabla. */
function nameUnnamed(pieces: readonly PieceData[], kept: readonly PieceRow[]): PieceData[] {
  const used = new Set([...kept, ...pieces].map(({ id }) => id.trim()));
  let number = 1;
  return pieces.map((piece) => {
    if (piece.id !== "") return piece;
    while (used.has(`pieza-${number}`)) number++;
    return { ...piece, id: `pieza-${number++}` };
  });
}

/**
 * Da el estado que sigue después de una acción.
 *
 * **Cómo funciona:** es una función pura: no cambia el estado que recibe, regresa otro. Los renglones que no cambian son
 * los mismos objetos, y por eso la tabla solo vuelve a dibujar el que se está escribiendo.
 *
 * **Por qué así:** pegar cambia a la vez los renglones, los avisos y lo que se puede deshacer. Con un estado por separado
 * para cada uno sería fácil olvidar alguno. El resumen de errores se quita en cuanto se edita algo: ya no corresponde.
 */
export function loadReducer(state: LoadState, action: LoadAction): LoadState {
  const { load } = state;
  /** Un cambio de la captura: borra el resumen y lo que se podía deshacer. */
  const edited = (change: Partial<Load>, errors: Partial<LoadErrors> = {}): LoadState => ({
    ...state,
    load: { ...load, ...change },
    errors: { ...state.errors, summary: [], ...errors },
    undo: null,
  });
  /** Un cambio de muchos renglones a la vez, que se puede deshacer. */
  const replaced = (rows: readonly PieceRow[], notices: readonly string[], undoLabel: string, nextKey: number): LoadState => ({
    ...edited({ rows }, { rows: {} }),
    notices,
    undo: { rows: load.rows, label: undoLabel },
    nextKey,
  });

  switch (action.type) {
    case "chooseEquipment": {
      const { equipment: _, maxPayloadKg: __, ...errors } = state.errors;
      const payload = findEquipment(action.id)?.maxPayloadKg;
      const next = edited({ equipmentId: action.id, maxPayloadKg: payload == null ? "" : String(payload) });
      return { ...next, errors: { ...errors, summary: [] } };
    }
    case "editPayload": {
      const { maxPayloadKg: _, ...errors } = state.errors;
      return { ...edited({ maxPayloadKg: action.text }), errors: { ...errors, summary: [] } };
    }
    case "editPiece":
      return edited(
        { rows: load.rows.map((row) => (row.key === action.key ? { ...row, ...action.change } : row)) },
        { rows: { ...state.errors.rows, [action.key]: withoutErrors(state.errors.rows[action.key], action.change) } },
      );
    case "addRow":
      return { ...edited({ rows: [...load.rows, { ...EMPTY_PIECE, key: state.nextKey }] }), nextKey: state.nextKey + 1 };
    case "removeRow": {
      const position = load.rows.findIndex(({ key }) => key === action.key);
      if (position === -1) return state;
      const rows = load.rows.filter(({ key }) => key !== action.key);
      // Siempre queda un renglón donde escribir. Conserva su `key` para que el botón que se oprimió no pierda el foco.
      if (rows.length === 0) rows.push({ ...EMPTY_PIECE, key: action.key });
      const { [action.key]: _, ...errors } = state.errors.rows;
      return {
        ...edited({ rows }, { rows: errors }),
        notices: [`Se quitó la fila ${position + 1}.`],
        undo: { rows: load.rows, label: "Recuperar fila" },
      };
    }
    case "paste": {
      const kept = load.rows.filter((row) => !isBlank(row));
      const added = nameUnnamed(action.pieces, kept).map((piece, index) => ({ ...piece, key: state.nextKey + index }));
      const count = added.length === 1 ? "Se agregó 1 fila." : `Se agregaron ${added.length} filas.`;
      return replaced([...kept, ...added], [count, ...action.notices], "Deshacer pegado", state.nextKey + added.length);
    }
    case "pasteFailed":
      // La tabla no cambió: lo que se podía deshacer se puede todavía.
      return { ...state, notices: [action.error] };
    case "clearRows":
      return replaced([{ ...EMPTY_PIECE, key: state.nextKey }], ["Se vació la tabla."], "Recuperar tabla", state.nextKey + 1);
    case "undo":
      if (state.undo === null) return state;
      return { ...edited({ rows: state.undo.rows }, { rows: {} }), notices: ["La tabla quedó como estaba."] };
    case "showErrors":
      return { ...state, errors: action.errors };
  }
}
