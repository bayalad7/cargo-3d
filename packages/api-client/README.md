# @cargo-3d/api-client — Cliente de la API

Hace las peticiones a la API con los tipos de `contracts/openapi.yaml`. Lo usarán la web, el escritorio y el móvil.
Decisión: [ADR-0030](../../docs/src/adr/0030-tipos-y-cliente-de-la-api.md).

```ts
import { createApiClient } from "@cargo-3d/api-client";

const api = createApiClient({ baseUrl: "http://localhost:8090" });
const { data, error } = await api.POST("/plans/optimize", { body: input });
```

| Qué pasó | Qué llega |
|---|---|
| Respuesta 200 | `data`, con el plan |
| 400, 413, 500, 503 o 504 | `error`, con `code` y `message`; el 400 trae además `problems` |
| No hubo respuesta: sin red, API apagada o petición cancelada | La promesa se rechaza: usa `try` |
| Contestó otro: un proxy, un 404 o un 405 | La promesa se rechaza con `UnexpectedResponseError`, que trae `status` |

El código del estado HTTP está en `response.status`.

**No se regenera.** Las rutas y los tipos llegan de `@cargo-3d/types`; después de cambiar el contrato basta
`pnpm generate`.

```bash
pnpm --filter @cargo-3d/api-client test   # pruebas, sin red
pnpm --filter @cargo-3d/api-client lint   # tipos, incluidos los usos que NO deben compilar
```

## Ideas de TypeScript

- **Genéricos.** `createClient<paths>` es una función que recibe un **tipo** entre `< >`. Con él, el compilador sabe qué
  rutas existen y qué lleva cada una; al ejecutar, ese dato ya no existe.
- **Tipos indexados.** `components["schemas"]["ErrorResponse"]` toma el tipo de un campo de otro tipo, como se toma un
  campo de un objeto. Los nombres directos (`ErrorResponse`) son solo un atajo.
- **`data` o `error`, nunca los dos.** El tipo del resultado es una unión: después de `if (error)`, el compilador ya sabe
  que en la otra rama `data` sí existe.
- **Separar errores con `in`.** `"problems" in error` distingue la respuesta 400 de las demás; adentro de ese `if`,
  `error.problems` ya compila.
- **Función que comprueba un tipo.** `isErrorResponse(body): body is ErrorResponse` revisa el valor al ejecutar y, si da
  `true`, el compilador lo trata como ese tipo. Hace falta porque los tipos no comprueban lo que llega de la red.
- **`@ts-expect-error`** exige que la línea siguiente **no** compile. Así se prueba que el cliente rechaza una ruta mal
  escrita o un cuerpo incompleto.
