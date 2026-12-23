# @cargo-3d/validator — Validador independiente de planes

Revisa el plan que devuelve el motor **sin reutilizar su código**: si los dos compartieran una función con un
error, el error pasaría inadvertido.

> **Hoy solo está la estructura** (sesión 1.4.1). Las reglas llegan con `validatePlan` en la sesión 1.4.2.

| Archivo | Qué es |
|---|---|
| `src/index.ts` | Lo que ofrece el paquete: por ahora, la versión del contrato que entiende |
| `test/smoke.test.ts` | Prueba de humo: el paquete carga y puede leer un ejemplo del contrato |
| `package.json` | Nombre, comandos y dependencias |
| `tsconfig.json` | Reglas del compilador, comentadas en el archivo |

```bash
pnpm --filter @cargo-3d/validator test   # pruebas
pnpm --filter @cargo-3d/validator lint   # revisa los tipos
```

`"@cargo-3d/types": "workspace:*"` en `package.json` significa «usa el paquete de este repo, no uno de internet»:
pnpm crea un enlace a `packages/types` y los cambios se ven al momento.

Los demás campos de configuración se explican en el [README de `@cargo-3d/types`](../types/README.md).
