import { Component, type ReactNode } from "react";

/** Propiedades de `ErrorBoundary`. */
export interface ErrorBoundaryProps {
  children: ReactNode;
  /** Lo que se muestra en su lugar si algo falla al dibujar. */
  fallback: ReactNode;
  /** Al cambiar, se vuelve a intentar: por ejemplo, el plan que se dibuja. */
  resetKey?: unknown;
}

/**
 * Detiene una falla al dibujar para que no se lleve toda la página.
 *
 * **Cómo funciona:** si un componente lanza un error al dibujarse, React busca hacia arriba la barrera más cercana y muestra
 * su `fallback`. Sin ninguna, quita la página completa, con todo lo capturado.
 *
 * **Por qué así:** es una clase porque React no ofrece esto en funciones. No atrapa los errores de un clic ni de una
 * petición: esos se manejan donde ocurren. React escribe el error en la consola.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidUpdate(previous: ErrorBoundaryProps) {
    if (this.state.failed && previous.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }

  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
