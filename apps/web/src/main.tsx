import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { api } from "./api.ts";
import { App } from "./App.tsx";
import { ErrorBoundary } from "./ErrorBoundary.tsx";
import "./main.css";

// El <div id="root"> de index.html. Para TypeScript puede no existir, así que se revisa.
const root = document.getElementById("root");
if (root === null) throw new Error('index.html no tiene el elemento con id "root"');

// StrictMode solo actúa en desarrollo: monta cada componente dos veces para descubrir efectos que no se limpian.
// Por eso, con `pnpm dev`, se ven dos consultas a /api/health al abrir la página.
createRoot(root).render(
  <StrictMode>
    <ErrorBoundary fallback={<p className="p-8">Algo falló en la pantalla. Recarga la página para continuar.</p>}>
      <App api={api} />
    </ErrorBoundary>
  </StrictMode>,
);
