# 24 dic 2026 · Capítulo de HTTP y JSON

**Sesión:** 1.5.4 · **Área:** docs, api

## Qué se hizo

- **Capítulo 10 de la guía de Go:** `POST /plans/optimize` de principio a fin, con enrutador, handlers, leer y escribir
  JSON, códigos de estado, `recoverPanics`, `context`, tiempos del servidor y pruebas sin red. Enlazado en el sitio y
  marcado como terminado.
- **Prueba corregida:** `decodeBody` leía `rec.Header()`, que incluye los encabezados escritos tarde; ahora lee
  `rec.Result().Header` y detecta un `Content-Type` puesto después del estado.
- **Comentarios corregidos** en `errors.go` y `router.go`, que decían cosas falsas de `net/http`.
- **Revisión (`/revisar`):** sin hallazgos bloqueantes; uno importante y tres menores, todos corregidos. El importante:
  decía que cada petición tiene su goroutine, y es cada conexión.

## Decisiones

- Ninguna nueva. El funcionamiento de la API no cambió.

## Verificación

- `gofmt -l backend` sin salida; `go vet ./backend/...` y `go test ./backend/...` sin errores; `mdbook build docs`
  compila. No se corrieron las pruebas de TypeScript: no cambió nada de eso.
- Lo que el capítulo dice de Go se comprobó con programas aparte, y se hicieron tres de sus ejercicios.

## Pendientes

Ninguno nuevo ni cerrado.
