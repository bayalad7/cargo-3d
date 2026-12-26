# Casos de prueba del motor

Cargas de ejemplo en JSON, **independientes del lenguaje** del motor. Cada entrada sigue
`contracts/engine.schema.json`.

- `casos/`: los casos de uso simulados de `docs/src/casos/` (sesión 1.1.5, ADR-0020).
- `br/`: 1 500 instancias académicas, BR1 a BR15 (sesión 1.4.3).

`pnpm bank` corre el motor sobre todas, más 8 000 entradas al azar, y revisa cada plan con el
[validador](../../docs/src/conceptos/validador.md) ([ADR-0028](../../docs/src/adr/0028-banco-de-pruebas.md)).

La ocupación de cada BR con el motor de cierta fecha está en `engine/baseline/AAAA-MM-DD-br.csv`. Para comparar un
cambio del algoritmo: `go run ./backend/cmd/plans -report -random 1` y después
`diff engine/baseline/2026-12-25-br.csv build/bank/br.csv`.

## `casos/`

Una carpeta por caso, `cs-NNN/`, con:

- `input.json`: la entrada del motor (un `EngineInput`).
- `input-<variante>.json`: una entrada por cada equipo, camino o dato que el caso compara.
- `<entrada>.expect.json`: qué caso la produce y qué resultado se espera.

La prueba `TestCaseFixturesAreValidAndConsistent` (`backend/internal/engine/fixtures_test.go`) recorre todas las
entradas y revisa que:

- pasen `DecodeInput` (contrato y validación de la entrada, ADR-0023);
- tengan su `.expect.json`;
- las cuentas del caso cuadren: colocadas + no colocadas = unidades de la entrada; peso cargado = peso total − peso de
  las no colocadas; el peso cargado no pasa de `maxPayloadKg`; solo hay sobredimensionadas si algún tramo tiene margen y la
  pieza es `indivisible`.

Desde el sprint 1.3, el algoritmo se compara contra `expected`.

### Formato del `.expect.json`

```json
{
  "case": "CS-008",
  "doc": "docs/src/casos/maritimo/especial/cs-008-40fr-sobredimensionada.md",
  "variant": "40' Flat rack",
  "phase": "1",
  "validInput": true,
  "expected": {
    "placedCount": 1,
    "outOfGaugeCount": 1,
    "loadedWeightKg": 6000,
    "unplaced": [{ "itemId": "torre", "quantity": 1, "reason": "EXCEEDS_DIMENSIONS" }]
  },
  "rules": [{ "from": "2.1", "text": "…" }]
}
```

| Campo | Qué es |
|---|---|
| `case`, `doc` | El caso y su archivo `.md` |
| `variant` | Qué equipo, camino o dato usa esta entrada |
| `phase` | Sesión o fase en que el caso aplica completo (`1`, `1.5`, `2.1`, `2.3`, `2.4`) |
| `validInput` | La entrada debe pasar la validación |
| `expected` | Colocadas, sobredimensionadas, peso cargado y no colocadas con su motivo, como en el contrato |
| `rules` | Lo que no se dice con números, con la sesión desde la que el motor debe cumplirlo (opcional) |

### De dónde salen las medidas

- Por id de `contracts/equipment.json`, sin cambiarlo. La descripción del equipo de cada entrada dice la fuente.
- Lo que el catálogo no publica:
  - **Puerta de las cajas secas** (`53dry`, `48dry`): 2 496 × 2 794 del repo (C.H. Robinson 2017), en CS-011, 012, 021,
    022, 023 y 026.
  - **Ejes traseros y taras** de CS-023: simulados; el perno rey, de la ficha de Fruehauf.
  - **Cajas refrigeradas** (`48rv`, `53rv`): interior y puerta de los ejemplos del repo (C.H. Robinson 2017), que no
    coinciden con el catálogo (P-020), en CS-013 y 014.
  - **Puerta del `40rf`**: no está publicada; la variante de CS-007 va sin puerta (P-013). No cambia el resultado: la
    tarima no cabe en el interior.
  - **Carga útil del `45pw`**: 29 000 kg, simulada.
- Equipos de la empresa **simulados** (ADR-0020): camionetas, rabón, tortón, la caja forrada de CS-026 y la
  escalonada de CS-029.
- **Open top por el techo** (CS-009): el tramo es la abertura de 5 338 × 2 230 en `xMm = 278`, `zMm = 60`. Centrada
  daría 278,5; queda medio milímetro descentrada, toda dentro del interior.

### Fixtures

