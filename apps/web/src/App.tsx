import type { ApiClient } from "@cargo-3d/api-client";
import type { EngineInput, LoadPlan } from "@cargo-3d/types";
import { Button, Logo, StatusBadge, appIcons, type Status } from "@cargo-3d/ui";
import { useLayoutEffect, useReducer, useRef, useState } from "react";
import { EquipmentForm } from "./EquipmentForm.tsx";
import { ErrorBoundary } from "./ErrorBoundary.tsx";
import { NO_ERRORS, buildInput, placeProblems, type Load } from "./load.ts";
import { initialLoadState, loadReducer } from "./loadReducer.ts";
import { PiecesTable } from "./PiecesTable.tsx";
import { checkPlan, type PlanCheck } from "./planCheck.ts";
import { PlanResult } from "./PlanResult.tsx";
import { fetchEngineVersion, useEngineVersion, type Connection } from "./useEngineVersion.ts";
import { useOptimize } from "./useOptimize.ts";
import { loadViewer } from "./viewer.tsx";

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
  check: PlanCheck;
  /**
   * La versión del motor cuando llegó un plan con problemas, para su reporte. La de la píldora puede ser vieja: se consultó
   * al abrir la página. Es una promesa para mostrar la alerta sin esperar la respuesta.
   */
  engineVersion: Promise<string | null>;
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
 * calculó: si ya no es la misma, se avisa que el plan es viejo. Todo plan pasa por el validador (`checkPlan`) antes de verse.
 */
export function App({ api }: AppProps) {
  const { connection, recheck } = useEngineVersion(api);
  const { status, optimize, cancel } = useOptimize(api);
  const [{ load, errors, notices, undo }, dispatch] = useReducer(loadReducer, initialLoadState);
  const [failure, setFailure] = useState<{ title: string; message: string } | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const alert = useRef<HTMLDivElement>(null);
  const connectionBadge = useRef<HTMLSpanElement>(null);
  const calculateButton = useRef<HTMLButtonElement>(null);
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
    if (calculating) return;
    setFailure(null);
    const built = buildInput(load);
    dispatch({ type: "showErrors", errors: "errors" in built ? built.errors : NO_ERRORS });
    if ("errors" in built) return;
    // El visor se descarga mientras la API calcula. Si falla, lo dice el lugar donde va el dibujo.
    void loadViewer();
    const answer = await optimize(built.input);
    if (answer === null) return;
    // El cálculo también dice cómo está la conexión. Si no coincide con la píldora, se vuelve a preguntar.
    const reached = "plan" in answer || answer.failure.kind !== "unreachable";
    if (reached !== (connection.status === "connected")) recheck();
    if ("plan" in answer) {
      const check = checkPlan(built.input, answer.plan);
      const engineVersion = check.issues.length === 0 ? Promise.resolve(null) : fetchEngineVersion(api);
      setResult({ load, input: built.input, plan: answer.plan, check, engineVersion });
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
          <StatusBadge ref={connectionBadge} tabIndex={-1} status={badge.status} live={connection.status === "checking"} announce>
            {badge.label}
          </StatusBadge>
          {connection.status === "offline" && (
            <Button
              size="sm"
              onClick={() => {
                // Este botón desaparece al usarlo: el foco pasa a la píldora, que dirá el resultado.
                connectionBadge.current?.focus();
                recheck();
              }}
            >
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
              {/* tabIndex: si la lista es larga, quien usa el teclado la desliza con las flechas. */}
              <ul
                tabIndex={0}
                aria-label="Datos por corregir"
                className="flex max-h-60 list-inside list-disc flex-col gap-1 overflow-y-auto focus-visible:outline-2 focus-visible:outline-focus"
              >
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
        {/* aria-disabled y no disabled: un botón con disabled pierde el foco, y al cancelar no habría a dónde regresar. */}
        <Button
          ref={calculateButton}
          variant="primary"
          icon={appIcons.optimize}
          aria-disabled={calculating}
          onClick={() => void calculate()}
        >
          Calcular plan
        </Button>
        {calculating && (
          <Button
            onClick={() => {
              calculateButton.current?.focus();
              cancel();
            }}
          >
            Cancelar
          </Button>
        )}
        {/* Siempre está, aunque vacía: un lector de pantalla solo anuncia lo que cambia en una región que ya conocía. */}
        <div role="status">
          {calculating && (
            <StatusBadge status="progress" live>
              Calculando
            </StatusBadge>
          )}
        </div>
      </div>

      {result !== null && (
        <ErrorBoundary
          resetKey={result}
          fallback={
            <p role="alert" className="rounded-lg bg-danger-soft p-4 text-danger-ink">
              El plan llegó, pero no se pudo mostrar. Lo que capturaste sigue aquí: vuelve a calcular.
            </p>
          }
        >
          <PlanResult
            input={result.input}
            plan={result.plan}
            check={result.check}
            engineVersion={result.engineVersion}
            outdated={result.load !== load}
            headingRef={resultHeading}
          />
        </ErrorBoundary>
      )}
    </main>
  );
}
