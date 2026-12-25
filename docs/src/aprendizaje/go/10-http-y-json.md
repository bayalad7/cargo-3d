# 10 — HTTP con la librería estándar y JSON

Este capítulo sigue una petición a `POST /plans/optimize` de principio a fin, con el código de la sesión 1.5.2 en
`backend/internal/httpapi/` y `backend/cmd/api/`. No hay ningún framework: todo es de la librería estándar
([ADR-0006](../../adr/0006-api-con-libreria-estandar.md)). Lo que se afirma se probó con Go 1.27 con programas aparte
antes de escribirlo.

## 1. El viaje de una petición

```text
cliente ──► http.Server ──► ServeMux ──► recoverPanics ──► handleOptimize ──► engine.Optimize
            tiempos          ¿qué ruta?   ¿hubo panic?     lee, revisa,        calcula
            límite                                         responde
cliente ◄──────────────── estado + encabezados + JSON ◄─────────┘
```

| Pieza | Dónde | Qué hace |
|---|---|---|
| `http.Server` | `newServer` en `main.go` | Acepta conexiones y corta las que tardan demasiado |
| `http.ServeMux` | `routes` en `router.go` | Elige el handler según el método y la ruta |
| Handler | `handleOptimize` en `optimize.go` | Traduce entre HTTP y el motor |
| Motor | `engine.Optimize` | Calcula; no sabe que existe HTTP |

**Cada conexión se atiende en su propia goroutine.** Tú no la creas: lo hace `net/http`. Las peticiones que llegan una
tras otra por la misma conexión comparten goroutine; las de dos clientes corren al mismo tiempo. La consecuencia es que
dos peticiones pueden usar el mismo `server` a la vez, y por eso sus campos solo se leen, nunca se cambian después de crearlo. La
excepción es un canal, hecho para compartirse: está en la sección 9. El resto de la concurrencia es el capítulo 09.

## 2. El enrutador

```go
mux := http.NewServeMux() // router.go
mux.HandleFunc("GET /health", handleHealth)
mux.HandleFunc("POST /plans/optimize", s.recoverPanics(s.handleOptimize))
```

El patrón lleva el método y la ruta. Lo que no coincide lo contesta el enrutador solo:

| Petición | Respuesta |
|---|---|
| `GET /nada` | 404: ningún patrón tiene esa ruta |
| `DELETE /health` | 405, con el encabezado `Allow: GET, HEAD`: la ruta existe, con otro método |
| `HEAD /health` | 200 sin cuerpo: un patrón con `GET` también acepta `HEAD` |
| `POST /plans/optimize/` | 404: la diagonal del final hace otra ruta |

En la fase 2 habrá rutas con partes que cambian. `"GET /plans/{id}"` acepta `/plans/7`, y el handler lee el `7` con
`r.PathValue("id")`. Si dos patrones aceptan la misma ruta y ninguno es más específico, registrarlos detiene el programa
**al arrancar**: el error no espera a la primera petición.

## 3. Handlers

```go
func handleHealth(w http.ResponseWriter, _ *http.Request) // health.go
```

- **`w`** es donde se escribe la respuesta. Es una interfaz con tres métodos: `Header`, `WriteHeader` y `Write`.
- **`r`** es la petición: método, ruta, encabezados, cuerpo (`r.Body`) y contexto (`r.Context()`).

Un handler no regresa nada. Responde **escribiendo en `w`**.

### `HandlerFunc`: una función que cumple una interfaz

El enrutador trabaja con la interfaz `http.Handler`, que pide un método `ServeHTTP`. Una función suelta no tiene métodos;
`http.HandlerFunc` es un tipo función que sí lo tiene, y ese método solo la llama. Es el truco de `OrderFunc` del
[capítulo 07](07-interfaces.md), §3. `HandleFunc` hace la conversión por ti.

### Un handler con datos: un método

`handleOptimize` necesita los topes y el log. En lugar de variables globales, es un método de `server`:

```go
type server struct { // router.go
	cfg      Config
	logger   *slog.Logger
	optimize func(context.Context, engine.EngineInput) (engine.LoadPlan, error)
	slots    chan struct{} // sección 9
}

func (s *server) handleOptimize(w http.ResponseWriter, r *http.Request) { … }
```

