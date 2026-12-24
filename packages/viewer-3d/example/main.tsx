import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { LoadPlanViewer } from "../src/index.ts";
import { contractExamples, heavyExample } from "./examples.ts";
import "./main.css";

const examples = [...contractExamples, heavyExample()];

/** Página para revisar el visor sin la API: los ejemplos del contrato, con los ejes a la vista. */
function ExamplePage() {
  // El ejemplo va en la dirección (…/#maritime/dry/20dv-heavy) para poder recargar o compartir la misma vista.
  const [name, setName] = useState(decodeURIComponent(location.hash.slice(1)) || "maritime/dry/20dv-heavy");
  const [showAxes, setShowAxes] = useState(true);
  const example = examples.find((candidate) => candidate.name === name) ?? examples[0];

  return (
    <main className="flex h-dvh flex-col gap-4 p-4">
      <header className="flex flex-wrap items-center gap-4">
        <h1 className="text-h2">Ejemplos del visor 3D</h1>
        <label className="flex items-center gap-2 text-label">
          Ejemplo
          <select
            className="rounded-md border border-line bg-card p-2 text-ink"
            value={example?.name}
            onChange={(event) => {
              setName(event.target.value);
              location.hash = event.target.value;
            }}
          >
            {examples.map((candidate) => (
              <option key={candidate.name}>{candidate.name}</option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-label">
          <input type="checkbox" checked={showAxes} onChange={(event) => setShowAxes(event.target.checked)} />
          Mostrar ejes
        </label>
      </header>
      <div className="min-h-0 flex-1 overflow-hidden rounded-lg border border-line">
        {example !== undefined && <LoadPlanViewer input={example.input} plan={example.plan} showAxes={showAxes} />}
      </div>
    </main>
  );
}

const root = document.getElementById("root");
if (root === null) throw new Error('index.html no tiene el elemento con id "root"');
createRoot(root).render(
  <StrictMode>
    <ExamplePage />
  </StrictMode>,
);
