# ADR-0027: Reglas del validador independiente y librería de JSON Schema

- **Estado:** Aceptado
- **Fecha:** 2026-12-23

## Contexto

`packages/validator` revisa los planes sin reutilizar código del motor (sesión 1.4.2). Se usa en el banco de pruebas
y en el editor de la web, en vivo. Las reglas existían en un script provisional, `check-examples.mjs`, pensado para
ejemplos escritos a mano.

Al aplicar ese script a 336 planes del motor (36 fixtures y 300 al azar), 250 de los 300 al azar salían con
problemas, por dos reglas más estrictas que las decididas para el motor:

- exigía la base **completa** apoyada (242 planes), y el ADR-0025 solo prohíbe flotar del todo;
- exigía `WEIGHT_LIMIT_REACHED` siempre que al final no quedara peso (40 planes), aunque en el turno de la pieza sí
  quedaba peso y lo que faltó fue hueco.

Además hacía falta aplicar el esquema completo: el motor en Go descarta un `"outOfGauge": false` al leer un plan, y
nadie más lo rechazaba.

## Decisión

1. **Flotar es no tener ningún apoyo**, como en el ADR-0025. El apoyo mínimo por porcentaje llega en el sprint 2.1.
   Los ejemplos del contrato conservan la regla de apoyo completo, en su prueba.
2. **Los motivos se juzgan con lo que se puede demostrar** desde el plan final:
   - `EXCEEDS_DIMENSIONS`, `EXCEEDS_DOOR` y `EXCEEDS_MAX_WEIGHT` dependen solo de la pieza y del equipo: hay una única
     respuesta correcta;
   - `WEIGHT_LIMIT_REACHED` se rechaza si al final la pieza todavía cabía en peso (la carga solo crece);
   - `NO_SPACE_AVAILABLE` y `TIME_LIMIT_REACHED` se aceptan: el plan no dice qué había en el turno de la pieza.
3. **Nada encima de una pieza `stackable: false`**, regla que el motor respeta desde el ADR-0025.
4. **`@cfworker/json-schema`** (MIT) aplica `contracts/engine.schema.json`. Es la única dependencia externa del
   paquete.
5. **Si el contrato no se cumple, no se revisa la geometría**, salvo cuando solo fallan las métricas. Un plan con
   sobrepeso tiene `weightUtilization` mayor que 1, que el esquema no permite, y lo importante es ver el sobrepeso.

6. **Un problema por pieza encimada, no por pareja.** Con 10 000 piezas en el mismo lugar, una lista de parejas
   agotaba 2 GB de memoria, y ese es justo el plan que daría un error grave del motor.

## Alternativas consideradas

| Opción | A favor | En contra |
|---|---|---|
| **`@cfworker/json-schema` (elegida)** | No crea código al ejecutar: funciona con una política de seguridad estricta en la web | Más lenta (31 ms con 5 000 colocaciones); mensajes en inglés, que se traducen en `schema.ts` |
| `ajv` | La más usada; 2 ms con 5 000 colocaciones | Usa `new Function`, que una política de seguridad de contenido estricta bloquea |
| `ajv` con el código generado antes | Rápida y sin `new Function` | Otro archivo generado que mantener al día, y sigue pidiendo partes de `ajv` al ejecutar |
| Revisar los límites a mano | Sin dependencias | Escribir el contrato dos veces |
| Exigir apoyo completo | Más seguro en el patio | Rechaza planes que siguen las reglas de hoy; se decide con la restricción de estabilidad (2.1) |

## Consecuencias

- **Positivas:** los 336 planes de la medición pasan; cada problema trae código, ruta y mensaje, listo para marcar la
  pieza en el editor.
- **Negativas / costos:** el validador **no** detecta un motor que dice «no hubo hueco» cuando sí lo había. Eso lo
  cubren los resultados esperados de los fixtures y la medición de ocupación (sesiones 1.4.3 y 1.4.4).
- **Qué tendríamos que hacer para revertirla:** la librería solo se usa en `schema.ts`; las reglas, en
  `validate-plan.ts`.