`s.handleOptimize`, sin paréntesis, es un valor método: una función que ya trae a `s` adentro
([capítulo 05b](05b-funciones-como-valores.md), §5). Cada prueba crea su propio `server` con otros topes, o con una
función `optimize` que falla a propósito.

### Olvidar el `return`

```go
in, err := engine.DecodeInput(…)
if err != nil {
	s.writeInputError(w, r, err)
	return // sin esto, el handler sigue
}
```

Responder un error **no termina la función**. Sin el `return`, el handler seguiría con una entrada vacía, el motor la
rechazaría y se escribiría un segundo error pegado al primero. El estado seguiría siendo 400, así que el error es fácil
de pasar por alto: al quitar esa línea, de todas las pruebas de `httpapi` solo falla
`TestErrorsAreExactlyTheContractJSON`, la que compara el cuerpo completo.

## 4. Leer JSON que llega de fuera

```go
in, err := engine.DecodeInput(http.MaxBytesReader(w, r.Body, s.cfg.MaxBodyBytes)) // optimize.go
```

`r.Body` es un `io.Reader`. `MaxBytesReader` lo envuelve en otro que se detiene al pasar del tope, con un error de tipo
`*http.MaxBytesError`. `DecodeInput` recibe un `io.Reader` cualquiera y no se entera de nada de esto: así el motor lee lo
que manda la API sin importar HTTP.

Las revisiones van **de lo más barato a lo más caro**: tamaño, forma del JSON, número de unidades y, al final, el
cálculo. Una petición que se va a rechazar no debe costar memoria ni tiempo.

Qué deja pasar `encoding/json` y cómo lo evita `DecodeInput` está en el [capítulo 04](04-errores-como-valores.md), §8.
Una trampa más, si algún día lees JSON sin un tipo definido:

```go
var a any
json.Unmarshal([]byte("9007199254740993"), &a) // a es float64(9007199254740992)

var i int64
json.Unmarshal([]byte("9007199254740993"), &i) // i es 9007199254740993
```

En un `any`, `json.Unmarshal` convierte todo número en `float64`, que no guarda exacto cualquier entero grande. El último
dígito cambió y no hubo error. Si hace falta leer sin un tipo, `Decoder.UseNumber` conserva el número como texto
(`json.Number`).

## 5. Escribir JSON

### De struct a JSON

| En Go | En JSON |
|---|---|
| Campo con etiqueta: `` Code string `json:"code"` `` | `"code"` |
| Campo que empieza en minúscula | No sale: `encoding/json` no lo ve |
| Struct embebido, sin nombre de campo | Sus campos salen al mismo nivel |
| Slice `nil` | `null` |
| Slice vacío, `[]T{}` | `[]` |

`InvalidInputResponse` usa el struct embebido para que el 400 tenga los campos de todos los errores y dos más:

```go
type InvalidInputResponse struct { // errors.go
	ErrorResponse // code y message, al mismo nivel
	ProblemCount  int            `json:"problemCount"`
	Problems      []InputProblem `json:"problems"`
}
// {"code":…,"message":…,"problemCount":…,"problems":[…]}
```

**`null` y `[]` no son lo mismo** para quien recibe: el contrato dice que `placements` es una lista, y un `null` rompería
a la web al recorrerla. Por eso `NewLoadPlan` crea sus listas vacías y no `nil`.

### Encabezados, estado y cuerpo: en ese orden

```go
data, err := json.Marshal(body) // errors.go, writeJSON
// … si falla, responde 500
w.Header().Set("Content-Type", "application/json") // 1. encabezados
w.WriteHeader(status)                              // 2. estado
w.Write(data)                                      // 3. cuerpo
```

Así viaja una respuesta por la red, y lo enviado no se corrige. Lo que pasa si se cambia el orden:

| Error | Qué recibe el cliente |
|---|---|
| `Header().Set` después de `WriteHeader` | El encabezado se ignora, sin aviso: llega `text/plain` |
| `Write` sin `WriteHeader` | Un 200: el primer `Write` manda ese estado |
| `WriteHeader` después de `Write` | El estado anterior. En el log sale `http: superfluous response.WriteHeader call` |
| No escribir nada | Un 200 vacío |

