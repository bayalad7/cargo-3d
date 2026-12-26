import type { EngineInput, LoadPlan, UnplacedReason } from "@cargo-3d/types";
import { Icon, StatusBadge, appIcons, type LucideIcon } from "@cargo-3d/ui";
import { formatInteger, formatKg, pieceColor } from "@cargo-3d/viewer-3d/light";
import { Suspense, useMemo, type Ref } from "react";
import { ErrorBoundary } from "./ErrorBoundary.tsx";
import { formatPercent } from "./numbers.ts";
import { PlanAlert } from "./PlanAlert.tsx";
import type { PlanCheck } from "./planCheck.ts";
import { PlanViewer } from "./viewer.tsx";

/** Por qué no se acomodó una pieza. Al ser un `Record` del tipo del contrato, un motivo nuevo sin texto no compila. */
const REASONS: Readonly<Record<UnplacedReason, string>> = {
  EXCEEDS_DIMENSIONS: "es más grande que el equipo",
  EXCEEDS_DOOR: "no pasa por la puerta",
  EXCEEDS_MAX_WEIGHT: "una sola pesa más que la carga máxima",
  WEIGHT_LIMIT_REACHED: "ya no alcanza el peso",
  NO_SPACE_AVAILABLE: "no queda un hueco donde se pueda apoyar o apilar",
  DELIVERY_ORDER_BLOCKED: "le taparía la salida a otra entrega, u otra se la taparía",
  AXLE_LIMIT_EXCEEDED: "los ejes cargarían de más",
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

/** Una cifra del resumen. Es parte de una lista: una `<dl>` no admite el ícono entre sus términos. */
function Metric({ icon, label, value }: { icon: LucideIcon; label: string; value: string }) {
  return (
    <li className="flex items-center gap-3">
      <span className="vx-kpi__icon">
        <Icon icon={icon} size="lg" />
      </span>
      <div>
        <p className="vx-kpi__label">{label}</p>
        <p className="vx-kpi__value">{value}</p>
      </div>
    </li>
  );
}

/** Propiedades de `PlanResult`. */
export interface PlanResultProps {
  /** La carga con la que se calculó, no la que está ahora en la captura. */
  input: EngineInput;
  plan: LoadPlan;
  /** Lo que dijo el validador. Si `drawable` es falso, `plan` no cumple su tipo y no se lee. */
  check: PlanCheck;
  /** Para el reporte, si el plan tiene problemas. */
  engineVersion: Promise<string | null>;
  /** La captura cambió después de calcular. */
  outdated: boolean;
  /** El título, para llevar ahí el foco cuando llega el plan. */
  headingRef: Ref<HTMLHeadingElement>;
}

/** La píldora con el resultado. Si el plan tiene errores, no se dice que todo cupo. */
function ResultBadge({ plan, check }: Pick<PlanResultProps, "plan" | "check">) {
  if (check.issues.length > 0) return <StatusBadge status="danger">Plan con errores</StatusBadge>;
  const { unplacedCount } = plan.metrics;
  if (unplacedCount === 0) return <StatusBadge status="success">Todo cupo</StatusBadge>;
  return (
    <StatusBadge status="warning">
      {unplacedCount === 1 ? "No cupo 1 pieza" : `No cupieron ${formatInteger(unplacedCount)} piezas`}
    </StatusBadge>
  );
}

/** El plan que llegó: la alerta si no pasó la revisión y, si se puede mostrar, su contenido. */
export function PlanResult({ input, plan, check, engineVersion, outdated, headingRef }: PlanResultProps) {
  return (
    <section className="vx-panel flex flex-col gap-4" aria-labelledby="result-title">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="result-title" ref={headingRef} tabIndex={-1} className="scroll-mt-4 text-h2">
          Plan de carga
        </h2>
        <ResultBadge plan={plan} check={check} />
        {/* Siempre está, aunque vacía, para que un lector de pantalla anuncie el aviso cuando llega. */}
        <div role="status">{outdated && <StatusBadge status="delayed">Cambiaste la carga: vuelve a calcular</StatusBadge>}</div>
      </div>

      {check.issues.length > 0 && <PlanAlert input={input} plan={plan} check={check} engineVersion={engineVersion} />}
      {check.drawable && (
        // La alerta queda afuera: si un plan malo hace fallar los detalles, tiene que seguir a la vista.
        <ErrorBoundary resetKey={plan} fallback={<p role="alert">No se pudo mostrar el contenido del plan. Vuelve a calcular.</p>}>
          <PlanDetails input={input} plan={plan} />
        </ErrorBoundary>
      )}
    </section>
  );
}

/** Métricas, dibujo 3D y lista de piezas. El color de la lista es el mismo del dibujo. */
function PlanDetails({ input, plan }: Pick<PlanResultProps, "input" | "plan">) {
  const pieces = useMemo(() => summarize(input, plan), [input, plan]);
  const { metrics } = plan;

  return (
    <>
      <ul className="flex flex-wrap gap-x-8 gap-y-4">
        <Metric
          icon={appIcons.pieces}
          label="Piezas colocadas"
          value={`${formatInteger(metrics.placedCount)} de ${formatInteger(metrics.placedCount + metrics.unplacedCount)}`}
        />
        <Metric icon={appIcons.volume} label="Volumen ocupado" value={formatPercent(metrics.volumeUtilization)} />
        <Metric icon={appIcons.weight} label="Peso ocupado" value={formatPercent(metrics.weightUtilization)} />
        <Metric
          icon={appIcons.weight}
          label={`Peso cargado, de ${formatKg(input.container.maxPayloadKg)}`}
          value={formatKg(metrics.loadedWeightKg)}
        />
      </ul>

      <div className="h-120 overflow-hidden rounded-md border border-line">
        <ErrorBoundary
          resetKey={plan}
          fallback={
            // Recargar hace falta si se publicó otra versión: el archivo del visor que pide esta página ya no existe.
            <p className="p-4">
              No se pudo mostrar la vista 3D. La lista de piezas sigue abajo. Vuelve a calcular; si sigue igual, copia tus piezas y
              recarga la página.
            </p>
          }
        >
          <Suspense fallback={<p className="p-4 text-ink-muted">Cargando la vista 3D…</p>}>
            <PlanViewer input={input} plan={plan} />
          </Suspense>
        </ErrorBoundary>
      </div>

      {/* tabIndex: en una pantalla angosta, quien usa el teclado la desliza con las flechas. */}
      <div
        role="region"
        aria-label="Piezas del plan"
        tabIndex={0}
        className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-focus"
      >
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
    </>
  );
}
