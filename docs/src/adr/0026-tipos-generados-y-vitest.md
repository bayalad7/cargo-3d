# ADR-0026: Tipos generados desde el contrato del motor y pruebas con Vitest

- **Estado:** Aceptado
- **Fecha:** 2026-12-23

## Contexto

El validador (`packages/validator`) es el primer paquete de TypeScript con lógica. Necesita los tipos de
`contracts/engine.schema.json` y una herramienta de pruebas. El ADR-0008 ya decidió que los tipos se **generan**;
faltaba elegir con qué, dónde viven y cómo se evita que se desactualicen.

Dos detalles del contrato complican la generación:

- No tiene un tipo raíz: todo vive en `$defs`.
- Cada id es un `$ref` a `Id` con su propia `description`. El generador lo toma como tipos distintos y crea
  `Id1`, `Id2`… hasta `Id7`.

## Decisión

1. **`json-schema-to-typescript`** genera los tipos. `packages/types/scripts/generate-engine.ts` arma una raíz con
   todas las definiciones y nombra las referencias, sin tocar el contrato.
2. **Los tipos viven en `packages/types`** y los demás paquetes los importan de `@cargo-3d/types`. Los de la API se
   agregan ahí en el sprint 1.5.
3. **El archivo generado se sube a git.** Una prueba lo vuelve a generar en memoria y falla si no coincide.
4. **Las listas se generan sin mínimos ni máximos** (`CargoItem[]`). Esos límites los revisa el validador.
5. **Vitest** corre las pruebas de los paquetes de TypeScript. Pide Vite, que se declara de forma explícita.

Todas son dependencias de desarrollo: ninguna llega a la aplicación.

## Alternativas consideradas

| Opción | A favor | En contra |
|---|---|---|
| **`json-schema-to-typescript` (elegida)** | Conserva las descripciones como comentarios; un solo paso; licencia MIT | Hay que corregir los `Id` duplicados con un script |
| Tipos escritos a mano | Sin dependencias | Se desactualizan sin que nadie lo note; contradice el ADR-0008 |
| quicktype | Genera tipos para varios lenguajes | Esa ventaja no se usa: aquí solo hace falta TypeScript. No se probó |
| No subir el archivo generado | Nada que pueda quedar viejo | Hay que generarlo antes de cada compilación; el cambio no se ve en el diff |
| **Vitest (elegida)** | Entiende TypeScript sin configuración; usa Vite, igual que `apps/web` (sprint 1.6) | Agrega Vite antes del sprint 1.6 |
| `node:test` | Viene con Node | Para las pantallas de React haría falta otra herramienta |

## Consecuencias

- **Positivas:** un cambio del contrato que no se refleja en TypeScript rompe una prueba; quitar o renombrar un campo
  rompe la compilación de quien lo usa.
- **Negativas / costos:** después de cambiar el contrato hay que correr `pnpm generate` (desde el ADR-0030; genera
  también los de la API).
  Una versión nueva del generador puede cambiar el formato del archivo y pedir regenerarlo.
- **Límite:** los tipos no existen al ejecutar. Un JSON que llega de fuera se comprueba con el validador, que aplica
  el esquema desde la sesión 1.4.2.
- **Qué tendríamos que hacer para revertirla:** cambiar el script de `packages/types`; quienes importan
  `@cargo-3d/types` no cambian mientras se conserven los nombres.
