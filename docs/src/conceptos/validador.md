# El validador independiente

El motor propone un plan; el validador comprueba que se pueda cargar. Vive en `packages/validator`, está escrito en
TypeScript y **no usa código del motor**: si los dos compartieran una función con un error, los dos dirían que todo
está bien. Decisiones: [ADR-0027](../adr/0027-validador-independiente.md).

```ts
import { validatePlan } from "@cargo-3d/validator";

const issues = validatePlan(input, plan); // lista vacía = plan válido
```

Cada problema dice qué regla se rompió, dónde y por qué:

```json
{
  "code": "OVERLAP",
  "source": "plan",
  "path": "/placements/0",
  "relatedPath": "/placements/1",
  "message": "base (unidad 1) se encima con base (unidad 2)"
}
```

En `message` las unidades se cuentan desde 1, como en el visor 3D; en `path`, desde 0, como en el contrato.

Corre en dos lugares: en el [banco de pruebas](#el-banco-de-pruebas), antes de publicar, y en la web, con cada plan que
llega ([ADR-0034](../adr/0034-validador-en-la-web.md)).

## En qué orden revisa

```text
entrada y plan ──► 1. contrato ──► 2. entrada ──► 3. plan ──► todos los problemas
                        │               │
                        └─ si falla,    └─ si falla,
                           se detiene      se detiene
```

1. **Contrato.** Aplica `contracts/engine.schema.json` completo. Con datos mal formados la geometría no tendría
   sentido, así que ahí termina. Excepción: si solo fallan las métricas, sigue con lo demás.
2. **Entrada.** Lo que el esquema no puede expresar. Con dos piezas del mismo id no se sabría a cuál se refiere el plan.
3. **Plan.** Aplica todas las reglas y junta todos los problemas.

## Las reglas

| Código | Qué significa |
|---|---|
| `SCHEMA_VIOLATION` | La entrada o el plan no cumplen el contrato |
| `DUPLICATE_ITEM_ID` | Dos piezas de la entrada con el mismo id |
| `DUPLICATE_SECTION_ID` | Dos tramos del equipo con el mismo id |
| `SECTIONS_OVERLAP` | Dos tramos comparten largo, aunque estén a distinta altura ([ADR-0037](../adr/0037-varios-tramos-uno-detras-de-otro.md)) |
| `SECTIONS_WITH_DOOR` | Un equipo con puerta trae más de un tramo (ADR-0037) |
| `OVERHANG_WITH_DOOR` | Un equipo con puerta trae margen de sobredimensión ([ADR-0017](../adr/0017-carga-sobredimensionada-y-open-top.md)) |
| `INVALID_AXLE_SUPPORTS` | Los dos apoyos del equipo tienen el mismo id o no van del frente hacia la puerta |
| `CONTAINER_MISMATCH` | El plan es de otro equipo |
| `UNKNOWN_ITEM`, `UNKNOWN_SECTION` | El plan menciona una pieza o un tramo que no existe |
| `ORIENTATION_NOT_ALLOWED` | La pieza no permite ese giro |
| `DIMENSIONS_MISMATCH` | Las medidas del plan no son las de la pieza con ese giro |
| `OUT_OF_BOUNDS` | Se sale de su tramo y de su margen; con varios tramos, también la que cruza el escalón |
| `OVERHANG_NOT_ALLOWED` | Usa el margen del tramo sin ser `indivisible`, o lo usa en un sentido en el que cabe sin él ([ADR-0036](../adr/0036-margen-solo-para-lo-indivisible.md)) |
| `WRONG_OUT_OF_GAUGE` | Rebasa el tramo y no lo dice, o lo dice sin rebasar |
| `DOOR_TOO_SMALL` | Así girada no pasa por la puerta |
| `OVERLAP` | Ocupa el espacio de otra pieza; tocarse no cuenta |
| `FLOATING` | No está en el piso ni toca nada debajo |
| `INSUFFICIENT_SUPPORT` | Toca algo debajo, pero apoya menos de `minSupportPercent` de su base (70 % si no viene) |
| `ON_NON_STACKABLE` | Está sobre una pieza `stackable: false`, que no acepta nada encima |
| `TOP_LOAD_EXCEEDED` | Carga encima más de su `maxLoadOnTopKg`, contando todos los niveles |
| `BLOCKS_DELIVERY` | No puede salir en su parada: algo que baja después está encima o le tapa la salida |
| `OVERWEIGHT` | La carga pesa más que `maxPayloadKg` |
| `AXLE_OVERLOADED` | Un apoyo del equipo carga más que su `maxLoadKg` |
| `INSTANCE_OUT_OF_RANGE`, `DUPLICATE_UNIT` | Número de unidad que no existe o repetido |
| `QUANTITY_MISMATCH` | Colocadas más no colocadas no suman la cantidad de la entrada |
| `DUPLICATE_UNPLACED` | La misma pieza con el mismo motivo en dos grupos |
| `WRONG_UNPLACED_REASON` | El motivo se puede desmentir (ver abajo) |
| `WRONG_METRIC` | Una métrica no coincide con las listas del plan |

`OVERLAP` y `ON_NON_STACKABLE` salen **una vez por pieza afectada**: `relatedPath` apunta a la primera con la que hay
problema y el mensaje dice cuántas más hay. Dos piezas encimadas dan dos problemas, uno en cada una. Así la lista no
crece con el número de parejas, que con 10 000 piezas en el mismo lugar serían casi 50 millones.

`TOP_LOAD_EXCEEDED` se reporta en la pieza **sobrecargada**, la de abajo, y `relatedPath` apunta a una de las que tiene
encima. La cuenta es la de [Restricciones, «Apilado»](restricciones.md#apilado-sesión-213), escrita aparte: el motor pregunta
de abajo hacia arriba, una pieza a la vez, y el validador recorre el plan terminado de arriba hacia abajo.

`BLOCKS_DELIVERY` se reporta en la pieza **que no puede salir**, y `relatedPath` apunta a una de las que le estorban. La regla
es la de [Restricciones, «Orden de descarga»](restricciones.md#orden-de-descarga-sesión-214). La misma tabla de límites está
en las pruebas del motor y en las del validador.

`AXLE_OVERLOADED` sale una vez por apoyo. La regla es la de [Restricciones, «Peso por eje»](restricciones.md#peso-por-eje-sesión-215).
El motor calcula un apoyo y resta para el otro; aquí cada uno sale de su propia cuenta, con las distancias al apoyo contrario. El
hueco que queda en la nariz al recorrer la carga no es un problema del plan.

El 70 % está escrito aquí y en el motor, a propósito: cada uno tiene su prueba, y la del validador lo compara con el
contrato.

Las medidas de cada pieza se toman **de la entrada**, no del plan. Si el plan miente en una medida, se reporta, y las
demás reglas usan la verdadera.

## Lo que no puede comprobar

- **Que de verdad no había hueco.** Demostrarlo sería resolver el problema de acomodo. `NO_SPACE_AVAILABLE` y
  `TIME_LIMIT_REACHED` se aceptan siempre que la pieza sí quepa en el equipo vacío.
- **Qué pasó en el turno de la pieza.** El motor decide el motivo cuando le toca a cada pieza, y el plan solo muestra
  el final. Ejemplo: a una tarima de 60 kg le tocó turno con peso de sobra y sin hueco, y después entraron piezas
  chicas que agotaron el peso. Su motivo correcto es `NO_SPACE_AVAILABLE`, aunque al final tampoco cupiera en peso.
  `WEIGHT_LIMIT_REACHED` sí se puede desmentir: la carga solo crece, así que si la pieza cabe en peso al final, también
  cabía en su turno. `DELIVERY_ORDER_BLOCKED` se rechaza si toda la carga baja en la misma parada, y
  `AXLE_LIMIT_EXCEEDED`, si el equipo no trae apoyos.
- **Que el plan sea bueno.** Un equipo casi vacío puede ser un plan válido, y una pieza sobredimensionada sin centrar, también.

## El banco de pruebas

`pnpm bank` corre el motor y revisa todos sus planes ([ADR-0028](../adr/0028-banco-de-pruebas.md)):

```text
engine/fixtures/casos/ (43) ──┐
engine/fixtures/br/ (1 500) ──┼──► motor (Go) ──► build/bank/plans.jsonl ──► validador ──► pasa o falla
al azar, semilla (8 000) ─────┘                                                  ▲
        └──────────────────────── la misma entrada, leída aparte ────────────────┘
```

El validador lee cada entrada del archivo original, no de lo que escribió el motor. También falla si falta un plan, si
sobra o si un grupo está vacío.

Cuando algo falla, el mensaje dice dónde está la entrada:

```text
engine/fixtures/br/br7.jsonl:42: OVERLAP en plan/placements/3: …
```

- **Con `br7.jsonl:42`**, la entrada es la línea 42 de ese archivo.
- **Con `random.jsonl:137`**, está en `build/bank/random.jsonl`, y sale igual en cada corrida. Al arreglar el error,
  conviértela en una prueba del motor: si alguien cambia el generador, esa entrada desaparece.

Para probar otras entradas al azar: `go run ./backend/cmd/plans -seed 2` y después
`pnpm --filter @cargo-3d/validator bank`.

## Qué hacer con un reporte de la web

La alerta «No uses este plan para cargar» permite descargar `voxa-reporte-….json`, con la entrada, el plan, los problemas y la
versión del motor.

1. **Guárdalo en `docs/datos/`,** que no se sube a git: trae los nombres y las piezas de una carga real.
2. **Repite la falla.** Con la API levantada en esa misma versión:

   ```bash
   node -p 'JSON.stringify(JSON.parse(require("fs").readFileSync("docs/datos/voxa-reporte-….json")).input)' |
     curl -s -H "Content-Type: application/json" -d @- http://localhost:8090/plans/optimize
   ```

3. **Conviértela en una prueba.** Antes de copiarla a `engine/fixtures/`, cambia ids y descripciones por otros inventados;
   solo se quedan medidas, pesos, cantidades y restricciones.
