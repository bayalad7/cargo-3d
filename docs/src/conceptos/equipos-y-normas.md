# Equipos y normas

Qué equipos acomoda Cargo 3D, de dónde salen sus límites y quién los aplica. El motor **no conoce ninguna norma**:
recibe medidas y un `maxPayloadKg` ya resueltos ([ADR-0016](../adr/0016-que-rechaza-el-motor.md)). Lo de este
documento lo usan el catálogo y la API.

Niveles de confianza: **oficial** (leído en la norma), **fabricante** (ficha publicada), **secundaria** (otra fuente)
y **supuesto** (sin fuente). Consultado el 2026-11-21.

## Contenedores marítimos

| Norma | Qué define |
|---|---|
| ISO 668 | Medidas exteriores y pesos brutos máximos |
| ISO 1496 | Pruebas y mínimos interiores y de puerta |
| ISO 6346 | Número del contenedor y código de tamaño y tipo (`22G1`, `45R1`…) |

(Los textos de ISO son de pago y no se leyeron; lo de aquí viene de fuentes secundarias y fichas.)

- **ST, DV y GP son el mismo contenedor seco estándar:** `22G1` en 20' y `42G1` en 40'. El `45G1` es el 40' high cube.
- **45':** la edición 2022 de ISO 6346 cambió el código de largo de `L` a `5` (`L5G1` → `55G1`, secundaria). El catálogo
  guarda los dos.
