/** Espacio que no se parte al final del renglón: el número y su unidad quedan juntos. */
const NBSP = "\u00a0";

/** Un entero con espacio cada tres cifras, como pide la voz de Voxa: `24310` → `24 310`. */
export function formatInteger(value: number): string {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
}

/** Un peso con su unidad: `7000` → `7 000 kg`. */
export function formatKg(value: number): string {
  return `${formatInteger(value)}${NBSP}kg`;
}