| Caso | Entrada | Variante | Fase | Colocadas | No colocadas |
|---|---|---|---|---|---|
| [CS-001](../../docs/src/casos/maritimo/seco/cs-001-20dv-justo-por-espacio.md) | `cs-001/input.json` | 20' Dry | 1 | 20 | 1 NO_SPACE_AVAILABLE |
| [CS-002](../../docs/src/casos/maritimo/seco/cs-002-20dv-justo-por-peso.md) | `cs-002/input.json` | 20' Dry | 1 | 10 | 1 WEIGHT_LIMIT_REACHED |
| [CS-003](../../docs/src/casos/limites/peso/cs-003-pieza-mas-pesada-que-el-equipo.md) | `cs-003/input.json` | 20' Dry | 1 | 0 | 1 EXCEEDS_MAX_WEIGHT |
| [CS-004](../../docs/src/casos/maritimo/seco/cs-004-40hc-tarimas-altas.md) | `cs-004/input-40dv.json` | 40' Dry | 1 | 0 | 22 EXCEEDS_DIMENSIONS |
| [CS-004](../../docs/src/casos/maritimo/seco/cs-004-40hc-tarimas-altas.md) | `cs-004/input.json` | 40' HC | 1 | 22 | — |
| [CS-005](../../docs/src/casos/maritimo/seco/cs-005-45pw-europallets.md) | `cs-005/input.json` | 45' HC pallet wide | 1 | 33 | 1 NO_SPACE_AVAILABLE |
| [CS-006](../../docs/src/casos/maritimo/refrigerado/cs-006-20rf-tarima-sobre-alto-interior.md) | `cs-006/input.json` | 20' Reefer | 1 | 10 | 2 NO_SPACE_AVAILABLE, 1 EXCEEDS_DIMENSIONS |
| [CS-007](../../docs/src/casos/maritimo/refrigerado/cs-007-40rf-contra-40rh.md) | `cs-007/input-40rf.json` | 40' Reefer estándar | 1 | 0 | 20 EXCEEDS_DIMENSIONS |
| [CS-007](../../docs/src/casos/maritimo/refrigerado/cs-007-40rf-contra-40rh.md) | `cs-007/input.json` | 40' Reefer HC | 1 | 20 | — |
| [CS-008](../../docs/src/casos/maritimo/especial/cs-008-40fr-sobredimensionada.md) | `cs-008/input.json` | 40' Flat rack | 1 | 1 | 1 EXCEEDS_DIMENSIONS |
| [CS-009](../../docs/src/casos/maritimo/especial/cs-009-20ot-carga-por-techo.md) | `cs-009/input-techo.json` | 20' Open top por el techo | 1 | 1 | — |
| [CS-009](../../docs/src/casos/maritimo/especial/cs-009-20ot-carga-por-techo.md) | `cs-009/input.json` | 20' Open top por la puerta | 1 | 0 | 1 EXCEEDS_DOOR |
| [CS-010](../../docs/src/casos/maritimo/especial/cs-010-40pf-carga-ancha.md) | `cs-010/input.json` | 40' Platform | 1 | 2 | 1 EXCEEDS_DIMENSIONS |
| [CS-011](../../docs/src/casos/carretera/caja-seca/cs-011-53-dos-niveles-y-tipo-de-camino.md) | `cs-011/input-camino-b.json` | Camino B (22 520 kg, tracto simulado) | 1 | 50 | 2 WEIGHT_LIMIT_REACHED |
| [CS-011](../../docs/src/casos/carretera/caja-seca/cs-011-53-dos-niveles-y-tipo-de-camino.md) | `cs-011/input.json` | Camino ET (30 000 kg) | 1 | 52 | — |
| [CS-012](../../docs/src/casos/carretera/caja-seca/cs-012-53-pieza-mas-ancha-que-la-puerta.md) | `cs-012/input.json` | Caja seca 53' | 1 | 0 | 1 EXCEEDS_DOOR |
| [CS-013](../../docs/src/casos/carretera/refrigerada/cs-013-48rv-limite-de-peso.md) | `cs-013/input.json` | Caja refrigerada 48' | 1 | 22 | 2 WEIGHT_LIMIT_REACHED |
| [CS-014](../../docs/src/casos/carretera/refrigerada/cs-014-53rv-rack-mas-alto-que-la-puerta.md) | `cs-014/input.json` | Caja refrigerada 53' | 1 | 26 | 1 EXCEEDS_DOOR |
| [CS-015](../../docs/src/casos/carretera/plataforma/cs-015-53fb-tubos-largos.md) | `cs-015/input.json` | Plataforma 53' | 1 | 8 | 1 EXCEEDS_DIMENSIONS |
| [CS-017](../../docs/src/casos/carretera/rigidos/cs-017-camioneta-1-5t-paqueteria.md) | `cs-017/input.json` | Camioneta 1,5 t (simulada) | 1 | 50 | 10 WEIGHT_LIMIT_REACHED |
| [CS-018](../../docs/src/casos/carretera/rigidos/cs-018-camioneta-3-5t-linea-blanca.md) | `cs-018/input.json` | Camioneta 3,5 t (simulada) | 1 | 10 | 1 EXCEEDS_DOOR |
| [CS-019](../../docs/src/casos/carretera/rigidos/cs-019-rabon-tipo-de-camino.md) | `cs-019/input-camino-d.json` | Camino D (6 000 kg) | 1 | 8 | 6 WEIGHT_LIMIT_REACHED |
| [CS-019](../../docs/src/casos/carretera/rigidos/cs-019-rabon-tipo-de-camino.md) | `cs-019/input.json` | Camino ET (10 000 kg) | 1 | 14 | — |
| [CS-020](../../docs/src/casos/carretera/rigidos/cs-020-torton-cemento-llantas.md) | `cs-020/input-8-llantas.json` | 8 llantas (14 500 kg) | 1 | 9 | 3 WEIGHT_LIMIT_REACHED |
| [CS-020](../../docs/src/casos/carretera/rigidos/cs-020-torton-cemento-llantas.md) | `cs-020/input.json` | 10 llantas (17 000 kg) | 1 | 11 | 1 WEIGHT_LIMIT_REACHED |
| [CS-021](../../docs/src/casos/restricciones/apilado/cs-021-fragil-no-debajo.md) | `cs-021/input.json` | Caja seca 53' | 2.1 | 40 | — |
| [CS-022](../../docs/src/casos/restricciones/multidestino/cs-022-tres-destinos-lifo.md) | `cs-022/input.json` | Caja seca 48' | 2.1 | 24 | — |
| [CS-023](../../docs/src/casos/restricciones/peso-por-eje/cs-023-rollos-de-acero-concentrados.md) | `cs-023/input.json` | Caja seca 53' en T3-S2 | 2.1 | 3 | — |
| [CS-024](../../docs/src/casos/restricciones/orientacion/cs-024-este-lado-arriba.md) | `cs-024/input-6-orientaciones.json` | Las 6 orientaciones | 1 | 1 | — |
| [CS-024](../../docs/src/casos/restricciones/orientacion/cs-024-este-lado-arriba.md) | `cs-024/input.json` | Este lado arriba | 1 | 0 | 1 EXCEEDS_DIMENSIONS |
| [CS-025](../../docs/src/casos/limites/vgm/cs-025-vgm-40dv.md) | `cs-025/input.json` | 40' Dry | 1.5 | 24 | — |
| [CS-026](../../docs/src/casos/operacion/equipo-alterado/cs-026-caja-forrada-por-dentro.md) | `cs-026/input-caja-real.json` | Caja forrada por dentro (simulada) | 2.3 | 0 | 4 EXCEEDS_DIMENSIONS |
| [CS-026](../../docs/src/casos/operacion/equipo-alterado/cs-026-caja-forrada-por-dentro.md) | `cs-026/input.json` | Caja de catálogo | 2.3 | 4 | — |
| [CS-027](../../docs/src/casos/operacion/cambios-en-patio/cs-027-tarima-mas-alta-de-lo-declarado.md) | `cs-027/input-medido.json` | Plan corregido (una tarima medida en el patio) | 2.4 | 40 | — |
| [CS-027](../../docs/src/casos/operacion/cambios-en-patio/cs-027-tarima-mas-alta-de-lo-declarado.md) | `cs-027/input.json` | Plan original (declarado) | 2.4 | 40 | — |
| [CS-028](../../docs/src/casos/carretera/sobredimensionada/cs-028-plataforma-carga-ancha-con-permiso.md) | `cs-028/input-con-permiso.json` | Con permiso tipo 2 (margen 355 mm por lado) | 1 | 3 | — |
| [CS-028](../../docs/src/casos/carretera/sobredimensionada/cs-028-plataforma-carga-ancha-con-permiso.md) | `cs-028/input.json` | Sin permiso (margen 5 mm por lado) | 1 | 2 | 1 EXCEEDS_DIMENSIONS |
| [CS-029](../../docs/src/casos/carretera/plataforma/cs-029-escalonada-dos-tramos.md) | `cs-029/input-un-tramo.json` | Un solo tramo con el alto menor | 2.1 | 4 | 1 EXCEEDS_DIMENSIONS |
| [CS-029](../../docs/src/casos/carretera/plataforma/cs-029-escalonada-dos-tramos.md) | `cs-029/input.json` | Dos tramos | 2.1 | 5 | — |
| [CS-030](../../docs/src/casos/restricciones/apoyo/cs-030-perfiles-que-vuelan-sobre-su-base.md) | `cs-030/input-minimo-60.json` | Apoyo mínimo de 60 % | 2.1 | 2 | — |
| [CS-030](../../docs/src/casos/restricciones/apoyo/cs-030-perfiles-que-vuelan-sobre-su-base.md) | `cs-030/input.json` | Apoyo mínimo por omisión (70 %) | 2.1 | 1 | 1 NO_SPACE_AVAILABLE |
| [CS-031](../../docs/src/casos/restricciones/apilado/cs-031-el-peso-se-acumula-hacia-abajo.md) | `cs-031/input-aguanta-1000.json` | Cada caja aguanta 1 000 kg | 2.1 | 30 | — |
| [CS-031](../../docs/src/casos/restricciones/apilado/cs-031-el-peso-se-acumula-hacia-abajo.md) | `cs-031/input.json` | Cada caja aguanta 600 kg | 2.1 | 20 | 10 NO_SPACE_AVAILABLE |
| [CS-032](../../docs/src/casos/restricciones/multidestino/cs-032-salida-tapada-por-otra-entrega.md) | `cs-032/input-plataforma.json` | Rabón con plataforma: por los lados | 2.1 | 4 | — |
| [CS-032](../../docs/src/casos/restricciones/multidestino/cs-032-salida-tapada-por-otra-entrega.md) | `cs-032/input.json` | Rabón con caja seca: por la puerta | 2.1 | 3 | 1 DELIVERY_ORDER_BLOCKED |

