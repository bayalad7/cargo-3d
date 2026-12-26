# CS-032 · La salida tapada por otra entrega

| Campo | Valor |
|---|---|
| **Estado** | Simulado (2026-12-25) |
| **Categoría** | Restricciones › Varios destinos |
| **Equipo** | Rabón C2 con caja seca o con plataforma — equipos de la empresa (**simulados**) |
| **Fase en que aplica** | 2.1 (`deliverySequence`) |
| **Motivos esperados** | `DELIVERY_ORDER_BLOCKED` |

## Situación

Un rabón entrega primero muebles y después tablaroca. Los muebles caben encima de los paquetes, pero el paquete de
adelante tapa la salida del mueble que va al fondo.

## Equipo

| Dato | Caja seca | Plataforma |
|---|---|---|
| Interior | 7 300 × 2 450 × 2 500 mm (simulado) | Las mismas medidas |
| Puerta | 2 400 × 2 400 mm (simulada) | Sin puerta: se descarga por los lados |
| maxPayloadKg | 10 000 kg (simulado) | 10 000 kg (simulado) |

## Piezas

| Id | Descripción | L × A × H (mm) | Peso (kg) | Cantidad | Orientaciones | Apilable | Entrega |
|---|---|---|---|---|---|---|---|
| `muebles` | Muebles empacados (simulado) | 3 000 × 2 300 × 1 300 | 300 | 2 | "este lado arriba" (LWH, WLH) | sí | 1 |
| `tablaroca` | Paquete de tablaroca (simulado) | 3 500 × 2 300 × 700 | 900 | 2 | "este lado arriba" (LWH, WLH) | sí, hasta 500 kg encima | 2 |

## Resultado esperado

| Equipo | Colocadas | No colocadas |
|---|---|---|
| Caja seca | 3: los dos paquetes y un mueble | 1 `muebles`, `DELIVERY_ORDER_BLOCKED` |
| Plataforma | 4 | — |

## Por qué

- **Los paquetes cubren el piso:** 2 × 3 500 = 7 000 mm, de 7 300. No se pueden poner uno sobre otro, porque cada uno
  pesa 900 kg y aguanta 500.
- **Los muebles solo caben encima,** uno por paquete: 700 + 1 300 = 2 000 mm de alto, y otro nivel serían 3 300, de 2 500.
- **En la caja seca,** el mueble del fondo tendría que pasar por encima del paquete de adelante, que baja después. Está más
  abajo que el mueble, pero el montacargas no puede pasar sobre él.
- **En la plataforma,** los dos muebles salen por un lado.

## Qué validar con datos reales

- Si en el patio aceptan pasar una pieza a mano por encima de carga ajena cuando es baja y ligera.
- Por qué lado se descarga una plataforma: a veces la calle solo deja uno.

## Historial

| Fecha | Estado | Nota |
|---|---|---|
| 2026-12-25 | Simulado | Caso creado en la sesión 2.1.4 para probar la salida por la puerta y por los lados. |
