# ADR-0037: Hasta tres tramos, uno detrás de otro, y cada pieza en uno solo

- **Estado:** Aceptado
- **Fecha:** 2026-12-26

## Contexto

La plataforma escalonada, la de doble caída, la cama baja y el RGN tienen pisos a distinta altura. El contrato ya los
representaba con una lista de tramos (`sections`, [ADR-0015](0015-geometria-del-contrato-del-motor.md)), pero solo aceptaba
uno. Al subir ese límite hay que decidir qué combinaciones valen, a qué tramo aplica la puerta, si una pieza puede usar
dos tramos y cómo se recorre la carga por los ejes (P-012 y P-073).

## Decisión

1. **Hasta tres tramos.** Alcanza para cuello, pozo y cubierta trasera. Subirlo después es compatible.
2. **Van uno detrás de otro a lo largo.** Dos tramos no pueden compartir largo, aunque estén a distinta altura
   (`SECTIONS_OVERLAP`). Puede quedar un hueco entre ellos, como la rampa del cuello, y pueden venir en cualquier orden.
3. **La nodriza queda fuera.** Sus niveles van uno sobre otro y algunos inclinados; la regla 2 la rechaza.
4. **Un equipo con puerta lleva un solo tramo** (`DOOR_WITH_SECTIONS`). Los cuatro equipos son abiertos y se descargan por
   los lados.
5. **Cada pieza va completa en un tramo.** No cruza el escalón ni se apoya en dos, y su piso es el de su tramo. El margen
   de sobredimensión también es el de su tramo.
6. **Se llena de adelante hacia atrás,** como hasta ahora: lo que cabe en el tramo alto se va ahí, y el bajo queda para lo
   alto.
7. **Por los ejes, cada tramo recorre su propia carga.** Se empieza por el de atrás y se recorre solo lo que hace falta; si
   no alcanza, sigue el anterior.

La regla 2 es la que hace simples a las demás. Si dos piezas están en tramos distintos, nunca comparten largo: ninguna
sostiene a la otra, le tapa un lado ni choca con ella, aunque cada tramo se recorra distinto. Por eso el apilado y la
entrega no cambiaron.

## Alternativas consideradas

| Opción | A favor | En contra |
|---|---|---|
| **Tramos uno detrás de otro (elegida)** | El apilado y la entrega no cambian; la `x` dice en qué tramo está cada pieza | Deja fuera a la nodriza |
| Tramos en cualquier lugar, sin encimarse | Cabe la nodriza de niveles rectos | Hay que revisar apoyo, entrega y corrimiento entre tramos; los niveles inclinados siguen sin caber |
| Una pieza puede volar sobre el escalón | Un tubo largo se carga así en el patio | Hay que decidir cuánto puede volar y quién lo sostiene; no tenemos fuente ni caso real |
| Puerta en el último tramo | Más general | Ningún equipo del catálogo lo necesita, y habría que decidir cómo sale lo del tramo de adelante |
| Recorrer todos los tramos lo mismo | Una sola cuenta, como con un tramo | Un tramo lleno detiene a los demás, y el de adelante es el primero que se llena |
| No recorrer con varios tramos | Sin código nuevo | Se quedarían fuera piezas que sí caben, como en CS-023 |

## Consecuencias

- **Positivas:** los cuatro equipos se pueden calcular y validar. Con un solo tramo los planes no cambian: las 1 500
  instancias BR salen idénticas.
- **Negativas / costos:**
  - Una pieza más larga que cualquiera de los tramos sale con `EXCEEDS_DIMENSIONS`, aunque en el patio volara sobre el
    escalón (P-089).
  - Con varios tramos, los ejes pueden rechazar una carga que sí cabía, si los dos apoyos quedan casi en su límite. La
    diferencia es a lo más lo que cambia un tramo al avanzar 1 mm: unos kilos.
  - El catálogo (`contracts/equipment.json`) solo describe un interior por equipo, así que estos cuatro todavía no están
    ahí ni se pueden elegir en la web (P-090).
- **Contrato:** entra en la versión 0.3.0, que no se ha publicado.
- **Qué tendríamos que hacer para revertirla:** para aceptar niveles encimados, cambiar `sectionsOverlap` y revisar la
  entrega, el apoyo y `axleLimits.shiftFor`, que hoy cuentan con la regla 2.
