# CS-030 · Perfiles que vuelan sobre su base

| Campo | Valor |
|---|---|
| **Estado** | Simulado (2026-12-25) |
| **Categoría** | Restricciones › Apoyo |
| **Equipo** | `20dv` — Contenedor 20' Dry (catálogo) |
| **Fase en que aplica** | 2.1 (`minSupportPercent`) |
| **Motivos esperados** | `NO_SPACE_AVAILABLE` |

## Situación

Una caja de maquinaria y un atado de perfiles de 5 m. En el piso no caben los dos, así que alguien propone poner los
perfiles sobre la caja. Caben, pero 2 m quedan volando.

## Equipo

| Dato | Valor |
|---|---|
| Interior | 5 900 × 2 352 × 2 395 mm |
| Puerta | 2 340 × 2 292 mm |
| maxPayloadKg | 28 130 kg |

## Piezas

| Id | Descripción | L × A × H (mm) | Peso (kg) | Cantidad | Orientaciones | Apilable | Entrega |
|---|---|---|---|---|---|---|---|
| `maquina` | Caja de maquinaria (simulada) | 3 000 × 2 200 × 1 100 | 2 400 | 1 | "este lado arriba" (LWH, WLH) | sí | — |
| `perfiles` | Atado de perfiles de aluminio (simulado) | 5 000 × 1 200 × 500 | 800 | 1 | "este lado arriba" (LWH, WLH) | sí | — |

## Resultado esperado

| Apoyo mínimo | Colocadas | No colocadas |
|---|---|---|
| 70 % (no se indica) | 1, la caja | 1 `perfiles`, `NO_SPACE_AVAILABLE` |
| 60 % (`minSupportPercent: 60`) | 2 | — |

## Por qué

- **En el piso no caben los dos:** con la caja puesta quedan 5 900 − 3 000 = 2 900 mm de largo y 2 352 − 2 200 = 152 mm
  de ancho. Los perfiles miden 5 000 y 1 200, y girados no caben a lo ancho.
- **Los perfiles sobre la caja** apoyan 3 000 de sus 5 000 mm: 60 %. No llega a 70, pero sí justo a 60.
- **La caja sobre los perfiles** apoya 1 200 de sus 2 200 mm: 54,5 %. No llega a ninguno de los dos.
- Con 60 % apoyado, el centro de los perfiles sigue sobre la caja: no se voltean solos si el peso es parejo. El 70 %
  deja margen para cuando no lo es.

## Qué validar con datos reales

- Cuánto dejan volar una pieza en el patio y si depende del producto, por ejemplo si se dobla.
- Si calzan o amarran lo que vuela, y si con eso aceptan un apoyo menor.

## Historial

| Fecha | Estado | Nota |
|---|---|---|
| 2026-12-25 | Simulado | Caso creado en la sesión 2.1.2 para probar los dos lados del apoyo mínimo. |
