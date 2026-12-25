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
5. **Se calcula un plan por núcleo a la vez** (`API_MAX_CONCURRENT`; agregado en la sesión 1.7.1b). Una petición que no
   encuentra lugar espera hasta 2 s y después recibe 503 `SERVER_BUSY`. El tiempo de cálculo empieza al tener el lugar.

## Alternativas consideradas

| Opción | A favor | En contra |
|---|---|---|
| **Topes en la API (elegida)** | Cada servidor elige los suyos sin cambiar de contrato | La línea de comandos y las pruebas no los tienen |
| `maximum` en el esquema del motor | Un solo lugar | Cambiar un tope sube la versión del motor, y `maxItems` por `quantity` no acota la suma |
| Devolver la mejor variante terminada | Siempre hay un plan | Deja de ser determinista |
| **Esperar 2 s y responder 503 (elegida)** | Casi todos los planes tardan milisegundos, así que casi nadie ve el error | Quien llega con el servidor lleno espera 2 s para saberlo |
| Responder 503 de inmediato | Más simple | Dos personas que calculan a la vez en un servidor de un núcleo verían un error sin necesidad |
| Fila sin límite de espera | Nunca se rechaza | La web deja de esperar a los 15 s: la persona vería «tardó demasiado» sin saber que el servidor está lleno |

## Consecuencias

- **Positivas:** una petición no puede ocupar el servidor sin límite.
- **Negativas / costos:** con los valores por defecto, algunas cargas creíbles de cajas chicas responderán 504 hasta
  que el motor se acelere (P-041).
- **Lo que no cubre:** un límite por persona. Alguien con muchas peticiones puede ocupar todos los lugares, y los demás
  recibirían 503. Depende de dónde se publique (P-064).
- **Cómo se implementó (sesión 1.5.2):** `Optimize` recibe un `context` y lo revisa antes de cada unidad. Los tiempos del
  servidor (`newServer`) y del apagado se calculan a partir de la espera y del cálculo, para que el 504 siempre alcance a llegar.
- **Qué tendríamos que hacer para revertirla:** cambiar las respuestas en `contracts/openapi.yaml` y en `httpapi`.