Por eso `writeJSON` convierte **antes** de mandar el estado: si la conversión falla, todavía puede responder 500. Con
`json.NewEncoder(w).Encode(body)` después de `WriteHeader(200)`, el cliente recibiría un 200 con el texto de un error.

## 6. Códigos de estado

El código le dice al cliente de quién es el problema: 4xx, de la petición; 5xx, del servidor.

| Código | Constante en Go | Cuándo |
|---|---|---|
| 200 | `http.StatusOK` | Hay plan, aunque alguna pieza no quepa |
| 400 | `http.StatusBadRequest` | La entrada no cumple el contrato |
| 413 | `http.StatusRequestEntityTooLarge` | Demasiados bytes o demasiadas unidades |
| 500 | `http.StatusInternalServerError` | Falló el motor |
| 503 | `http.StatusServiceUnavailable` | No se liberó un lugar para calcular; la misma petición puede servir después |
| 504 | `http.StatusGatewayTimeout` | El cálculo pasó del tiempo máximo |

El motor no conoce estos números: regresa errores de Go. Traducirlos es trabajo del handler, y ahí sirven `errors.Is` y
`errors.As`:

```go
plan, err := s.calculate(r.Context(), in)
switch {
case err == nil:
	s.writeJSON(w, r, http.StatusOK, plan)
case errors.Is(err, errServerBusy):            // 503
case errors.Is(err, context.DeadlineExceeded): // 504
case errors.Is(err, context.Canceled):         // el cliente se fue: nada que responder
default:                                       // 500
}
```

**El detalle de un 500 va al log, no a la respuesta.** A quien usa la API no le sirve, y puede mostrar cosas internas.

## 7. Envolver un handler: `panic` y `recover`

`recoverPanics` recibe un handler y regresa otro que hace lo mismo con una protección alrededor:

```go
func (s *server) recoverPanics(next http.HandlerFunc) http.HandlerFunc { // router.go
	return func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			cause := recover()
			if cause == nil {
				return
			}
			// … al log, con la traza, y responde 500
		}()
		next(w, r)
	}
}
```

Un `panic` interrumpe la función y va saliendo de las que la llamaron, corriendo sus `defer`. `recover` lo detiene, pero
solo si se llama **directamente** dentro de la función diferida:

| Cómo se escribe | ¿Lo detiene? |
|---|---|
| `defer func() { recover() }()` | Sí |
| `defer helper()`, y `helper` llama a `recover` | Sí: `helper` es la función diferida |
| `defer func() { helper() }()` | **No:** `helper` ya no es la diferida |
| `recover()` sin `defer` | No: corre antes del `panic` |

Tampoco detiene un `panic` de **otra** goroutine: ese termina el programa completo. Y no reemplaza a los errores: un dato
malo se regresa como `error`; `recover` queda para el error de programación que nadie previó.

## 8. `context`: hasta cuándo seguir

```go
ctx, cancel := context.WithTimeout(ctx, s.cfg.OptimizeTimeout) // slots.go, calculate; ctx es r.Context()
defer cancel()
return s.optimize(ctx, in)
```

Un `context.Context` lleva la orden de «ya no sigas» de quien pide el trabajo a quien lo hace.

- **Se arma en cadena.** `r.Context()` se cancela cuando el cliente se desconecta (ver abajo la condición).
  `WithTimeout` crea un hijo que se cancela con eso **o** al acabarse el tiempo, lo que pase primero. Un hijo de
  `WithTimeout` o `WithCancel` nunca dura más que su padre, aunque pida más tiempo. La excepción se pide a propósito: `context.WithoutCancel`.
- **`defer cancel()` siempre.** Libera el temporizador si el trabajo termina antes. Si se descarta con `_`, `go vet` avisa:
  `the cancel function returned by context.WithTimeout should be called, not discarded, to avoid a context leak`.
- **No detiene nada por sí mismo.** Un ciclo que no pregunta sigue aunque el tiempo ya se haya acabado. Por eso el motor
  revisa antes de cada unidad:

