// Package httpapi expone el backend por HTTP: rutas, validación de peticiones y
// respuestas JSON. Es la capa "API" del contrato contracts/openapi.yaml.
package httpapi

import (
	"context"       // límite de tiempo del cálculo
	"log/slog"      // logs estructurados
	"net/http"      // servidor HTTP de la librería estándar
	"runtime/debug" // la traza de un panic
	"time"          // duraciones

	"github.com/bayalad7/cargo-3d/backend/internal/engine"
)

// Config son los topes de la API. Los valores salen de variables de entorno
// (backend/cmd/api/config.go) y todos deben ser mayores que cero: un
// Config{} vacío rechazaría todo.
type Config struct {
	MaxBodyBytes    int64         // tamaño máximo del cuerpo de una petición
	MaxUnits        int64         // unidades máximas de una carga (suma de quantity)
	OptimizeTimeout time.Duration // tiempo máximo para calcular un plan
	MaxConcurrent   int64         // planes que se calculan a la vez
}

// server guarda lo que comparten los handlers.
//
// Se crea una vez, con newServer, y sus campos no se cambian. Hace falta: el
// servidor atiende cada conexión en su propia goroutine, así que dos peticiones
// pueden usarlo a la vez. El canal slots sí cambia por dentro, pero un canal
// está hecho para usarse desde varias goroutines.
type server struct {
	cfg    Config
	logger *slog.Logger

	// optimize es engine.Optimize. Es un campo para que una prueba ponga otra
	// función y provoque una falla del motor, que con el de verdad no ocurre.
	optimize func(context.Context, engine.EngineInput) (engine.LoadPlan, error)

	// slots son los lugares para calcular; ver acquireSlot en slots.go.
	slots chan struct{}
}

// newServer arma el server con sus lugares para calcular. optimize es
// engine.Optimize en el programa; las pruebas dan otra función.
func newServer(cfg Config, logger *slog.Logger, optimize func(context.Context, engine.EngineInput) (engine.LoadPlan, error)) *server {
	return &server{
		cfg:      cfg,
		logger:   logger,
		optimize: optimize,
		// Go: el segundo número es la CAPACIDAD del canal, cuántos valores guarda
		// sin que nadie los reciba. Sin make, el canal sería nil, y mandar algo a
		// un canal nil espera para siempre.
		slots: make(chan struct{}, cfg.MaxConcurrent),
	}
}

// NewRouter crea el enrutador con todas las rutas de la API. cfg son los topes y
// logger, a dónde van los errores que no se muestran al cliente.
//
// # Por qué así
//
// Desde Go 1.22, el enrutador de la librería estándar (http.ServeMux) entiende
// métodos y parámetros ("GET /health", "GET /plans/{id}"), así que no
// necesitamos un framework. Ver docs/src/adr/0006-api-con-libreria-estandar.md.
func NewRouter(cfg Config, logger *slog.Logger) *http.ServeMux {
	return newServer(cfg, logger, engine.Optimize).routes()
}

// routes registra cada ruta con su handler.
func (s *server) routes() *http.ServeMux {
	// := declara una variable e infiere su tipo (aquí, *http.ServeMux).
	// El * significa "puntero": una referencia al enrutador, no una copia.
	mux := http.NewServeMux()

	// Registramos la ruta. handleHealth es una función que pasamos como valor.
	mux.HandleFunc("GET /health", handleHealth)
	mux.HandleFunc("POST /plans/optimize", s.recoverPanics(s.handleOptimize))

	return mux
}

// recoverPanics envuelve un handler para que un panic termine en un 500 con la
// forma común de error y en el log.
//
// # Por qué así
//
// El motor no usa panic, pero un error de programación (un índice fuera de
// rango, por ejemplo) lo provoca. Sin esto, net/http evita que se caiga el
// servidor, pero corta la conexión: el cliente no recibe nada y el detalle no
// llega al log en JSON.
//
// # Nota de aprendizaje: panic y recover
//
// Un panic interrumpe la función y va saliendo de las que la llamaron; en el
// camino corren sus defer. recover, llamado dentro de una función diferida,
// detiene esa salida y regresa el valor del panic, o nil si no hubo. Solo sirve
// en la MISMA goroutine: un panic en otra tumba el programa.
//
// recover no es para errores normales: esos se regresan (capítulo 04).
func (s *server) recoverPanics(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			cause := recover()
			if cause == nil {
				return
			}
			// debug.Stack da la traza: en qué línea fue y quién la llamó.
			s.logger.ErrorContext(r.Context(), "panic al atender la petición", "path", r.URL.Path, "panic", cause, "stack", string(debug.Stack()))
			s.writeError(w, r, http.StatusInternalServerError, codeInternalError, "No se pudo calcular el plan")
		}()
		next(w, r)
	}
}
