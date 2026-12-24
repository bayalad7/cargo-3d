import { formatInteger, formatKg } from "./format.ts";
import type { ScenePiece } from "./scene.ts";

/** Lo que se lee de una pieza al señalarla: id, unidad, descripción, peso y medidas. */
export function PieceLabel({ piece }: { piece: ScenePiece }) {
  const { length, width, height } = piece.sizeMm;
  return (
    // wrap-anywhere: un id puede traer 64 caracteres sin espacios, y en un celular no cabe en un renglón.
    <div className="flex flex-col gap-1 rounded-md border border-line bg-card p-3 wrap-anywhere text-ink shadow-float">
      <p className="text-label">
        {piece.itemId}
        <span className="text-ink-muted">
          {" "}
          · unidad {piece.unit}
          {piece.quantity !== null && ` de ${piece.quantity}`}
        </span>
      </p>
      {piece.description !== null && <p className="text-small text-ink-muted">{piece.description}</p>}
      <p className="font-mono text-data">{piece.weightKg === null ? "Peso desconocido" : formatKg(piece.weightKg)}</p>
      <p className="font-mono text-data text-ink-muted">
        {formatInteger(length)} × {formatInteger(width)} × {formatInteger(height)} mm
      </p>
      {piece.outOfGauge && <p className="text-small">Sobresale del equipo</p>}
    </div>
  );
}
