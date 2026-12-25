import type { ApiClient } from "@cargo-3d/api-client";
import type { EngineInput, LoadPlan } from "@cargo-3d/types";
import { Button, Logo, StatusBadge, appIcons, type Status } from "@cargo-3d/ui";
import { useLayoutEffect, useReducer, useRef, useState } from "react";
import { EquipmentForm } from "./EquipmentForm.tsx";
import { NO_ERRORS, buildInput, placeProblems, type Load } from "./load.ts";
import { initialLoadState, loadReducer } from "./loadReducer.ts";
import { PiecesTable } from "./PiecesTable.tsx";
import { PlanResult } from "./PlanResult.tsx";
import { useEngineVersion, type Connection } from "./useEngineVersion.ts";
import { useOptimize } from "./useOptimize.ts";

/** Cómo se ve cada estado de la conexión: el color de la píldora y su texto. */
const badges: Readonly<Record<Connection["status"], { status: Status; label: string }>> = {
  checking: { status: "progress", label: "Consultando" },
  connected: { status: "success", label: "Conectado" },
  offline: { status: "danger", label: "Sin conexión" },
};

/** Un plan y la carga con la que se calculó. */
interface Result {
  load: Load;
  input: EngineInput;
  plan: LoadPlan;
}

/** Propiedades de `App`. */
export interface AppProps {
  /** El cliente de la API. Llega de fuera para que las pruebas pongan uno sin red. */
  api: ApiClient;
}

/**
 * La pantalla: capturar el equipo y las piezas, calcular y ver el plan.
 *
 * **Cómo funciona:** `loadReducer` guarda la captura y `useOptimize` habla con la API. Al calcular, la captura se convierte
 * en la entrada del motor (`buildInput`); si algo no se puede leer, no se manda. El resultado guarda la carga con la que se
 * calculó: si ya no es la misma, se avisa que el plan es viejo.
 */
export function App({ api }: AppProps) {
  const { connection, recheck } = useEngineVersion(api);
  const { status, optimize, cancel } = useOptimize(api);
  const [{ load, errors, notices, undo }, dispatch] = useReducer(loadReducer, initialLoadState);
  const [failure, setFailure] = useState<{ title: string; message: string } | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const alert = useRef<HTMLDivElement>(null);
  const badge = badges[connection.status];
  const calculating = status === "calculating";

  // Lleva a la persona a lo que acaba de aparecer: el plan o lo que hay que corregir. Enfocar también desliza la página.
  useLayoutEffect(() => resultHeading.current?.focus(), [result]);
  // Van por separado: el resumen cambia al escribir, y no debe quitarle el foco al campo por una falla anterior.
  useLayoutEffect(() => {
    if (failure !== null) alert.current?.focus();
  }, [failure]);
  useLayoutEffect(() => {
    if (errors.summary.length > 0) alert.current?.focus();
  }, [errors.summary]);

  async function calculate() {
    setFailure(null);
    const built = buildInput(load);
    dispatch({ type: "showErrors", errors: "errors" in built ? built.errors : NO_ERRORS });
    if ("errors" in built) return;
    const answer = await optimize(built.input);
    if (answer === null) return;
    if ("plan" in answer) {
      setResult({ load, input: built.input, plan: answer.plan });
    } else if (answer.failure.kind === "invalid") {
      dispatch({ type: "showErrors", errors: placeProblems(answer.failure.response, built.rowKeys, load.rows) });
    } else {
      setFailure(answer.failure);
    }
  }

  return (
    <main className="mx-auto flex max-w-7xl flex-col gap-6 p-4 sm:p-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1>
          <Logo height={40} />
        </h1>
        <div className="flex flex-wrap items-center gap-3">
          {connection.status === "connected" && (
            <span className="text-small text-ink-muted">
              Motor <span className="vx-data">{connection.engineVersion}</span>
            </span>
          )}
          <StatusBadge status={badge.status} live={connection.status === "checking"} announce>
            {badge.label}
          </StatusBadge>
          {connection.status === "offline" && (
            <Button size="sm" onClick={recheck}>
              Comprobar conexión
            </Button>
          )}
        </div>
      </header>

      <EquipmentForm load={load} errors={errors} dispatch={dispatch} />
      <PiecesTable rows={load.rows} errors={errors.rows} notices={notices} undoLabel={undo?.label ?? null} dispatch={dispatch} />

      {(failure !== null || errors.summary.length > 0) && (
        <div ref={alert} tabIndex={-1} role="alert" className="flex flex-col gap-2 rounded-lg bg-danger-soft p-4 text-danger-ink">
          {failure === null ? (
            <>
              <h2 className="text-h2">Corrige estos datos para calcular</h2>
              <ul className="flex max-h-60 list-inside list-disc flex-col gap-1 overflow-y-auto">
                {errors.summary.map((sentence, index) => (
                  <li key={index}>{sentence}</li>
                ))}
              </ul>
            </>
          ) : (
            <>
              <h2 className="text-h2">{failure.title}</h2>
              <p>{failure.message}</p>
            </>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" icon={appIcons.optimize} disabled={calculating} onClick={() => void calculate()}>
          Calcular plan
        </Button>
        {calculating && (
          <>
            <Button onClick={cancel}>Cancelar</Button>
            <StatusBadge status="progress" live announce>
              Calculando
            </StatusBadge>
          </>
        )}
      </div>

      {result !== null && (
        <PlanResult input={result.input} plan={result.plan} outdated={result.load !== load} headingRef={resultHeading} />
      )}
    </main>
  );
}
