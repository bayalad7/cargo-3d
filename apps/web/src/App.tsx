import type { ApiClient } from "@cargo-3d/api-client";
import { Button, Logo, StatusBadge, type Status } from "@cargo-3d/ui";
import { useEngineVersion, type Connection } from "./useEngineVersion.ts";

/** Cómo se ve cada estado de la conexión: el color de la píldora y su texto. */
const badges: Readonly<Record<Connection["status"], { status: Status; label: string }>> = {
  checking: { status: "progress", label: "Consultando" },
  connected: { status: "success", label: "Conectado" },
  offline: { status: "danger", label: "Sin conexión" },
};

/** Propiedades de `App`. */
export interface AppProps {
  /** El cliente de la API. Llega de fuera para que las pruebas pongan uno sin red. */
  api: ApiClient;
}

/**
 * La primera pantalla: el nombre del producto y la versión del motor que responde la API.
 *
 * **Cómo funciona:** no sabe cómo se hace la consulta; `useEngineVersion` le da el estado y ella lo dibuja. Cuando el
 * estado cambia, React vuelve a llamar a esta función y actualiza solo lo que quedó distinto en la página.
 */
export function App({ api }: AppProps) {
  const { connection, recheck } = useEngineVersion(api);
  const badge = badges[connection.status];

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-6 p-8">
      <header className="flex flex-col gap-2">
        <h1>
          <Logo height={40} />
        </h1>
        <p className="text-body text-ink-muted">Planeación de carga 3D</p>
      </header>

      <section className="vx-panel flex flex-col gap-4" aria-labelledby="engine-title">
        <div className="flex items-center justify-between gap-4">
          <h2 id="engine-title" className="text-h2">
            Motor de optimización
          </h2>
          <StatusBadge status={badge.status} live={connection.status === "checking"} announce>
            {badge.label}
          </StatusBadge>
        </div>

        {connection.status === "connected" && (
          <p>
            Versión <span className="vx-data">{connection.engineVersion}</span>
          </p>
        )}
        {connection.status === "checking" && <p className="text-ink-muted">Consultando la versión del motor…</p>}
        {connection.status === "offline" && (
          <p>No hay conexión con la API. Revisa que esté encendida y vuelve a comprobar.</p>
        )}

        <Button className="self-start" onClick={recheck}>
          Comprobar conexión
        </Button>
      </section>
    </main>
  );
}