### Casos que todavía no son fixtures

| Caso | Por qué | Cuándo |
|---|---|---|
| [CS-016](../../docs/src/casos/carretera/plataforma/cs-016-40fb-sin-altura-de-cama.md) | La entrada no se puede armar: falta la altura de cama del `40fb` | 2.3 (equipos de la empresa) |

## `br/`

Problemas de carga de un solo contenedor que usa la literatura para comparar algoritmos. Origen, licencias y artículos:
[br/LICENCIAS.md](br/LICENCIAS.md).

- `br1.jsonl` a `br15.jsonl`: 100 problemas por archivo, **una entrada (`EngineInput`) por línea**. La línea 42 de
  `br7.jsonl` es el problema 42 de BR7 y su equipo se llama `br7-042`.
- Los conjuntos van de poca a mucha variedad: 3, 5, 8, 10, 12, 15, 20, 30, 40, 50, 60, 70, 80, 90 y 100 tipos de caja
  por problema.
- La carga total ocupa de 97 a 100 % del contenedor. Casi nunca cabe toda: lo que se compara es cuánto volumen entra.

Para leer uno: `sed -n 42p engine/fixtures/br/br7.jsonl | jq`.

### Formato original

Números enteros separados por espacios, con medidas en centímetros:

```text
100                     número de problemas del archivo
1 2502505               número de problema y semilla con que se generó
587 233 220             largo, ancho y alto del contenedor
3                       número de tipos de caja
1 108 0 76 0 30 1 40    tipo, largo, 0/1, ancho, 0/1, alto, 0/1, cantidad
```

