// El paquete "main" es especial: es el punto de entrada de un programa ejecutable.
// Todo lo que está en cmd/<nombre>/ produce un binario con ese nombre (aquí, "api").
package main

import (
	"context"   // para avisar a las tareas en curso que deben terminar
	"errors"    // para comparar errores
	"log/slog"  // logs estructurados de la librería estándar
	"net/http"  // servidor HTTP
	"os"        // variables de entorno y salida del programa
	"os/signal" // capturar Ctrl+C y la señal de apagado de Docker
	"syscall"   // nombres de señales del sistema (SIGTERM)
	"time"      // tiempos de espera

	"github.com/bayalad7/cargo-3d/backend/internal/httpapi"
)

// main es la primera función que se ejecuta.
func main() {
	// Logger que escribe JSON: fácil de leer para Docker y servicios de logs.
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))

	// La configuración viene de variables de entorno (config.go). os.Getenv se
	// pasa sin paréntesis: es la función, no su resultado.
	cfg, err := loadConfig(os.Getenv)
	if err != nil {
		logger.Error("configuración inválida", "error", err)
		os.Exit(1)
	}

	if err := checkPortFree(cfg.port); err != nil {
		logger.Error("no se puede usar el puerto", "error", err)
		os.Exit(1)
	}

	srv := newServer(cfg, logger)

	// "go" lanza la función en una goroutine: una tarea ligera que corre en paralelo.
	// Así el servidor atiende peticiones mientras main espera la señal de apagado.
	go func() {
		logger.Info("servidor iniciado", "port", cfg.port,
			"maxBodyBytes", cfg.api.MaxBodyBytes, "maxUnits", cfg.api.MaxUnits, "optimizeTimeout", cfg.api.OptimizeTimeout.String(),
			"maxConcurrent", cfg.api.MaxConcurrent)
		// ListenAndServe bloquea hasta que el servidor se detiene.
		// ErrServerClosed es normal al apagar; cualquier otro error es grave.
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			logger.Error("el servidor falló", "error", err)
			os.Exit(1)
		}
	}()

	// Esperamos Ctrl+C (SIGINT) o la orden de apagado de Docker (SIGTERM).
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	// defer ejecuta stop() cuando main termina, ya sea con return o por un
	// panic. Ojo: os.Exit (arriba) termina el programa SIN correr los defer.
	defer stop()
	// <-ctx.Done() se queda esperando hasta que llegue una de esas señales.
	<-ctx.Done()

	// Apagado ordenado: se espera a las peticiones en curso, lo que puede durar
	// la espera de un lugar, un cálculo y un margen para responder.
	logger.Info("apagando el servidor")
	shutdownCtx, cancel := context.WithTimeout(context.Background(), httpapi.QueueWait+cfg.api.OptimizeTimeout+5*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		logger.Error("apagado forzado", "error", err)
	}
}

// networkTimeout es cuánto se espera a que un cliente mande su petición o
// reciba la respuesta completa.
const networkTimeout = 30 * time.Second

// newServer arma el servidor HTTP con sus tiempos límite. Sin ellos, un cliente
// lento podría dejar conexiones abiertas para siempre.
func newServer(cfg config, logger *slog.Logger) *http.Server {
	return &http.Server{
		Addr:    ":" + cfg.port,
		Handler: httpapi.NewRouter(cfg.api, logger),

		// Leer los encabezados, y leer la petición completa.
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       networkTimeout,
		// WriteTimeout corre desde que se leyeron los encabezados, no desde que
		// se empieza a escribir: tiene que alcanzar para leer el cuerpo, esperar
		// un lugar, calcular y mandar la respuesta. Si fuera menor, el 504 nunca
		// llegaría.
		WriteTimeout: networkTimeout + httpapi.QueueWait + cfg.api.OptimizeTimeout + networkTimeout,
		// Una conexión abierta que no pide nada se cierra.
		IdleTimeout: 2 * time.Minute,
	}
}
