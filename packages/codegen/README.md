# @cargo-3d/codegen — Generador de los tipos de la API

Lee `contracts/openapi.yaml` y escribe `packages/types/src/generated/api.ts`. Es una herramienta interna: ningún paquete
la usa al ejecutar. Decisión: [ADR-0030](../../docs/src/adr/0030-tipos-y-cliente-de-la-api.md).

```bash
pnpm generate                          # tipos del motor y de la API
pnpm --filter @cargo-3d/codegen test   # ¿están al día? ¿el contrato es válido?
```

| Archivo | Qué es |
|---|---|
| `src/generate-api.ts` | El generador |
| `src/contract.ts` | Lee los archivos de `contracts/` |
| `test/generate-api.test.ts` | Falla si los tipos no coinciden con el contrato o si copian los del motor |
| `test/openapi.test.ts` | Revisa que `openapi.yaml` cumpla la especificación y que cada ejemplo cumpla su esquema |

**Por qué un paquete aparte:** `openapi-typescript` no funciona con TypeScript 7, el del resto del repo. Este paquete tiene
su propio TypeScript 6 y nada más lo usa.

**Al agregar una ruta** a `openapi.yaml`, ponle ejemplos y agrégala a la primera prueba de `openapi.test.ts`. Solo se
revisan los ejemplos que existen: una ruta sin ninguno pasaría sin avisar.
