# ADR-0030: Tipos y cliente de la API generados con openapi-typescript

- **Estado:** Aceptado
- **Fecha:** 2026-12-24

## Contexto

El ADR-0008 decidió que el cliente y los tipos de la API se generan desde `contracts/openapi.yaml`. Los tipos del motor
ya se generan (ADR-0026) y no se deben duplicar: `openapi.yaml` los enlaza.

Al probar las herramientas apareció un problema: `openapi-typescript` y `@hey-api/openapi-ts` arman el código con
funciones de TypeScript que la versión 7, la del proyecto, ya no trae. Con la 7 las dos se detienen con un error.

## Decisión

1. **`openapi-typescript`** genera los tipos y **`openapi-fetch`**, del mismo proyecto, hace las peticiones. El cliente es
   una función genérica: toma los tipos y no se regenera.
2. **El generador vive en `packages/codegen`, con TypeScript 6.0.3 solo ahí.** Lo demás sigue en el 7. La herramienta
   declara que pide 5.x, pero con el 6 genera exactamente lo mismo (comprobado); la excepción está en
   `pnpm-workspace.yaml`.
3. **Los tipos del motor se importan** de `engine.ts`. Antes de generar, los enlaces a `engine.schema.json` se cambian por
   una marca que se escribe como el nombre del tipo.
4. **Todos los tipos salen de `@cargo-3d/types`;** `@cargo-3d/api-client` solo tiene el cliente.
5. **`pnpm generate`** regenera los tipos del motor y de la API. Los archivos generados se suben a git, y una prueba falla
   si no están al día. Corre en el job `bank` de la CI, con `pnpm test`.
6. **El contrato también se prueba:** que cumpla la especificación de OpenAPI (`@redocly/openapi-core`, que el generador
   ya trae) y que cada ejemplo cumpla su esquema (`@cfworker/json-schema`, que ya usaba el validador).

Dependencias nuevas: `openapi-typescript` (MIT), `yaml` (ISC) y TypeScript 6 solo para generar; `openapi-fetch` (MIT) sí
llega a la aplicación.

## Alternativas consideradas

| Opción | A favor | En contra |
|---|---|---|
| **`openapi-typescript` + `openapi-fetch` (elegida)** | El cliente es pequeño y sin código generado; cubre parámetros y encabezados para la fase 2 | Necesita un TypeScript anterior para generar |
| `@hey-api/openapi-ts` | Genera una función por operación | Tampoco funciona con TypeScript 7; copia un cliente completo al repo |
| Orval | Genera también para bibliotecas de React | Decenas de dependencias. No se probó |
| Generador propio con `json-schema-to-typescript` | Sin otro TypeScript | Habría que ampliarlo y mantenerlo con cada ruta nueva |
| TypeScript 5.9 para generar | Es la versión que la herramienta declara | Más vieja que la 6 y con el mismo resultado |
| Volver todo el repo al TypeScript 6 | Una sola versión | Retrasa a todos los paquetes por una herramienta |

## Consecuencias

- **Positivas:** cambiar un campo del contrato y regenerar hace que deje de compilar el código que usaba el anterior.
- **Negativas / costos:** otra versión de TypeScript instalada para desarrollar. `openapi-fetch` está en 0.x: una versión
  menor puede traer cambios que rompen.
- **Límite:** los tipos no comprueban lo que de verdad responde la API. Eso lo cuidan las pruebas de Go, que
  comparan los errores con su JSON exacto (`TestErrorsAreExactlyTheContractJSON`) y el plan con el esquema del motor. Si
  contesta otro (un proxy, por ejemplo), el cliente rechaza la promesa con `UnexpectedResponseError`.
- **Qué tendríamos que hacer para revertirla:** cuando `openapi-typescript` funcione con el 7, cambiar la versión en
  `packages/codegen/package.json` y quitar la excepción. Para cambiar de cliente, solo se toca `packages/api-client` y
  quien lo use.
