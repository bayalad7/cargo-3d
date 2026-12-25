import type { EngineInput, LoadPlan, UnplacedReason } from "@cargo-3d/types";
import { Icon, StatusBadge, appIcons, type LucideIcon } from "@cargo-3d/ui";
import { LoadPlanViewer, formatInteger, formatKg, pieceColor } from "@cargo-3d/viewer-3d";
import { useMemo, type Ref } from "react";
import { formatPercent } from "./numbers.ts";

/** Por qué no se acomodó una pieza. Al ser un `Record` del tipo del contrato, un motivo nuevo sin texto no compila. */
const REASONS: Readonly<Record<UnplacedReason, string>> = {
  EXCEEDS_DIMENSIONS: "es más grande que el equipo",
  EXCEEDS_DOOR: "no pasa por la puerta",
  EXCEEDS_MAX_WEIGHT: "una sola pesa más que la carga máxima",
  WEIGHT_LIMIT_REACHED: "ya no alcanza el peso",
  NO_SPACE_AVAILABLE: "ya no hay espacio",
  TIME_LIMIT_REACHED: "se acabó el tiempo de cálculo",
};

/** Un renglón de la lista: cuántas se acomodaron de cada tipo y por qué faltaron las demás. */
interface PieceSummary {
  id: string;
  description: string | undefined;
  requested: number;
  placed: number;
  unplaced: string[];
}

function summarize(input: EngineInput, plan: LoadPlan): PieceSummary[] {
  const placed = new Map<string, number>();
  for (const { itemId } of plan.placements) placed.set(itemId, (placed.get(itemId) ?? 0) + 1);
  return input.items.map(({ id, description, quantity }) => ({
    id,
    description,
    requested: quantity,
    placed: placed.get(id) ?? 0,
    unplaced: plan.unplaced
      .filter(({ itemId }) => itemId === id)
      .map(({ quantity: count, reason }) => `${formatInteger(count)}: ${REASONS[reason] ?? reason}`),
  }));
}

function Metric({ icon, label, value }: { icon: LucideIcon; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className="vx-kpi__icon">
        <Icon icon={icon} size="lg" />
      </span>
      <div>
        <dt className="vx-kpi__label">{label}</dt>
        <dd className="vx-kpi__value">{value}</dd>
      </div>
    </div>
  );
}

/** Propiedades de `PlanResult`. */
export interface PlanResultProps {
  /** La carga con la que se calculó, no la que está ahora en la captura. */
  input: EngineInput;
  plan: LoadPlan;
  /** La captura cambió después de calcular. */
  outdated: boolean;
  /** El título, para llevar ahí el foco cuando llega el plan. */
  headingRef: Ref<HTMLHeadingElement>;
}

/** El plan: métricas, dibujo 3D y lista de piezas. El color de la lista es el mismo del dibujo. */
export function PlanResult({ input, plan, outdated, headingRef }: PlanResultProps) {
  const pieces = useMemo(() => summarize(input, plan), [input, plan]);
  const { metrics } = plan;
  const total = metrics.placedCount + metrics.unplacedCount;

  return (
    <section className="vx-panel flex flex-col gap-4" aria-labelledby="result-title">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="result-title" ref={headingRef} tabIndex={-1} className="scroll-mt-4 text-h2">
          Plan de carga
        </h2>
        {metrics.unplacedCount === 0 ? (
          <StatusBadge status="success">Todo cupo</StatusBadge>
        ) : (
          <StatusBadge status="warning">
            {metrics.unplacedCount === 1 ? "No cupo 1 pieza" : `No cupieron ${formatInteger(metrics.unplacedCount)} piezas`}
          </StatusBadge>
        )}
        {outdated && <StatusBadge status="delayed">Cambiaste la carga: vuelve a calcular</StatusBadge>}
      </div>

      <dl className="flex flex-wrap gap-x-8 gap-y-4">
        <Metric
          icon={appIcons.pieces}
          label="Piezas colocadas"
          value={`${formatInteger(metrics.placedCount)} de ${formatInteger(total)}`}
        />
        <Metric icon={appIcons.volume} label="Volumen ocupado" value={formatPercent(metrics.volumeUtilization)} />
        <Metric icon={appIcons.weight} label="Peso ocupado" value={formatPercent(metrics.weightUtilization)} />
        <Metric
          icon={appIcons.weight}
          label={`Peso cargado, de ${formatKg(input.container.maxPayloadKg)}`}
          value={formatKg(metrics.loadedWeightKg)}
        />
      </dl>

      <div className="h-120 overflow-hidden rounded-md border border-line">
        <LoadPlanViewer input={input} plan={plan} />
      </div>

      <div className="overflow-x-auto">
        <table className="vx-table">
          <thead>
            <tr>
              <th scope="col">Pieza</th>
              <th scope="col">Descripción</th>
              <th scope="col" className="vx-table__num">
                Colocadas
              </th>
              <th scope="col">No cupieron</th>
            </tr>
          </thead>
          <tbody>
            {pieces.map((piece, index) => (
              <tr key={piece.id}>
                <td>
                  <span className="flex items-center gap-2">
                    <span aria-hidden className="size-3 flex-none rounded-sm" style={{ backgroundColor: pieceColor(index) }} />
                    {piece.id}
                  </span>
                </td>
                <td className="text-ink-muted">{piece.description}</td>
                <td className="vx-table__num vx-data whitespace-nowrap">
                  {formatInteger(piece.placed)} de {formatInteger(piece.requested)}
                </td>
                <td>{piece.unplaced.join("; ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