El 0/1 después de cada medida dice si esa medida puede quedar en vertical.

### Conversión

| Original | En el contrato |
|---|---|
| Centímetros | Milímetros (× 10), sin redondeo |
| Tipo de caja 3 | `id: "box-3"` |
| Largo en vertical = 1 | `WHL` y `HWL` |
| Ancho en vertical = 1 | `LHW` y `HLW` |
| Alto en vertical = 1 | `LWH` y `WLH` |
| Los tres en 1 | Sin `allowedOrientations`: son las seis, el valor por omisión |
| Sin peso | **Simulado:** `weightKg: 1` y `maxPayloadKg: 200000`, para que solo limite el espacio |
| Sin puerta | Sin `door` |
| Semilla | No se conserva |

La ocupación de **peso** de estos planes no significa nada. La de **volumen** se compara con cuidado: algunos artículos
exigen que cada caja quede apoyada por completo, y el motor pide 70 % si la entrada no dice otra cosa (ADR-0035).

Para regenerarlos, con los originales en `docs/datos/br/`: `node scripts/banco/convert-br.mjs`. Hace falta cuando cambia
`schemaVersion`. Dos pruebas de `backend/cmd/plans/plans_test.go` revisan el resultado:
`TestBRFixturesMatchTheOriginalSets`, los totales de cada conjunto, y `TestBRFixtureMatchesOriginalProblem`, un problema
completo contra el original, con sus medidas y giros.
