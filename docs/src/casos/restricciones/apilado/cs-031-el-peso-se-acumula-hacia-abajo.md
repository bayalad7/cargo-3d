# CS-031 · Tres niveles: el peso se acumula hacia abajo

| Campo | Valor |
|---|---|
| **Estado** | Simulado (2026-12-25) |
| **Categoría** | Restricciones › Apilado |
| **Equipo** | `20dv` — Contenedor 20' Dry (catálogo) |
| **Fase en que aplica** | 2.1 (`maxLoadOnTopKg`) |
| **Motivos esperados** | `NO_SPACE_AVAILABLE` |

## Situación

Cajas de herrajes de 500 kg que caben en tres niveles. La etiqueta dice que cada una aguanta 600 kg encima. Alguien
hace la cuenta con la caja de arriba, 500 contra 600, y propone tres niveles. La de abajo carga dos cajas, no una.

## Equipo

| Dato | Valor |
|---|---|
| Interior | 5 900 × 2 352 × 2 395 mm |
| Puerta | 2 340 × 2 292 mm |
| maxPayloadKg | 28 130 kg |

## Piezas

| Id | Descripción | L × A × H (mm) | Peso (kg) | Cantidad | Orientaciones | Apilable | Entrega |
|---|---|---|---|---|---|---|---|
| `caja` | Caja de herrajes (simulada) | 1 180 × 1 176 × 700 | 500 | 30 | "este lado arriba" (LWH, WLH) | sí, hasta 600 o 1 000 kg encima | — |

## Resultado esperado

| Cada caja aguanta | Colocadas | No colocadas |
|---|---|---|
| 600 kg | 20, en dos niveles | 10 `caja`, `NO_SPACE_AVAILABLE` |
| 1 000 kg | 30, en tres niveles | — |

## Por qué

- **Por nivel caben 10:** 5 a lo largo (5 × 1 180 = 5 900 mm) por 2 a lo ancho (2 × 1 176 = 2 352 mm). Giradas no
  caben dos a lo ancho (2 × 1 180 = 2 360 mm).
- **A lo alto caben tres niveles:** 3 × 700 = 2 100 mm, de 2 395.
- **Con tres niveles, la caja de abajo carga 1 000 kg,** las dos de arriba. No aguanta con 600, y con 1 000 queda justo
  en el límite.
- **El peso total no estorba:** las 30 pesan 15 000 kg, de 28 130.
- El motivo es `NO_SPACE_AVAILABLE`: queda hueco arriba, pero ninguno donde esa caja se pueda poner.

## Qué validar con datos reales

- De dónde sale el dato en el patio: la etiqueta de la caja, el proveedor o la costumbre.
- Si lo dan en kilos o en niveles («máximo 3 de alto»).

## Historial

| Fecha | Estado | Nota |
|---|---|---|
| 2026-12-25 | Simulado | Caso creado en la sesión 2.1.3 para comprobar que el peso se acumula entre niveles. |
