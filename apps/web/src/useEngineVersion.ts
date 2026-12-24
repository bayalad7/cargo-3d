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
      try {
        const { data } = await api.GET("/health", {
          // Se detiene con lo que ocurra primero: la limpieza del efecto o el tiempo límite.
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(TIMEOUT_MS)]),
        });
        if (controller.signal.aborted) return;
        // Los tipos no comprueban lo que llega de la red: otro servidor puede contestar 200 con otra cosa.
        const engineVersion: unknown = data?.engineVersion;
        setConnection(
          typeof engineVersion === "string" ? { status: "connected", engineVersion } : { status: "offline" },
        );
      } catch {
        // Sin red, API apagada, tiempo agotado o contestó otro servidor: para quien usa la pantalla es lo mismo.
        // Si lo canceló la limpieza, este intento ya no cuenta y no toca el estado.
        if (!controller.signal.aborted) setConnection({ status: "offline" });
      }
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
