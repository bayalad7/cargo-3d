let supported: boolean | undefined;

/**
 * Si el navegador puede dibujar en 3D. Sin esta revisión, Three.js lanza un error y se cae toda la página.
 *
 * Se revisa una sola vez: cada prueba ocupa uno de los pocos contextos 3D que da el navegador.
 */
export function supportsWebGL(): boolean {
  if (supported === undefined) {
    const context = document.createElement("canvas").getContext("webgl2");
    supported = context !== null;
    context?.getExtension("WEBGL_lose_context")?.loseContext();
  }
  return supported;
}
