import type { EngineInput, LoadPlan } from "@cargo-3d/types";
import { Button, appIcons } from "@cargo-3d/ui";
import { formatInteger } from "@cargo-3d/viewer-3d/light";
import { buildReport, describeIssues, type PlanCheck } from "./planCheck.ts";

/** Cuántos problemas se listan. Un error del motor suele repetirse en cientos de piezas; el reporte los lleva todos. */
const MAX_LISTED = 5;

/** Guarda un texto como archivo en la computadora. */
function download({ name, content }: { name: string; content: string }) {
  const url = URL.createObjectURL(new Blob([content], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  // El navegador necesita la dirección hasta que empieza la descarga.
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

/** Propiedades de `PlanAlert`. */
export interface PlanAlertProps {
  input: EngineInput;
  plan: LoadPlan;
  check: PlanCheck;
  /** La del motor que hizo este plan; `null` si no se pudo saber. */
  engineVersion: Promise<string | null>;
}

/**
 * La alerta de un plan que no pasó el validador.
 *
 * No debería verse nunca: si aparece, el motor tiene un error. Por eso ofrece un archivo con todo lo necesario para repetirlo.
 */
export function PlanAlert({ input, plan, check, engineVersion }: PlanAlertProps) {
  const problems = describeIssues(check, plan);
  const hidden = problems.length - MAX_LISTED;
  const save = async () => download(buildReport(input, plan, check.issues, await engineVersion, new Date()));

  return (
    <div role="alert" className="flex flex-col items-start gap-2 rounded-lg bg-danger-soft p-4 text-danger-ink">
      <h3 className="text-h2">No uses este plan para cargar</h3>
      <p>
        {check.drawable
          ? "La revisión automática encontró errores en el plan. Es una falla del sistema, no de tu captura."
          : "El plan llegó incompleto y no se puede mostrar. Es una falla del sistema, no de tu captura."}
      </p>
      <ul className="flex list-inside list-disc flex-col gap-1 wrap-anywhere">
        {problems.slice(0, MAX_LISTED).map((problem, index) => (
          <li key={index}>{problem}</li>
        ))}
        {hidden > 0 && <li>{hidden === 1 ? "Y 1 problema más." : `Y ${formatInteger(hidden)} problemas más.`}</li>}
      </ul>
      <p>Descarga el reporte para que se pueda corregir. Lleva el equipo y las piezas que capturaste.</p>
      <Button size="sm" icon={appIcons.download} onClick={() => void save()}>
        Descargar reporte
      </Button>
    </div>
  );
}
