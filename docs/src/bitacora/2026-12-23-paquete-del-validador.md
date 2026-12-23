# 23 dic 2026 · Paquete del validador en TypeScript

**Sesión:** 1.4.1 · **Área:** contratos, infra, docs

## Qué se hizo

- **`packages/types`** (nuevo): tipos de TypeScript generados desde `contracts/engine.schema.json` con
  `scripts/generate-engine.ts` (`pnpm --filter @cargo-3d/types generate`). El archivo generado se sube a git y una
  prueba falla si no coincide con el contrato o si no hay exactamente un tipo por cada definición.
- **`packages/validator`** (nuevo): estructura en TypeScript estricto, `SUPPORTED_SCHEMA_VERSION` tomada del tipo del
  contrato y una prueba de humo que lee un ejemplo. Todavía no valida planes; eso es la 1.4.2.
- **Turborepo:** `test` y `lint` corren también las de los paquetes de los que se depende, y un cambio en `contracts/`
  vuelve a correr las pruebas.
- **Documentación:** ADR-0026, README de cada paquete (archivos de configuración e ideas de TypeScript), tabla de
  versiones del ADR-0011, comandos en `CLAUDE.md`, `contracts/README.md`, lista previa al commit e instalación.
- **Prompt 1.5.3:** aclara que `packages/types` ya existe y que ahí solo se agregan los tipos de la API.
- **Entorno:** se comprobó PostgreSQL (19.0, ICU `es-MX`, sin contraseña en `127.0.0.1:5433`) con el `psql` de pgAdmin
  9.19. La guía usa ahora el puerto 5435 para la base de pruebas, porque otro proyecto ocupaba el 5434.
- **Correcciones fuera de la sesión:** `instalacion.md` tenía la sección de pgAdmin repetida 24 veces (quedó una) y la
  hoja de ruta de `plan.md` marcaba la fase 1 como «SIGUIENTE» (ahora «EN CURSO»).
- **Revisión (`/revisar`):** sin hallazgos bloqueantes ni importantes; seis menores, todos corregidos.

## Decisiones

- ADR-0026: `json-schema-to-typescript` y Vitest, solo como dependencias de desarrollo.
- Los tipos viven en `packages/types` y no dentro del validador, para que la web y la API los compartan.
- Las listas se generan sin mínimos ni máximos; esos límites los revisa el validador.
- El generador corrige los `Id1`…`Id7` sin tocar el contrato.

## Verificación

- `gofmt -l backend` sin salida; `go vet ./backend/...` y `go test ./backend/...` sin errores.
- `pnpm test` (3 pruebas) y `pnpm lint` (3 paquetes) sin errores; `pnpm audit` sin vulnerabilidades conocidas.
- En una copia temporal: renombrar un campo sin regenerar hace fallar la prueba; subir `schemaVersion` hace que el
  validador deje de compilar; cambiar un ejemplo vuelve a correr las pruebas.
- Los 27 ejemplos del contrato pasan `check-examples.mjs` y `mdbook build docs` compila.
- «Terminada cuando»: `pnpm test` corre en el paquete y los tipos salen del contrato. Cumplido.

## Pendientes

P-019 cerrado. P-024 actualizado. P-035 nuevo.
