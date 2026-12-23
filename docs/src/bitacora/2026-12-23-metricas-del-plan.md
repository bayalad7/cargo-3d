# 23 dic 2026 · Métricas del plan

**Sesión:** 1.3.4 · **Área:** motor, docs

## Qué se hizo

- **`computeMetrics`** en `backend/internal/engine/metrics.go`: calcula `LoadPlan.Metrics` desde el plan final
  (colocadas, no colocadas como suma de cantidades, sobredimensionadas, peso y volumen cargados). `Optimize` la llama
  como último paso.
- **`fraction(part, whole)`**: las dos ocupaciones son fracciones, no porcentajes, como pide el contrato.
  `volumeUtilization` divide entre el volumen nominal de los tramos (puede pasar de 1 con carga sobredimensionada) y
  `weightUtilization` entre `maxPayloadKg`. Si el denominador no es positivo regresa 0, para no producir `NaN` ni
  `+Inf`, que `encoding/json` no puede escribir.
- **Pruebas** (`metrics_test.go`): los 27 ejemplos de salida del contrato; CS-001 contra la cuenta a mano (20
  colocadas, 1 no colocada, 10 000 kg, 33 221 059 200 mm³, volumen ≈ 0,99958, peso ≈ 0,35549); una prueba de tabla con el
  ejemplo de §7, el peso que se acaba antes que el espacio, nada colocado y carga que rebasa; y `fraction` con
  denominadores 0 y negativos. La prueba de los 36 fixtures ahora revisa también las métricas, con una cuenta
  independiente de volumen y de peso.
- **Guía de Go:** sección 2.1 del capítulo 02 (fracciones): división entera que trunca, `float64` exacto hasta 2⁵³,
  dividir entre 0 con enteros y con `float64`, `json.Marshal` ante `NaN` e `Inf`, y cuándo comparar con tolerancia.
  Fila nueva en la tabla de la introducción.
- `doc.go` y `puntos-extremos.md` dejan de decir que faltan las métricas.

## Decisiones

- Las métricas se calculan desde el plan y no desde las sumas del algoritmo, para que la misma función sirva con los
  ejemplos del contrato y no dependa de cómo se armó el plan.
- Un denominador no positivo da 0 y no un error: `Validate` ya lo impide y la función no debe depender de eso.

## Verificación

- `gofmt -l backend` sin archivos, `go vet ./backend/...` y `go test ./backend/...` sin errores; `mdbook build docs` sin
  avisos.
- Todas las afirmaciones de Go de la sección 2.1 se comprobaron con programas aparte.
- Comprobación de mutación: con el denominador del volumen cambiado en 1 %, fallan 29 de los 36 fixtures.
- `/revisar` dio 6 hallazgos (volumen sin revisar en los fixtures, regla de `==` demasiado estricta, división entre
  0 con constante, cota del volumen, nombre de una prueba, motivo de las no colocadas); se corrigieron todos.
- «Terminada cuando»: las métricas coinciden con el cálculo a mano en CS-001. Cumplido.

## Pendientes

Ninguno nuevo. Siguen P-030, P-033 (1.4.4) y P-034 (1.5.1).
