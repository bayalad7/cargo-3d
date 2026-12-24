/** Con esta opción, Vite solo permite las variables declaradas abajo: un nombre mal escrito no compila. */
interface ViteTypeOptions {
  strictImportMetaEnv: unknown;
}

/** Las variables de `.env` que llegan al navegador. Son públicas: aquí nunca va un secreto. */
interface ImportMetaEnv {
  /** Dónde está la API, sin diagonal al final. Vacía o ausente: `/api`. */
  readonly VITE_API_URL?: string;
}
