import { useId, type ComponentPropsWithRef, type ReactNode } from "react";
import { cx } from "../cx";

/** Lo que tienen en común los campos: etiqueta, ayuda y error. */
interface FieldOptions {
  /** Qué se escribe aquí. Siempre hace falta, aunque no se vea. */
  label: string;
  /** Esconde la etiqueta y la deja para los lectores de pantalla. Para celdas de una tabla, que ya tienen encabezado. */
  hideLabel?: boolean;
  /** Ayuda debajo del campo. */
  hint?: ReactNode;
  /** Qué está mal. Marca el campo y reemplaza a la ayuda. */
  error?: string | undefined;
  /** `sm` (28 px) dentro de una tabla; `md` (36 px) en el resto. */
  fieldSize?: "md" | "sm";
}

/** TextFieldProps son las propiedades de `TextField`: las de un `<input>` más las del sistema. */
export interface TextFieldProps extends ComponentPropsWithRef<"input">, FieldOptions {
  /** Un peso o una medida: letra mono, a la derecha y, en el celular, teclado de números. */
  numeric?: boolean;
}

/** SelectFieldProps son las propiedades de `SelectField`: las de un `<select>` más las del sistema. */
export interface SelectFieldProps extends ComponentPropsWithRef<"select">, FieldOptions {}

/** Arma lo que rodea al control y le da los atributos que lo unen con su error o su ayuda. */
function useField({ label, hideLabel = false, hint, error }: FieldOptions) {
  const id = useId();
  const messageId = `${id}-message`;
  const message = error ?? hint;
  return {
    control: {
      id,
      ...(hideLabel ? { "aria-label": label } : {}),
      ...(error === undefined ? {} : { "aria-invalid": true }),
      ...(message === undefined ? {} : { "aria-describedby": messageId }),
    },
    wrap: (control: ReactNode, className?: string) => (
      <div className={cx("vx-field", className)}>
        {!hideLabel && (
          <label className="vx-field__label" htmlFor={id}>
            {label}
          </label>
        )}
        {control}
        {message !== undefined && (
          <span id={messageId} className={error === undefined ? "vx-field__hint" : "vx-field__error"}>
            {message}
          </span>
        )}
      </div>
    ),
  };
}

/**
 * TextField es el campo de texto del sistema Voxa (`.vx-field` y `.vx-input`).
 *
 * Cómo funciona: es un `<input>` con su etiqueta. `className` va al conjunto; lo demás (`value`, `onChange`, `ref`…) pasa
 * tal cual al `<input>`.
 *
 * Por qué así: un número también es `type="text"`. Con `type="number"` el navegador tira lo que no entiende, como
 * «1 180», y la pantalla no puede decir qué está mal.
 */
export function TextField({ label, hideLabel, hint, error, fieldSize = "md", numeric = false, className, ...rest }: TextFieldProps) {
  const { control, wrap } = useField({ label, hint, error, ...(hideLabel === undefined ? {} : { hideLabel }) });
  return wrap(
    <input
      type="text"
      autoComplete="off"
      {...(numeric ? { inputMode: "decimal" as const } : {})}
      className={cx("vx-input", fieldSize === "sm" && "vx-input--sm", numeric && "vx-input--numeric")}
      {...control}
      {...rest}
    />,
    className,
  );
}

/**
 * SelectField es la lista desplegable del sistema Voxa: un `<select>` nativo con su etiqueta. Las opciones van como hijos.
 *
 * Por qué así: la lista nativa ya funciona con teclado, lectores de pantalla y en el celular.
 */
export function SelectField({ label, hideLabel, hint, error, fieldSize = "md", className, children, ...rest }: SelectFieldProps) {
  const { control, wrap } = useField({ label, hint, error, ...(hideLabel === undefined ? {} : { hideLabel }) });
  return wrap(
    <select className={cx("vx-input", fieldSize === "sm" && "vx-input--sm")} {...control} {...rest}>
      {children}
    </select>,
    className,
  );
}
