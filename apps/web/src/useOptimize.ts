import type { ApiClient } from "@cargo-3d/api-client";
import type { EngineInput, InvalidInputResponse, LoadPlan } from "@cargo-3d/types";
import { useEffect, useRef, useState } from "react";

/** Cuánto se espera un plan, en milisegundos. La API contesta en 12 a lo más (2 de fila y 10 de cálculo); el resto es para la red. */
const TIMEOUT_MS = 15_000;

/** Por qué no hubo plan. `invalid` se corrige en la captura; los demás solo se explican. `unreachable`: no contestó la API. */
export type OptimizeFailure =
  | { kind: "invalid"; response: InvalidInputResponse }
  | { kind: "message" | "unreachable"; title: string; message: string };

/** En qué va el cálculo. */
export type OptimizeStatus = "idle" | "calculating";

/** Lo que regresa `useOptimize`. */
export interface Optimizer {
  status: OptimizeStatus;
  /**
   * Calcula el plan. Regresa el plan, la falla, o `null` si se canceló. No lanza errores.
   *
   * El plan llega sin revisar: su tipo es lo que promete el contrato. Antes de usarlo pasa por `checkPlan`.
   */
  optimize: (input: EngineInput) => Promise<{ plan: LoadPlan } | { failure: OptimizeFailure } | null>;
  /** Deja de esperar. La API también deja de calcular. */
  cancel: () => void;
}

const OFFLINE: OptimizeFailure = {
  kind: "unreachable",
  title: "No hay conexión con el servidor",
  message: "Revisa tu conexión y vuelve a calcular. Lo que capturaste sigue aquí.",
};

const TIMED_OUT: OptimizeFailure = {
  kind: "unreachable",
  title: "El cálculo tardó demasiado",
  message: "El servidor no contestó a tiempo. Vuelve a intentarlo o divide la carga.",
};

/** Qué hacer con cada código de error de la API; lo que pasó lo explica su `message`. */
const ADVICE: Readonly<Record<string, { title: string; advice: string }>> = {
  TOO_MANY_UNITS: { title: "Son demasiadas piezas", advice: "Divide la carga entre varios equipos." },
  BODY_TOO_LARGE: { title: "La carga es demasiado grande", advice: "Junta las piezas iguales en una sola fila." },
  TIME_LIMIT_EXCEEDED: { title: "El cálculo tardó demasiado", advice: "Divide la carga entre varios equipos." },
  SERVER_BUSY: { title: "El servidor está ocupado", advice: "Vuelve a calcular en un momento." },
  INTERNAL_ERROR: { title: "El motor falló", advice: "No es un problema de tu captura. Vuelve a intentarlo." },
};

/**
 * ¿Lo contestó la API? Los tipos no comprueban lo que llega de la red: otro servidor puede contestar con cualquier cosa.
 *
 * Solo distingue quién contestó. Si el plan está completo y es correcto lo dice `checkPlan`, que da un mensaje más útil.
 */
const hasField = (data: unknown, field: string) => typeof data === "object" && data !== null && field in data;

/**
 * Pide planes a la API, uno a la vez.
 *
 * **Cómo funciona:** cada cálculo tiene su `AbortController`. Empezar otro, cancelar o cerrar la pantalla lo aborta, y su
 * respuesta ya no cuenta.
 *
 * **Por qué así:** aquí no hay un efecto que consulte solo, como en `useEngineVersion`: calcular es algo que pide la
 * persona, y por eso es una función. El único efecto cancela al quitar la pantalla.
 */
export function useOptimize(api: ApiClient): Optimizer {
  const [status, setStatus] = useState<OptimizeStatus>("idle");
  const current = useRef<AbortController>(null);

  useEffect(() => () => current.current?.abort(), []);

  async function request(input: EngineInput, signal: AbortSignal): Promise<{ plan: LoadPlan } | { failure: OptimizeFailure }> {
    const timeout = AbortSignal.timeout(TIMEOUT_MS);
    try {
      const { data, error } = await api.POST("/plans/optimize", {
        body: input,
        signal: AbortSignal.any([signal, timeout]),
      });
      if (error === undefined) return data !== undefined && hasField(data, "placements") ? { plan: data } : { failure: OFFLINE };
      // Un error sin código no es de la API: lo contestó algo en el camino, como un proxy.
      if (!hasField(error, "code")) return { failure: OFFLINE };
      if ("problems" in error) return { failure: { kind: "invalid", response: error } };
      const { title, advice } = ADVICE[error.code] ?? { title: "No se pudo calcular", advice: "" };
      return { failure: { kind: "message", title, message: `${error.message}. ${advice}`.trim() } };
    } catch {
      return { failure: timeout.aborted ? TIMED_OUT : OFFLINE };
    }
  }

  return {
    status,
    async optimize(input) {
      current.current?.abort();
      const controller = new AbortController();
      current.current = controller;
      setStatus("calculating");
      const result = await request(input, controller.signal);
      // Se canceló o empezó otro cálculo: este ya no cuenta.
      if (controller.signal.aborted) return null;
      setStatus("idle");
      return result;
    },
    cancel() {
      current.current?.abort();
      setStatus("idle");
    },
  };
}
