# @cargo-3d/types — Tipos generados desde los contratos

Tipos de TypeScript del motor (`contracts/engine.schema.json`) y de la API (`contracts/openapi.yaml`).
Decisiones: [ADR-0026](../../docs/src/adr/0026-tipos-generados-y-vitest.md) y
[ADR-0030](../../docs/src/adr/0030-tipos-y-cliente-de-la-api.md).

```ts
import type { EngineInput, ErrorResponse, LoadPlan } from "@cargo-3d/types";
```

**Después de cambiar el contrato:**

```bash
pnpm generate
```

| Archivo | Qué es |
|---|---|
| `src/generated/engine.ts` | Tipos del motor. **No se edita a mano** |
| `src/generated/api.ts` | Tipos de la API; importa los del motor. Lo escribe `packages/codegen`. **No se edita a mano** |
| `src/index.ts` | Lo que ven los demás paquetes |
| `scripts/generate-engine.ts` | Lee el contrato y escribe los tipos. Node lo corre directamente, sin compilar |
| `test/engine.test.ts` | Falla si los tipos del motor no coinciden con el contrato |

## Archivos de configuración

**`package.json`** describe el paquete para pnpm.

| Campo | Para qué |
|---|---|
| `name` | Nombre con que lo importan los demás; `@cargo-3d/` agrupa los del proyecto |
| `private` | Impide publicarlo en npm por accidente |
| `type: "module"` | Los archivos usan `import` / `export` |
| `sideEffects: false` | Importarlo no ejecuta nada: el empaquetador puede quitar lo que no se use |
| `exports` | Única puerta de entrada: `src/index.ts`. Lo demás es interno |
| `scripts` | `generate`, `lint` (revisa tipos) y `test` |
| `devDependencies` | Herramientas para desarrollar; no llegan a la aplicación. `^` acepta versiones nuevas de la misma mayor |

**`tsconfig.json`** dice cómo revisa el código el compilador; cada opción está comentada ahí mismo.

En la raíz del repo:

| Archivo | Para qué |
|---|---|
| `pnpm-workspace.yaml` | Qué carpetas son paquetes |
| `pnpm-lock.yaml` | Versión exacta de cada dependencia. Lo escribe pnpm y se sube a git |
| `turbo.json` | Tareas de todos los paquetes y su orden. `^test` significa «primero las de los paquetes que uso». `inputs` incluye `contracts/`, para que un cambio ahí vuelva a correr las pruebas y no use un resultado guardado |

## Ideas de TypeScript

- **Los tipos desaparecen al ejecutar.** Sirven para que el compilador avise; no comprueban un JSON que llega de
  fuera. Por eso existe `@cargo-3d/validator`.
- **`import type`** importa solo el tipo y no deja rastro en el programa final.
- **Modo estricto** (`strict`): entre otras cosas, no deja usar un valor que puede ser `null` o `undefined` sin
  revisarlo antes.
- **Los números:** JavaScript usa el mismo tipo para enteros y decimales, así que `lengthMm: number` acepta 1.5.
  Que sea entero lo revisa el validador con el esquema.