- **Peso:** peso bruto = tara + carga útil. Los brutos que más se ven son 24 000, 30 480, 32 500 y 34 000 kg
  (45 000 en flat rack de 40'). Es la forma rápida de revisar un catálogo: si `tara + carga útil` no da un bruto
  conocido, algo está mal capturado.
- **La puerta es más chica que el interior** en los secos (20' DV: 2 393 de alto interior, 2 280 de puerta), por eso
  existe el motivo `EXCEEDS_DOOR`.
- **Reefer:** la altura útil llega a la **línea roja de carga**, no al techo: arriba tiene que circular el aire. Por
  eso su puerta puede ser más alta que su altura útil.
- **Open top:** se carga por la puerta o con grúa por el techo; son dos entradas del catálogo
  ([ADR-0017](../adr/0017-carga-sobredimensionada-y-open-top.md)).
- **Flat rack y plataforma:** admiten carga **OOG** (*out of gauge*), que rebasa los postes o el piso.

### VGM (SOLAS VI/2)

Todo contenedor lleno que se embarca necesita su peso bruto verificado. Método 1: pesar el contenedor cargado.
Método 2: sumar todo. Para el método 2 sirven `tareKg` y el peso del plan:

```
VGM = tara + piezas + pallets, calzas y amarres
```

El plan **no** incluye calzas ni amarres, así que por sí solo no es un VGM.

## Autotransporte: NOM-012-SCT-2-2017

[NOM-012-SCT-2-2017](https://dof.gob.mx/nota_detalle.php?codigo=5508944&fecha=26/12/2017&print=true), DOF del
26/12/2017, en vigor desde el 24/02/2018. Estado
[«Vigente» en PLATIICA](https://platiica.economia.gob.mx/normalizacion/nom-012-sct-2-2017/).

### Medidas (oficial)

- Ancho máximo 2 600 mm (§6.2.1.1) y alto máximo 4 250 mm con todo y carga (§6.2.1.2).
- Altura útil de una plataforma = 4 250 − altura de la cama.
- Margen lateral por carretera = (2 600 − ancho del tramo) / 2. En un flat rack de 2 208 mm son 196 mm por lado.

### Peso por eje, Tabla A-2, en toneladas (oficial)

Leída de la imagen publicada en el DOF. `C` camión, `T` tractocamión, `S` semirremolque, `R` remolque.

| Eje o conjunto | Configuración | ET y A | B | C | D |
|---|---|---|---|---|---|
| Sencillo, 2 llantas | todas | 6,5 | 6,0 | 5,5 | 5,0 |
| Sencillo, 4 llantas | C-R y T-S-R | 10,0 | 9,5 | 8,0 | 7,0 |
| | C y T-S | 11,0 | 9,5 | 8,0 | 7,0 |
| Motriz sencillo, 4 llantas | C-R y T-S-R | 11,0 | 10,5 | 9,0 | 8,0 |
| | C y T-S | 12,5 | 10,5 | 9,0 | 8,0 |
| Motriz tándem, 6 llantas | C-R y T-S-R | 15,0 | 13,0 | 11,5 | 11,0 |
| | C y T-S | 17,5 | 13,0 | 11,5 | 11,0 |
| Tándem, 8 llantas | C-R y T-S-R | 17,0 | 15,0 | 13,5 | 12,0 |
| | C y T-S | 19,0 | 15,0 | 13,5 | 12,0 |
| Motriz tándem, 8 llantas | C-R y T-S-R | 18,0 | 17,0 | 14,5 | 13,5 |
| | C y T-S | 21,0 | 17,0 | 14,5 | 13,5 |
| Trídem, 12 llantas | C-R y T-S-R | 23,5 | 22,5 | 20,0 | no autorizado |
| | C y T-S | 26,5 | 22,5 | 20,0 | no autorizado |

La diferencia entre configuraciones solo existe en caminos ET y A. La Tabla A-1 es la equivalente para autobuses.

### Peso bruto vehicular, Tabla B-2, en toneladas (oficial)

| Configuración | ET y A | B | C | D |
|---|---|---|---|---|
| C2 (rabón) | 19,0 | 16,5 | 14,5 | 13,0 |
| C3, 8 llantas | 24,0 | 19,0 | 17,0 | 16,0 |
| C3, 10 llantas (tortón típico) | 27,5 | 23,0 | 20,0 | 18,5 |
| T3-S2 | 46,5 | 38,0 | 33,5 | no autorizado |
| T3-S3 | 54,0 | 45,5 | 40,0 | no autorizado |
| T3-S2-R4 (full) | 66,5 | no autorizado | no autorizado | no autorizado |

**Comprobación cruzada** (ET y A): C2 = 6,5 + 12,5 = 19,0; tortón = 6,5 + 21,0 = 27,5; T3-S2 = 6,5 + 21,0 + 19,0 = 46,5.
En las combinaciones más largas el bruto es menor que la suma de los ejes, así que **se revisan los dos límites**.

### De la norma a `maxPayloadKg`

```
maxPayloadKg = mínimo entre
    la carga útil del equipo
    el peso bruto vehicular (configuración, camino) − tara del vehículo − tara del equipo
```

**Ejemplo:** caja de 53' (6 810 kg, fabricante) con tractocamión de 8 800 kg (supuesto) en T3-S2 por camino ET o A:
46 500 − 8 800 − 6 810 = 30 890 kg. Por camino B: 38 000 − 8 800 − 6 810 = 22 390 kg.

### De la norma a `axleSupports`

El motor revisa el peso por eje si el equipo trae sus dos apoyos ([Restricciones, «Peso por eje»](restricciones.md#peso-por-eje-sesión-215)).
Ninguno de estos números está programado: los calcula quien llama al motor.

```
maxLoadKg de un apoyo = límite de los ejes que lo sostienen (Tabla A-2) − lo que el vehículo vacío ya pesa en ellos
```

**Ejemplo:** la caja de 53' de CS-023 en T3-S2 por camino ET o A.

| Dato | Valor | De dónde sale |
|---|---|---|
| Límite de los ejes del tracto | 27 500 kg = 6 500 (sencillo, 2 llantas) + 21 000 (motriz tándem, 8 llantas) | Tabla A-2 |
| Límite de los ejes traseros | 19 000 kg (tándem, 8 llantas) | Tabla A-2 |
| Perno rey | `xMm` 914: a 36" del puente frontal | [Ficha Fruehauf 53'](https://fruehauf.mx/pdf/Fruehauf_CajaSeca_FLEET-FLYER_FBAWD91.5-LP-HT3-53W.pdf) |
| Tara de la caja | 6 680 kg, aproximada | La misma ficha |
| Centro de los ejes traseros | `xMm` 13 000 | **Supuesto** |
| Tara del tracto | 8 800 kg | **Supuesto** |
| Centro de la tara de la caja | a la mitad de su largo exterior: 16 154 / 2 = 8 077 mm | **Supuesto** |

```
tara de la caja en los ejes traseros = 6 680 × (8 077 − 914) / (13 000 − 914) = 3 959,03 kg
tara de la caja en el perno rey      = 6 680 − 3 959,03                       = 2 720,97 kg

perno rey:      27 500 − 8 800 − 2 720,97 = 15 979,03 → 15 979 kg de carga
ejes traseros:  19 000 − 3 959,03         = 15 040,97 → 15 040 kg de carga
```

**Se redondea al final y hacia abajo,** como pide el contrato: con la tara ya redondeada a 3 959 saldrían 15 041, un kilo de más.
Sin redondear, las dos suman 31 020 kg, lo mismo que da el bruto de la Tabla B-2: 46 500 − 8 800 − 6 680.

**Qué falta para usarlo con una unidad real:**

- **Los ejes traseros no tienen posición de catálogo.** En la caja de 53' de Fruehauf la suspensión es deslizante: la posición
  cambia en cada unidad y hasta en cada viaje. Se mide o la da la empresa. Por eso en `contracts/equipment.json` va en `null` (`axlePositions`).
- **El perno rey se mide desde afuera.** La ficha no da el grueso del puente frontal; desde el interior queda un poco menos.
  Usar 914 **calcula de menos la carga trasera**: con un puente de 34 mm, por ejemplo, CS-023 pondría unos 45 kg más atrás. Antes de
  cargar cerca del límite, se mide desde el interior.
- **El tracto se trata como un solo apoyo.** Cuánto le toca al eje direccional y cuánto a los motrices depende de la quinta rueda.
  Se compara con la suma de los dos, así que uno podría pasarse sin que el plan lo note.

### Vigencia, revisada el 2026-12-25

- **NOM-012-SCT-2-2017: vigente**, según
  [PLATIICA](https://platiica.economia.gob.mx/normalizacion/nom-012-sct-2-2017/). En los índices del DOF posteriores al
  2026-11-21 no aparece ninguna modificación; se revisaron los títulos, no el texto completo de cada nota.
- **Hay una modificación programada, sin publicar.** Es uno de los temas del
  [Programa Nacional de Infraestructura de la Calidad 2026](https://sidof.segob.gob.mx/notas/docFuente/5780781), con fecha
  estimada de enero a diciembre de 2026. No se encontró un proyecto en consulta. Si se publica, cambian las tablas de aquí y los
  números que recibe el motor; el motor no.
- El [aviso de autorregulación del 19/11/2026](https://sidof.segob.gob.mx/notas/docFuente/5804314) cita la NOM-012 «o la que la
  sustituya». En la parte leída, la primera, no cambia pesos ni dimensiones.

## Carga sobredimensionada en carretera (NOM-040)

Cuando un objeto **indivisible** hace que el vehículo pase de las medidas o pesos de la NOM-012, se mueve con permiso
especial de la SCT bajo la NOM-040-SCT-2-2012 (DOF del 20 de marzo de 2013). Leído del texto publicado el 2026-11-25:

| Tipo de combinación (Tabla B) | Largo | Ancho | Alto | Torretas | Señales «EXCESO DE…» | Unidades piloto (Tabla D) |
|---|---|---|---|---|---|---|
| 1 | hasta 23,00 m | 2,60 m | 4,25 m | 1 | no | no |
| 2 | hasta 28,00 m | hasta 3,30 m | libre | 2 | 2 (delante y atrás) | no |
| 3 | hasta 30,00 m | hasta 3,70 m | libre | 2 | 2 | 1 |
| 4 | más de 30,00 m | hasta 3,70 m | libre | 2 | 2 | 2 |
| 5 | libre | más de 3,70 m | libre | 2 | 2 | 2 |

- Señales de 1,20 × 0,60 m, fondo amarillo reflejante, letras negras de 0,20 m (8.5.4). Si la carga no deja poner
  torreta, luces ámbar intermitentes visibles a 150 m (nota de la Tabla D).
- Los elementos de sujeción de hasta 10 cm por lado no cuentan en el ancho (8.1.1).
- Horario (5.5): lunes a viernes; en caminos ET2, A2, B2, C y D de 6:00 a 18:30 y de 0:00 a 6:00 (de 18:30 a 23:59 solo
  con dos carros piloto); sábados de 6:00 a 14:00; domingos y días de descanso obligatorio no se circula.
- Más de 90 t de carga útil: dictamen de ruta de la Secretaría y aviso con 24 h de anticipación (8.6).
- Lo que **no** rebasa la NOM-012 no necesita permiso ni tiene horario (5.4).

En Cargo 3D el permiso no lo conoce el motor ([ADR-0036](../adr/0036-margen-solo-para-lo-indivisible.md)). Le llega como dos datos:

- **El margen del tramo** (`overhang`), a partir del ancho y el alto autorizados:
  `leftMm = rightMm = (ancho autorizado − ancho de la plataforma) / 2`, redondeado hacia abajo. En el
  [CS-028](../casos/carretera/sobredimensionada/cs-028-plataforma-carga-ancha-con-permiso.md),
  (3 300 − 2 590) / 2 = 355 mm.
- **`indivisible: true` en la pieza del permiso.** Las demás no usan el margen. También hay que marcar la que rebasa el piso sin
  pasar de los 2 600 mm de la NOM-012, aunque no necesite permiso (CS-010).

Hoy la cuenta la hace quien llama a la API. Que la API la haga, y agregue al plan el tipo de combinación y lo que exige, llega
con los equipos de la empresa (sprint 2.3).

La norma cita la NOM-012
de 2008, pero **sigue vigente**: así lo dice
[PLATIICA](https://platiica.economia.gob.mx/normalizacion/nom-040-sct-2-2012/) (revisado el 2026-12-25), y el DOF del
27/11/2026 publicó un [aviso de horarios](https://sidof.segob.gob.mx/notas/docFuente/5805740) con fundamento en su numeral 5.6.

## Plataformas con varios tramos

La escalonada, la doble caída, la cama baja y el RGN tienen pisos a distinta altura: cada tramo lleva su propia altura
útil, 4 250 mm menos la altura de su cama ([ADR-0037](../adr/0037-varios-tramos-uno-detras-de-otro.md)).

| Equipo | Tramos | Ejemplo del contrato |
|---|---|---|
| Escalonada (*step deck*) | Cama alta y cama baja | `road/step-deck/53sd-tall-press` |
| Doble caída (*double drop*) | Frente, pozo y cubierta trasera | `road/double-drop/48dd-tank` |
| Cama baja (*lowboy*) de cuello fijo | Pozo y cubierta trasera; sobre el cuello no se carga | `road/lowboy/24lb-excavator` |
| RGN (cuello desmontable) | Cuello, pozo y cubierta trasera | `road/rgn/29rgn-loader` |

- **`yMm` se mide desde la cama más baja.** En la escalonada de camas a 1 524 y 1 016 mm, el tramo alto va en `yMm` 508.
- **La rampa del cuello no es tramo:** se deja como hueco entre dos tramos.
- **Las medidas de los ejemplos son simuladas.** Salen de anuncios y guías de EE. UU.: no encontramos una ficha mexicana
  completa. Largos y alturas cambian con el fabricante, así que en un viaje real se mide la unidad.
- **La nodriza no entra:** sus niveles van uno sobre otro, y algunos inclinados.

## Pallets

Son piezas, no equipos. EPAL 1: 1 200 × 800 mm. GMA: 48" × 40" (1 219 × 1 016 mm).
