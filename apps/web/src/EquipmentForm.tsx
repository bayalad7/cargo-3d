import { SelectField, TextField } from "@cargo-3d/ui";
import { formatInteger } from "@cargo-3d/viewer-3d/light";
import type { Dispatch } from "react";
import { equipmentCatalog, findEquipment } from "./equipment.ts";
import type { Load, LoadErrors } from "./load.ts";
import type { LoadAction } from "./loadReducer.ts";
import { asSentence } from "./pieces.ts";

/** Los grupos de la lista, en el orden del catálogo. */
const groups = [...new Set(equipmentCatalog.map(({ group }) => group))];

/** Propiedades de `EquipmentForm`. */
export interface EquipmentFormProps {
  load: Load;
  errors: LoadErrors;
  dispatch: Dispatch<LoadAction>;
}

/** Elegir el equipo del catálogo y su carga máxima, que se puede bajar o escribir si el catálogo no la tiene. */
export function EquipmentForm({ load, errors, dispatch }: EquipmentFormProps) {
  const equipment = findEquipment(load.equipmentId);
  const interior = equipment?.interior;

  return (
    <section className="vx-panel flex flex-col gap-4" aria-labelledby="equipment-title">
      <h2 id="equipment-title" className="text-h2">
        Equipo
      </h2>
      <div className="flex flex-wrap items-start gap-4">
        <SelectField
          label="Tipo de equipo"
          className="w-96 max-w-full"
          value={load.equipmentId}
          onChange={(event) => dispatch({ type: "chooseEquipment", id: event.target.value })}
          error={asSentence(errors.equipment)}
          hint={
            interior &&
            `Interior: ${formatInteger(interior.lengthMm)} × ${formatInteger(interior.widthMm)} × ${formatInteger(interior.heightMm)} mm`
          }
        >
          <option value="" disabled>
            Elige un equipo
          </option>
          {groups.map((group) => (
            <optgroup key={group} label={group}>
              {equipmentCatalog.filter((equipment) => equipment.group === group).map(({ id, name, unavailable }) => (
                <option key={id} value={id} disabled={unavailable !== null}>
                  {unavailable === null ? name : `${name} (${unavailable})`}
                </option>
              ))}
            </optgroup>
          ))}
        </SelectField>
        <TextField
          label="Carga máxima (kg)"
          numeric
          className="w-48"
          value={load.maxPayloadKg}
          onChange={(event) => dispatch({ type: "editPayload", text: event.target.value })}
          error={asSentence(errors.maxPayloadKg)}
          hint={equipment !== undefined && equipment.maxPayloadKg === null ? "El catálogo no la tiene: escríbela" : undefined}
        />
      </div>
      {equipment !== undefined && equipment.notices.length > 0 && (
        <ul className="flex flex-col gap-1 text-small text-ink-muted">
          {equipment.notices.map((notice) => (
            <li key={notice}>{notice}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
