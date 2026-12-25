import { Button, SelectField, TextField, appIcons } from "@cargo-3d/ui";
import { memo, useRef, type ClipboardEvent, type Dispatch, type MouseEvent } from "react";
import type { LoadAction } from "./loadReducer.ts";
import { parsePaste } from "./paste.ts";
import {
  FIELD_NAMES,
  TEXT_COLUMNS,
  asSentence,
  isBlank,
  type PieceErrors,
  type PieceRow,
  type TextField as TextColumn,
  type Turn,
} from "./pieces.ts";

/** Las opciones de giro, como las lee la persona. */
const TURNS: ReadonlyArray<{ value: Turn; label: string }> = [
  { value: "any", label: "Cualquier lado" },
  { value: "upright", label: "Este lado arriba" },
  { value: "fixed", label: "Sin girar" },
];

/** Ancho mínimo de cada columna, para que se lea lo que se escribe. */
const WIDTHS: Readonly<Record<TextColumn, string>> = {
  id: "min-w-32",
  description: "min-w-40",
  lengthMm: "min-w-24",
  widthMm: "min-w-24",
  heightMm: "min-w-24",
  weightKg: "min-w-24",
  quantity: "min-w-20",
};

const isText = (field: TextColumn) => field === "id" || field === "description";

interface RowProps {
  row: PieceRow;
  /** Empieza en 1. */
  number: number;
  errors: PieceErrors | undefined;
  dispatch: Dispatch<LoadAction>;
}

/**
 * Un renglón. `memo` hace que React no lo vuelva a dibujar si sus propiedades son las mismas: al escribir en una tabla de
 * cientos de renglones, solo trabaja el que cambió.
 */
const Row = memo(function Row({ row, number, errors, dispatch }: RowProps) {
  const edit = (change: Partial<PieceRow>) => dispatch({ type: "editPiece", key: row.key, change });
  const name = (field: keyof typeof FIELD_NAMES) => `${FIELD_NAMES[field]}, fila ${number}`;
  function remove(event: MouseEvent<HTMLButtonElement>) {
    // El botón va a desaparecer: el foco pasa al de la fila siguiente, para que quien usa el teclado siga en su lugar.
    const line = event.currentTarget.closest("tr");
    (line?.nextElementSibling ?? line?.previousElementSibling)?.querySelector("button")?.focus();
    dispatch({ type: "removeRow", key: row.key });
  }

  return (
    <tr>
      <th scope="row" className="vx-table__num pt-2.5 align-top">
        {number}
      </th>
      {TEXT_COLUMNS.map(({ field }) => (
        <td key={field}>
          <TextField
            label={name(field)}
            hideLabel
            fieldSize="sm"
            numeric={!isText(field)}
            className={WIDTHS[field]}
            value={row[field]}
            onChange={(event) => edit({ [field]: event.target.value })}
            error={asSentence(errors?.[field])}
          />
        </td>
      ))}
      <td>
        <SelectField
          label={name("turn")}
          hideLabel
          fieldSize="sm"
          className="min-w-36"
          value={row.turn}
          onChange={(event) => edit({ turn: event.target.value as Turn })}
          error={asSentence(errors?.turn)}
        >
          {TURNS.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectField>
      </td>
      <td>
        <input
          type="checkbox"
          className="vx-check mt-1.5"
          aria-label={name("stackable")}
          checked={row.stackable}
          onChange={(event) => edit({ stackable: event.target.checked })}
        />
      </td>
      <td>
        <Button
          size="sm"
          icon={appIcons.delete}
          aria-label={`Quitar fila ${number}`}
          onClick={remove}
        />
      </td>
    </tr>
  );
});

/** Propiedades de `PiecesTable`. */
export interface PiecesTableProps {
  rows: readonly PieceRow[];
  errors: Readonly<Record<number, PieceErrors>>;
  notices: readonly string[];
  /** Lo que dice el botón de deshacer. `null` si no hay nada que deshacer. */
  undoLabel: string | null;
  dispatch: Dispatch<LoadAction>;
}

/**
 * La captura de piezas: escribirlas en la tabla o pegarlas desde Excel.
 *
 * **Cómo funciona:** hay un recuadro para pegar, y pegar varias celdas dentro de la tabla hace lo mismo. Pegar una sola
 * celda en un campo funciona como siempre.
 */
export function PiecesTable({ rows, errors, notices, undoLabel, dispatch }: PiecesTableProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  function paste(event: ClipboardEvent, force: boolean) {
    const text = event.clipboardData.getData("text/plain");
    // Excel agrega un salto al final aunque se copie una sola celda: ese no cuenta.
    if (!force && !/[\t\n]/.test(text.trimEnd())) return;
    event.preventDefault();
    const result = parsePaste(text);
    dispatch("error" in result ? { type: "pasteFailed", error: result.error } : { type: "paste", ...result });
  }

  return (
    <section className="vx-panel flex flex-col gap-4" aria-labelledby="pieces-title">
      <h2 id="pieces-title" ref={heading} tabIndex={-1} className="text-h2">
        Piezas
      </h2>

      <label className="vx-field">
        <span className="vx-field__label">Pegar desde Excel</span>
        {/* Siempre vacío: no es para escribir, solo recibe lo que se pega. */}
        <textarea
          className="vx-input"
          rows={2}
          value=""
          onChange={() => {}}
          onPaste={(event) => paste(event, true)}
          placeholder="Copia las filas en Excel, haz clic aquí y pega"
        />
        <span className="vx-field__hint">
          Incluye la fila de encabezados, en cualquier orden. Sin ella, las columnas deben ir como en la tabla.
        </span>
      </label>

      {/* Siempre está, aunque vacía: un lector de pantalla solo anuncia lo que cambia en una región que ya conocía. El margen
          negativo quita el hueco que dejaría entre sus vecinos. */}
      <div role="status" className="flex flex-col items-start gap-2 empty:-mt-4">
        {notices.length > 0 && (
          <ul className="flex flex-col gap-1">
            {notices.map((notice) => (
              <li key={notice}>{notice}</li>
            ))}
          </ul>
        )}
        {undoLabel !== null && (
          <Button
            size="sm"
            icon={appIcons.undo}
            onClick={() => {
              // El botón desaparece al usarlo; el foco se queda en la sección.
              heading.current?.focus();
              dispatch({ type: "undo" });
            }}
          >
            {undoLabel}
          </Button>
        )}
      </div>

      <div className="overflow-x-auto" onPaste={(event) => paste(event, false)}>
        <table className="vx-table">
          <thead>
            <tr>
              <th scope="col" className="vx-table__num">
                Fila
              </th>
              {TEXT_COLUMNS.map(({ field, label }) => (
                <th key={field} scope="col" className={isText(field) ? undefined : "vx-table__num"}>
                  {label}
                </th>
              ))}
              <th scope="col">Giro</th>
              <th scope="col">Apilable</th>
              <td />
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <Row key={row.key} row={row} number={index + 1} errors={errors[row.key]} dispatch={dispatch} />
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button icon={appIcons.add} onClick={() => dispatch({ type: "addRow" })}>
          Agregar fila
        </Button>
        <Button icon={appIcons.delete} disabled={rows.every(isBlank)} onClick={() => dispatch({ type: "clearRows" })}>
          Vaciar tabla
        </Button>
      </div>
    </section>
  );
}
