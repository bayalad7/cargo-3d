import type { ApiClient } from "@cargo-3d/api-client";
import { useEffect, useState } from "react";

/** Cuánto se espera a la API antes de darla por desconectada, en milisegundos. */
const TIMEOUT_MS = 5_000;

/**
 * En qué va la conexión con la API.
 *
 * **Por qué así:** es una unión de tres formas y no varios campos sueltos (`loading`, `error`, `version`). La versión solo
 * existe si hay conexión, y una combinación imposible, como «cargando y con error», no se puede escribir.
 */
export type Connection =
  | { status: "checking" }
  | { status: "connected"; engineVersion: string }
  | { status: "offline" };

/** Lo que regresa `useEngineVersion`. */
export interface EngineVersion {
  connection: Connection;
  /** Vuelve a preguntar. Si había una consulta en curso, la cancela. */
  recheck: () => void;
}

/**
 * Pregunta una vez la versión del motor. Regresa `null` si no hay conexión: sin red, API apagada, tiempo agotado o contestó
 * otro servidor son lo mismo para quien usa la pantalla. No lanza errores.
 */
export async function fetchEngineVersion(api: ApiClient, signal?: AbortSignal): Promise<string | null> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  try {
    // Se detiene con lo que ocurra primero: quien pregunta ya no la necesita, o el tiempo límite.
    const { data } = await api.GET("/health", { signal: signal === undefined ? timeout : AbortSignal.any([signal, timeout]) });
    // Los tipos no comprueban lo que llega de la red: otro servidor puede contestar 200 con otra cosa.
    const engineVersion: unknown = data?.engineVersion;
    return typeof engineVersion === "string" ? engineVersion : null;
  } catch {
    return null;
  }
}

/**
 * Pregunta a la API qué versión del motor tiene, al abrir la pantalla y cada vez que se llama a `recheck`.
 *
 * **Cómo funciona:** `attempt` es el número de intento. El efecto depende de él: al cambiar, React limpia el intento
 * anterior (cancela su petición) y corre el efecto otra vez.
 *
 * **Por qué así:** sin cancelar, la respuesta de un intento viejo podría llegar tarde y tapar la del nuevo.
 *
 * @param api El cliente. Tiene que ser siempre el mismo objeto: si cambia en cada dibujo, se consulta sin parar.
 */
export function useEngineVersion(api: ApiClient): EngineVersion {
  const [connection, setConnection] = useState<Connection>({ status: "checking" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function check() {
      const engineVersion = await fetchEngineVersion(api, controller.signal);
      // Si lo canceló la limpieza, este intento ya no cuenta y no toca el estado.
      if (controller.signal.aborted) return;
      setConnection(engineVersion === null ? { status: "offline" } : { status: "connected", engineVersion });
    }

    void check();
    return () => controller.abort();
  }, [api, attempt]);

  function recheck() {
    setConnection({ status: "checking" });
    setAttempt((current) => current + 1);
  }

  return { connection, recheck };
}
