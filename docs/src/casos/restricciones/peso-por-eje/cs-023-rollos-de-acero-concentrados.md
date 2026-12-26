# CS-023 · Rollos de acero: el peso no puede quedar en un solo extremo

| Campo | Valor |
|---|---|
| **Estado** | Simulado (2026-11-25) |
| **Categoría** | Restricciones › Peso por eje |
| **Equipo** | `53dry` — Caja seca 53' (catálogo) en T3-S2 |
| **Fase en que aplica** | 2.1 (`axleSupports`) |
| **Motivos esperados** | — |

## Situación

Tres rollos de 8 t; el montacarguista los deja juntos al fondo para acabar rápido.

## Equipo

| Dato | Valor |
|---|---|
| Interior | 16 003 × 2 540 × 2 794 mm |
| maxPayloadKg | 30 000 kg |
| Apoyo del perno rey | a 914 mm de la nariz; admite 15 979 kg de carga |
| Apoyo de los ejes traseros | a 13 000 mm (**simulado**); admite 15 040 kg de carga |

Los máximos salen de la Tabla A-2 de la NOM-012 (camino ET o A) menos las taras. La del tracto, 8 800 kg, y el centro de la tara de la
caja son **simulados**. La cuenta completa y sus fuentes: [Equipos y normas](../../../conceptos/equipos-y-normas.md#de-la-norma-a-axlesupports).

## Piezas

| Id | Descripción | L × A × H (mm) | Peso (kg) | Cantidad | Orientaciones | Apilable | Entrega |
|---|---|---|---|---|---|---|---|
| `rollo` | Rollo de lámina | 1 500 × 1 500 × 1 500 | 8 000 | 3 | "este lado arriba" (LWH, WLH) | no | — |

## Resultado esperado

- Los 3 rollos caben por peso (24 000 kg) y por espacio.
- Pegados a la nariz, dejarían 21 347 kg en el perno rey: 5 368 de más.
- El plan los deja **juntos** y los recorre 2 704 mm hacia la puerta. Quedan 15 977 kg en el perno rey y 8 023 en los ejes traseros.
- El hueco de la nariz se calza en el patio.

## Por qué

- La NOM-012 limita el peso por eje además del bruto.
- Recorrer la carga completa no cambia el apoyo ni el apilado; separar los rollos dejaría varios huecos que calzar.

## Qué validar con datos reales

- La posición de los ejes traseros y las taras de una unidad concreta.
- Pesar en báscula por eje en el periodo de pruebas y comparar con el cálculo.

## Historial

| Fecha | Estado | Nota |
|---|---|---|
| 2026-11-25 | Simulado | Caso creado con datos simulados y fichas públicas del catálogo. |
| 2026-12-25 | Simulado | Ya es un fixture (sesión 2.1.5). Se corrigió el resultado: los rollos se recorren juntos, no se reparten a lo largo. |