```go
for _, u := range units { // optimize.go, runPass
	if err := ctx.Err(); err != nil {
		return nil, fmt.Errorf("el cálculo se detuvo: %w", err)
	}
	p.pack(…)
}
```

`ctx.Err()` dice por qué se canceló: `context.DeadlineExceeded` si fue el tiempo, `context.Canceled` si alguien canceló.
Como `%w` conserva la causa, el handler distingue el 504 de un cliente que se fue.

**La condición:** el servidor solo se entera de que el cliente se fue si el handler **ya leyó el cuerpo completo**. En una
prueba, un handler que no lo leyó siguió hasta el final sin enterarse. `handleOptimize` lo lee antes de calcular, así que
aquí se cumple; tenlo presente en un handler nuevo que reciba datos y no los lea.

**La trampa:** usar `context.Background()` en lugar de `r.Context()`. Compila y responde bien, pero el motor sigue
calculando para un cliente que ya no está. `TestOptimizeStopsWhenTheClientLeaves` lo detecta: con ese cambio se queda
esperando para siempre.

## 9. Cuántos cálculos a la vez: un canal como semáforo

Cada conexión tiene su goroutine, y nada limita cuántas calculan al mismo tiempo. Con más cálculos que núcleos, todos van más
lento y pueden acabar en 504, también los que solos tardarían poco. Hace falta un tope.

Un **canal** pasa valores de una goroutine a otra. Con capacidad N guarda hasta N valores sin que nadie los reciba; mandar uno
más **espera**. Eso ya es un tope: apartar un lugar es mandar un valor, y liberarlo es recibir uno.

```go
slots: make(chan struct{}, cfg.MaxConcurrent) // router.go, newServer

func (s *server) acquireSlot(ctx context.Context) error { // slots.go
	select {
	case s.slots <- struct{}{}: // había lugar, o se liberó
		return nil
	case <-time.After(QueueWait): // pasaron 2 segundos
		return errServerBusy
	case <-ctx.Done(): // el cliente se fue
		return ctx.Err()
	}
}
```

- **`struct{}`** es un struct sin campos: no ocupa memoria. Aquí importa que haya un valor, no cuál.
- **`select`** espera varias operaciones de canales y sigue con la primera que se pueda hacer. Si se pueden varias, elige al
  azar, así que el orden en que se escriben no da prioridad.
- **`ctx.Done()`** es un canal que se cierra al cancelar. Por eso cabe en el `select`.

**El lugar se libera en un `defer`:**

```go
if err := s.acquireSlot(ctx); err != nil {
	return engine.LoadPlan{}, err
}
defer s.releaseSlot() // recibe un valor: <-s.slots
```

Sin el `defer`, un `panic` del motor saldría de la función sin liberarlo. `recoverPanics` respondería 500 y todo parecería
normal, pero el servidor tendría un lugar menos hasta reiniciarlo. `TestOptimizeFreesTheSlot` lo detecta.

**La trampa del canal `nil`:** un `server` creado sin `make` tiene `slots` en `nil`, y mandar algo a un canal `nil` espera para
siempre, sin error. Por eso todos, también las pruebas, lo crean con `newServer`.

## 10. Los tiempos del servidor

`http.Server` no pone límites por omisión: un cliente que manda un byte por minuto ocuparía la conexión para siempre.

| Campo | En el proyecto | Qué limita |
|---|---|---|
| `ReadHeaderTimeout` | 5 s | Recibir los encabezados |
| `ReadTimeout` | 30 s | Recibir la petición completa |
| `WriteTimeout` | 30 s + espera de un lugar + cálculo + 30 s | Desde que se leyeron los encabezados hasta terminar de responder |
| `IdleTimeout` | 2 min | Una conexión abierta que no pide nada |

`WriteTimeout` incluye el cálculo. Si fuera de 5 s y el cálculo tardara 10, el handler **no** se detendría a los
5: trabajaría los 10 s y el cliente, después de esperar todo ese tiempo, recibiría una conexión cerrada en lugar del 504.
Con una respuesta chica, `Write` ni siquiera da error. Este tiempo protege la conexión; lo que detiene el cálculo es el
`context`. Por eso `WriteTimeout` se calcula a partir de `QueueWait` y `OptimizeTimeout` y no es un número fijo.

