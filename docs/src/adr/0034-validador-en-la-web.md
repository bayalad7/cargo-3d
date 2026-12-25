# ADR-0034: El validador corre en la web y no esconde el plan

- **Estado:** Aceptado
- **Fecha:** 2026-12-24

## Contexto

El banco de pruebas revisa miles de planes antes de publicar (ADR-0028), pero ninguno es el de la persona que está
cargando. Si el motor falla con una carga que nadie probó, hay que saberlo antes de que llegue al patio (sesión 1.6.4).

## Decisión

1. **La web revisa cada plan con `validatePlan` al recibirlo,** antes de mostrarlo.
2. **Si rompe una regla, se muestra con una alerta:** «No uses este plan para cargar», los primeros 5 problemas y cuántos
   más hay. El dibujo sigue a la vista.
3. **Si está mal formado, solo se muestra la alerta.** Le faltan datos y dibujarlo podría fallar.
4. **La alerta ofrece un reporte para descargar** con la entrada, el plan, los problemas y la versión del motor. No se manda
   a ningún lado: lleva datos de la carga, y quien decide compartirlo es la persona. Si llega uno, se guarda en
   `docs/datos/`, que no se sube a git.

## Alternativas consideradas

| Opción | A favor | En contra |
|---|---|---|
| **Revisar en el navegador (elegida)** | Revisa lo que de verdad se ve, después de la red; código que ya existe | 15 kB comprimidos más |
| Revisar en la API | Un solo lugar para todas las pantallas | El validador es TypeScript a propósito: en Go tentaría a reutilizar el motor |
| **Mostrar el plan con alerta (elegida)** | Se ve dónde está el error | Alguien podría ignorar la alerta |
| Esconder el plan | Nadie carga con él | No se sabe qué falló, y un error del validador bloquearía un plan bueno |
| Correrlo en otro hilo (*worker*) | No detiene la pantalla | Con 2 000 piezas tarda unos 30 ms: no se nota |

## Consecuencias

- **Positivas:** una falla del motor llega con lo necesario para repetirla.
- **Negativas / costos:** nadie se entera si la persona no comparte el reporte. El aviso automático necesita cuentas y
  permiso para usar sus datos; se puede retomar en la fase 2.
- **La versión del motor se pregunta aparte,** en cuanto llega un plan con problemas. Si el servidor cambia justo en ese
  momento, podría no ser la que lo calculó; lo seguro es que la API la mande con el plan.
- **Qué tendríamos que hacer para revertirla:** quitar `checkPlan` de `App.tsx` y `PlanAlert`.
