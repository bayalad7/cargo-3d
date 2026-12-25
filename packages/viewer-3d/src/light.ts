/**
 * @cargo-3d/viewer-3d/light — Lo que sirve fuera del dibujo: números con el formato de Voxa y el color de cada pieza.
 *
 * **Por qué aparte:** la entrada principal trae Three.js, que pesa más que el resto de la web. Lo que se importa de aquí no
 * lo trae, y así una pantalla puede cargar el visor solo cuando lo necesita. Nada de este archivo debe importar Three.js.
 */
export { formatInteger, formatKg } from "./format.ts";
export { pieceColor } from "./scene.ts";
