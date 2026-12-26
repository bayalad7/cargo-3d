# CS-028 · Plataforma 48': intercambiador de 3,2 m de ancho con permiso de la NOM-040

| Campo | Valor |
|---|---|
| **Estado** | Simulado (2026-11-25) |
| **Categoría** | Carretera › Carga sobredimensionada |
| **Equipo** | `48fb` — Plataforma flatbed 48' (catálogo) en T3-S2 |
| **Fase en que aplica** | 1; `indivisible` y el centrado, desde la 2.1.5b. Los requisitos del permiso los arma la API (sprint 2.3) |
| **Motivos esperados** | `EXCEEDS_DIMENSIONS` (sin permiso) |

## Situación

Un fabricante de Altamira manda un intercambiador de calor de una sola pieza (no se puede desarmar) a una refinería.
Mide 3,2 m de ancho: más que los 2,6 m que permite la NOM-012. La empresa tramita el permiso especial de la SCT.

## Equipo

| Dato | Valor |
|---|---|
| Piso | 14 630 × 2 590 mm |
| Alto útil | 2 772 mm = 4 250 (NOM-012) − 1 478 de cama |
| Largo total de la combinación | 21 000 mm (tractocamión + plataforma 48', **simulado**) |
| maxPayloadKg | 30 000 kg (capacidad del repo; el límite legal de T3-S2 camino ET da 31 020 con taras **simuladas**) |
| Margen lateral sin permiso | 5 mm por lado: (2 600 − 2 590) / 2 (NOM-012) |
| Margen lateral con permiso tipo 2 | 355 mm por lado: (3 300 − 2 590) / 2 (NOM-040, Tabla B) |

## Piezas

| Id | Descripción | L × A × H (mm) | Peso (kg) | Cantidad | Orientaciones | Apilable | Entrega | Indivisible |
|---|---|---|---|---|---|---|---|---|
| `intercambiador` | Intercambiador de calor (indivisible) | 12 000 × 3 200 × 2 500 | 22 000 | 1 | "este lado arriba" (LWH, WLH) | no | — | sí |
| `refacciones` | Tarima de refacciones del mismo cliente | 1 200 × 1 000 × 1 000 | 600 | 2 | "este lado arriba" (LWH, WLH) | sí | — | no |

## Resultado esperado

- **Sin permiso** (margen de 5 mm): el intercambiador queda con `EXCEEDS_DIMENSIONS`; las 2 tarimas se colocan.
- **Con permiso tipo 2** (margen de 355 mm): el intercambiador se coloca centrado como sobredimensionado
  (`outOfGauge: true`, rebasa 305 mm por lado) y las 2 tarimas en los 2 630 mm libres del piso, **dentro** del ancho
  de la plataforma.
- La salida del plan debe decir qué exige el permiso (lo agrega la API, no el motor): combinación **tipo 2**, dos
  torretas ámbar (unidad motriz y parte posterior de la carga), dos letreros «EXCESO DE ANCHO» de 1,20 × 0,60 m
  (delante y atrás), **sin unidad piloto**, y el horario de circulación.

## Por qué

- NOM-040-SCT-2-2012, Tabla B: tipo 2 = largo hasta 28,00 m y ancho hasta 3,30 m, alto libre. 21 m y 3,2 m → tipo 2.
  Con 3,5 m de ancho sería tipo 3 (hasta 3,70 m) y llevaría **una** unidad piloto; con más de 3,70 m, tipo 5 y **dos**.
- Tabla D: tipo 2 lleva dos torretas, dos señales de advertencia y ninguna unidad piloto.
- Numeral 8.1.1: los elementos de sujeción que no rebasan 10 cm por lado no cuentan en el ancho total.
- Numeral 5.5: con permiso solo se circula de lunes a viernes (en caminos ET2, A2, B2, C y D de 6:00 a 18:30 y de
  0:00 a 6:00; de 18:30 a 23:59 solo con dos carros piloto) y sábados de 6:00 a 14:00. Domingos y días de descanso
  obligatorio, nada.
- El permiso es para objetos **indivisibles** (numeral 3): las tarimas de refacciones no pueden rebasar el ancho
  normal aunque viajen en el mismo equipo. Por eso solo lo usa la pieza marcada `indivisible` (ADR-0036).
- Alto: 1 478 + 2 500 = 3 978 ≤ 4 250, así que no excede por alto.

## Qué validar con datos reales

- Un permiso real de la SCT para un movimiento de este tipo: qué datos trae y si coinciden con la Tabla B.
- La NOM-040 sigue vigente (revisado el 2026-12-25), aunque su texto cita la NOM-012 de 2008:
  [Equipos y normas](../../../conceptos/equipos-y-normas.md#carga-sobredimensionada-en-carretera-nom-040).

## Fuente

NOM-040-SCT-2-2012, DOF del 20 de marzo de 2013: numerales 3, 5.4, 5.5, 8.1.1, 8.5 y Tablas B y D, leídos del texto
publicado (https://diariooficial.gob.mx/nota_detalle.php?codigo=5292917&fecha=20/03/2013) el 2026-11-25.

## Historial

| Fecha | Estado | Nota |
|---|---|---|
| 2026-11-25 | Simulado | Caso creado con la NOM-040 verificada (Tablas B y D) y equipo del catálogo. |
| 2026-12-25 | Simulado | Campo `indivisible` en el contrato: el intercambiador queda centrado (`z = −305`) y las tarimas no usan el margen; lo revisa `TestCS028KeepsSparePartsInsideTheFlatbed` (sesión 2.1.5b). |
