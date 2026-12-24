# ADR-0029: Límites de POST /plans/optimize

- **Estado:** Aceptado
- **Fecha:** 2026-12-24

## Contexto

La API va a recibir cargas de fuera (sprint 1.5). El contrato del motor admite hasta 10 000 unidades por pieza y no
limita cuántas piezas hay. Además, el motor puede tardar mucho: medido en un Apple M4, unas 1 000 cajas chicas de 30
tipos parecidos tardan 3,8 s y 3 000, 77 s.

## Decisión

1. **Los topes viven en la API,** no en `engine.schema.json`: bytes del cuerpo y unidades totales, configurables por
   variables de entorno. Al pasarlos se responde 413.
2. **Valores por defecto:** cuerpo de 1 MiB, 2 000 unidades y 10 s de cálculo. Un valor inválido impide arrancar.
3. **Al acabarse el tiempo se responde 504, sin plan parcial.** La misma entrada daría planes distintos según qué tan
   ocupado esté el servidor.
4. **Los errores tienen una sola forma,** `ErrorResponse`, incluido el 500; el 400 agrega la lista de problemas (a lo
   más 100).

## Alternativas consideradas

| Opción | A favor | En contra |
|---|---|---|
| **Topes en la API (elegida)** | Cada servidor elige los suyos sin cambiar de contrato | La línea de comandos y las pruebas no los tienen |
| `maximum` en el esquema del motor | Un solo lugar | Cambiar un tope sube la versión del motor, y `maxItems` por `quantity` no acota la suma |
| Devolver la mejor variante terminada | Siempre hay un plan | Deja de ser determinista |

## Consecuencias

- **Positivas:** una petición no puede ocupar el servidor sin límite.
- **Negativas / costos:** con los valores por defecto, algunas cargas creíbles de cajas chicas responderán 504 hasta
  que el motor se acelere (P-041).
- **Lo que no cubre:** cuántos cálculos corren a la vez. Cada petición puede ocupar un núcleo hasta 10 s.
- **Cómo se implementó (sesión 1.5.2):** `Optimize` recibe un `context` y lo revisa antes de cada unidad. Los tiempos del
  servidor (`newServer`) y del apagado se calculan a partir del de cálculo, para que el 504 siempre alcance a llegar.
- **Qué tendríamos que hacer para revertirla:** cambiar las respuestas en `contracts/openapi.yaml` y en `httpapi`.