**Al apagar,** `srv.Shutdown(ctx)` deja de aceptar conexiones y espera a las peticiones en curso, hasta que se acabe su
contexto. Es el mismo `context`, usado al revés: aquí limita cuánto se espera.

### Antes de abrir el puerto

`ListenAndServe` da error si el puerto está ocupado, pero no siempre se entera. La API escucha en todas las direcciones
(`":8090"`), y en macOS eso funciona aunque otro programa ya use `127.0.0.1:8090`. Los dos quedan encendidos y cada petición
llega a uno o a otro. `checkPortFree` (`port.go`) lo resuelve al revés: intenta **conectarse** con `net.DialTimeout`, y si
alguien contesta, la API no arranca.

## 11. Probar sin red

```go
rec := httptest.NewRecorder()
handler.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/plans/optimize", strings.NewReader(body)))
```

`NewRecorder` cumple `http.ResponseWriter` y guarda lo que el handler escribe. No hay puerto ni servidor, así que cada
prueba tarda milisegundos. Dos cuidados:

- **Los encabezados se leen de `rec.Result().Header`,** que es lo que recibiría el cliente. `rec.Header()` incluye también
  lo que se escribió tarde: al escribir este capítulo, las pruebas usaban `rec.Header()` y no notaban un `Content-Type`
  puesto después de `WriteHeader`.
- **Compara al menos una respuesta con su JSON escrito a mano.** Leerla con el mismo tipo que la escribió no detecta una
  etiqueta mal puesta: los dos lados se equivocan igual.

### Probar esperas sin esperar

`TestOptimizeWaitsForASlotBeforeAnsweringBusy` revisa una espera de 2 segundos y tarda milisegundos. `synctest.Test` corre la
prueba en una burbuja con su propio reloj, que solo avanza cuando todas las goroutines de adentro están esperando, y avanza de
golpe hasta lo siguiente que deba pasar. `synctest.Wait` espera a que las demás goroutines queden detenidas; aquí asegura que la primera
petición ya tiene el lugar antes de mandar la segunda. Con `time.Sleep` la prueba sería lenta y a veces fallaría.

## Dónde verlo en el código

| Idea | Lugar |
|---|---|
| Rutas y handler con datos | `server` y `routes` en `router.go` |
| Envolver un handler | `recoverPanics` en `router.go` |
| Leer con un tope | `handleOptimize` en `optimize.go` |
| De error de Go a código de estado | `handleOptimize` y `writeInputError` en `optimize.go` |
| Struct embebido en JSON | `InvalidInputResponse` en `errors.go` |
| Encabezados, estado y cuerpo | `writeJSON` en `errors.go` |
| Tope de cálculos a la vez | `slots.go` |
| Puerto ocupado | `checkPortFree` en `backend/cmd/api/port.go` |
| Revisar la cancelación | `runPass` en `backend/internal/engine/optimize.go` |
| Tiempos y apagado | `newServer` y `main` en `backend/cmd/api/main.go` |
| Pruebas sin red | `optimize_test.go` |
| Pruebas con reloj propio | `slots_test.go` |

## Para practicar

1. Levanta la API con `API_OPTIMIZE_TIMEOUT=1ms go run ./backend/cmd/api` y manda el ejemplo de
   [Levantar y detener servicios](../../desarrollo/entorno/servicios.md), sección «Topes de la API». ¿Responde 200 o
   504? Prueba después con `1ns`.
2. En `writeJSON`, cambia el orden de `Header().Set` y `WriteHeader`, y corre `go test ./backend/internal/httpapi`. Lee
   qué dice la prueba que falla y regrésalo.
3. En `routes`, quita `s.recoverPanics(…)` y deja solo `s.handleOptimize`. ¿Qué prueba falla y qué imprime? Regrésalo.
4. En `calculate`, quita `defer s.releaseSlot()`. ¿Qué pruebas fallan? ¿Qué código recibe la segunda petición? Regrésalo.
5. Responde sin ver el capítulo: ¿por qué el motor no regresa directamente un 400 o un 504?
