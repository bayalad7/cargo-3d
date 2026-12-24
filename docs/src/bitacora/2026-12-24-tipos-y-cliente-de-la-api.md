# 24 dic 2026 · Tipos y cliente de la API

**Sesión:** 1.5.3 · **Área:** contratos, infra, docs

## Qué se hizo

- **Tipos de la API** en `packages/types/src/generated/api.ts`, generados desde `contracts/openapi.yaml`. Los del motor se
  importan, no se copian.
- **`packages/codegen` (nuevo):** el generador, con `openapi-typescript` y TypeScript 6.0.3 solo ahí.
- **`packages/api-client`:** `createApiClient`, con `openapi-fetch` y los tipos del contrato.
- **`pnpm generate`** regenera los tipos del motor y de la API.
- **Pruebas del contrato:** tipos al día, `openapi.yaml` válido y sus ocho ejemplos contra su esquema. Corren en la CI con
  `pnpm test`.
- **Revisión (`/revisar`):** sin hallazgos bloqueantes; dos importantes y uno menor, todos corregidos. El cliente fallaba
  con errores que no son de la API (un proxy), y nada comprobaba los nombres de los campos de error que manda Go.

## Decisiones

- ADR-0030: `openapi-typescript` y `openapi-fetch`. Ni esa herramienta ni `@hey-api/openapi-ts` funcionan con TypeScript 7.
- TypeScript 6.0.3 en lugar de 5.9, a propuesta de Benjamín de no usar una versión tan vieja: genera lo mismo.
- Si contesta algo que no es la API, el cliente rechaza la promesa con `UnexpectedResponseError`.

## Verificación

- `gofmt`, `go vet`, `go test ./backend/...` (también con `-race`), `pnpm lint` y `pnpm test` (164 pruebas) sin errores;
  `mdbook build docs` compila.
- Con la API levantada: el cliente recibió 200, 400 y 504, y al cancelar, la API dejó de calcular.
- En una copia limpia del repo: instalación, tipos y pruebas como en la CI; editar los tipos a mano o cambiar el contrato
  sin regenerar hace fallar `pnpm test`.
- «Terminada cuando»: cambiar el contrato y regenerar actualiza los tipos sin editar nada a mano. Cumplido.

## Pendientes

P-043 cerrado. P-047 nuevo.
