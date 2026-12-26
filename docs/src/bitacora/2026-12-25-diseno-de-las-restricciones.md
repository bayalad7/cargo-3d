# 25 dic 2026 · Diseño de las restricciones del patio

**Sesión:** 2.1.1 · **Área:** docs, motor

## Qué se hizo

- [Restricciones del patio](../conceptos/restricciones.md): la interfaz `constraint`, cómo se conectan apoyo, apilado,
  orden de descarga y peso por eje con los puntos extremos, los motivos, los campos del contrato y el costo.
- [ADR-0035](../adr/0035-restricciones-del-motor.md), aceptado por Benjamín.
- [Prompts](../prompts.md) 2.1.2 a 2.1.5 al día con el diseño; [puntos extremos](../conceptos/puntos-extremos.md) §8, P-041,
  el índice y una frase del [capítulo 07 de Go](../aprendizaje/go/07-interfaces.md).
- No cambió código ni `contracts/`.

## Decisiones

- Una interfaz de un método sin memoria, y dos opcionales: ordenar las piezas (entrega) y recorrer la carga (ejes).
- Apoyo mínimo del 70 % si no se indica; es un supuesto.
- Solo dos motivos nuevos: `DELIVERY_ORDER_BLOCKED` y `AXLE_LIMIT_EXCEEDED`.
- Se acepta un hueco junto a la nariz cuando los ejes lo pidan.
- El contrato sube a 0.3.0 una sola vez, en la 2.1.2.

## Verificación

- `gofmt -l backend` sin salida; `go vet` y `go test ./backend/...` sin errores (sin cambios de código).
- `mdbook build docs` y `git diff --check` sin errores.
- Las medidas salen de un prototipo desechable fuera del repo, ya borrado: apoyo, ocupación en BR, CS-022, CS-023 y
  tiempos. Son muestras cortas, no línea base. Los ejes y los límites de peso encima no rechazaron nada en las cargas de
  tiempo (P-072).
- No se corrió `/revisar`.

## Pendientes

P-070, P-071, P-072 y P-073 nuevos. P-023 y P-032 pasan a «Agendados» (2.1.5). P-041 actualizado.
