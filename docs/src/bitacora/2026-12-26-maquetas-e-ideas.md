# 26 dic 2026 · Maquetas de Voxa e ideas de mejora

**Sesión:** Fuera del plan · **Área:** docs, ui

## Qué se hizo

- Se armó la maqueta navegable «Diseño de Voxa»: mesa de trabajo, cargas, importar, equipos, plan en papel y patio, con una
  ficha por pantalla (funcionamiento, estados, datos, sesión y pendientes).
- Se revisaron 31 funciones contra el plan, las sesiones, los pendientes y los casos: 12 previstas, 5 en parte y 14 sin
  considerar. Quedaron en la vista «Ideas» de la maqueta.
- Se armó una segunda maqueta, «Voxa completo»: el sistema terminado, con un viaje de la captura al cierre visto por
  planeación, patio y cliente, y la lista de 52 funciones (5 existen, 23 en el plan, 24 son ideas).
- Se anotaron en el registro las seis ideas prioritarias y dos contradicciones del plan (P-096 a P-103).

Las dos maquetas son artefactos privados de claude.ai, no archivos del repositorio. Usan datos simulados: los acomodos, los
pesos por eje y «¿Cuántas más caben?» salieron del motor 0.3.0; clientes, tarifas, tiempos, documentos e indicadores son
inventados; la separación de productos, la prioridad y las piezas fijas se calcularon preparando los datos a mano.

## Decisiones

- Ninguna de las dos maquetas está aprobada ni cambia la fase actual. El plan del proyecto manda.
- «Diseño de Voxa» sirve para construir cada sesión; «Voxa completo», para ver a dónde se llega.

## Verificación

- Las dos maquetas se probaron en un navegador sin ventana, en claro, oscuro, celular y tableta, sin desbordamiento horizontal.
- `gofmt -l backend` sin salida, `go vet ./backend/...` y `go test -count=1 ./backend/...` sin errores. No cambió código.
- No se corrieron las pruebas de TypeScript: no hubo cambios en sus paquetes.

## Pendientes

P-096 a P-106.
