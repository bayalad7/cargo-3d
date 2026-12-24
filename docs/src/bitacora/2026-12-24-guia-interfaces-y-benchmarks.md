# 24 dic 2026 · Capítulos de interfaces y benchmarks

**Sesión:** 1.4.5 · **Área:** docs, motor

## Qué se hizo

- **Capítulo 07, interfaces:** `error`, `io.Reader`, `io.Writer` y `testing.TB` con el código del repo; las estrategias
  de orden como interfaz (ejemplo que no está en el motor); función o interfaz, y sus trampas.
- **Capítulo 08, parte 2, benchmarks:** `testing.B`, `b.Loop`, cómo correr, leer y comparar, las tres lecciones de la
  1.4.4 y la línea base. La parte 1 no se reescribió.
- **Índices:** los dos capítulos marcados como terminados en la introducción y enlazados en el sitio.
- **Revisión (`/revisar`):** sin hallazgos bloqueantes; uno importante y cuatro menores, todos corregidos. El
  importante: el capítulo 07 decía que a cualquier tipo con nombre se le pueden poner métodos, y no es así si por dentro
  es un puntero o una interfaz.
- El capítulo 05b y el comentario de `byVolume` todavía decían que la fase 1 solo ordena por volumen; corregidos.

## Decisiones

- La estrategia como interfaz queda solo en el capítulo: en el motor sería código que nadie usa. `unitOrder` sigue
  siendo un tipo función.

## Verificación

- `gofmt -l backend` sin salida; `go vet ./backend/...` y `go test ./backend/...` sin errores; `mdbook build docs`
  compila. No se corrieron las pruebas de TypeScript ni el banco: en el código solo cambió un comentario.
- Lo que los capítulos dicen de Go, con sus mensajes del compilador y sus `panic`, se comprobó con programas aparte.

## Pendientes

P-031 cerrado.
