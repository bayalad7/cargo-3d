# @cargo-3d/validator — Validador independiente de planes

Revisa el plan que devuelve el motor **sin reutilizar su código**: si los dos compartieran una función con un
error, el error pasaría inadvertido.

```ts
const issues = validatePlan(input, plan); // lista vacía = plan válido
```

Reglas, códigos y lo que no puede comprobar: [El validador independiente](../../docs/src/conceptos/validador.md).
Decisiones: [ADR-0027](../../docs/src/adr/0027-validador-independiente.md).

| Archivo | Qué es |
|---|---|
| `src/index.ts` | Lo que ofrece el paquete: `validatePlan`, el tipo `Issue` y la versión del contrato que entiende |
| `src/validate-plan.ts` | Las reglas, una función por tema |
| `src/geometry.ts` | Giros, espacios y traslapes |
| `src/schema.ts` | Aplica el contrato completo y traduce sus errores |
| `src/issue.ts` | Los códigos de problema |
| `bank/bank.ts` | Revisa los planes del banco de pruebas contra su entrada original |
| `bank/cli.ts` | Lo que corre `pnpm bank`: imprime el resultado y termina con error si algo falla |
| `test/sample.ts` | Entrada y plan correctos que las pruebas rompen de una cosa a la vez |
| `test/validate-plan.test.ts` | Un plan roto por regla, y los casos justo en el límite |
| `test/geometry.test.ts` | Las 6 orientaciones y los traslapes, calculados a mano |
| `test/contract-examples.test.ts` | Todos los ejemplos de `contracts/examples/` |
| `test/bank.test.ts` | El banco falla con un plan roto, faltante, repetido o de más |

```bash
pnpm --filter @cargo-3d/validator test   # pruebas
pnpm --filter @cargo-3d/validator lint   # revisa los tipos
pnpm bank                                # motor y validador sobre todo el banco
```

`"@cargo-3d/types": "workspace:*"` en `package.json` significa «usa el paquete de este repo, no uno de internet»:
pnpm crea un enlace a `packages/types` y los cambios se ven al momento.

Los demás campos de configuración se explican en el [README de `@cargo-3d/types`](../types/README.md).

## Ideas de TypeScript

- **`unknown` y no `any`.** Los dos aceptan cualquier valor. Con `any` el compilador deja de revisar; con `unknown`
  obliga a comprobar qué es antes de usarlo. Por eso `validatePlan` recibe `unknown`, y el tipo se asigna solo
  después de pasar el esquema.
- **Unión de textos** (`IssueCode`): una lista cerrada de códigos. Un código mal escrito no compila.
- **Unión discriminada** (`ParseResult`): después de revisar `ok`, el compilador sabe si hay un valor o problemas.
- **`Map` y `Set`:** buscar una pieza por id, o saber si una unidad ya salió, sin recorrer la lista cada vez.
- **Enteros seguros:** `number` guarda enteros exactos hasta 2⁵³ (unos 9 × 10¹⁵). El equipo más grande del contrato
  tiene cerca de 4 × 10¹¹ mm³, así que el volumen de un plan válido cabe de sobra.
