package main

import (
	"fmt"     // armar mensajes de error
	"runtime" // cuántos núcleos hay
	"strconv" // convertir texto a número
	"time"    // leer duraciones

	"github.com/bayalad7/cargo-3d/backend/internal/httpapi"
)

// config es la configuración del servidor, leída de variables de entorno.
type config struct {
	port string
	api  httpapi.Config
}

// loadConfig lee la configuración. Una variable vacía o que no existe usa su
// valor por omisión; una con un valor inválido es un error, y el servidor no
// arranca.
//
// # Por qué así
//
// Con "API_MAX_UNITS=2,000", seguir con el valor por omisión escondería el
// error de escritura; es mejor enterarse al arrancar.
//
// getenv es os.Getenv en el programa. Recibirla como parámetro deja que las
// pruebas den sus propios valores sin tocar el entorno de verdad.
func loadConfig(getenv func(string) string) (config, error) {
	cfg := config{
		port: "8090",
		// Los valores por omisión del ADR-0029.
		api: httpapi.Config{
			MaxBodyBytes:    1 << 20, // 1 MiB
			MaxUnits:        2000,
			OptimizeTimeout: 10 * time.Second,
			// Un cálculo por núcleo. Go: GOMAXPROCS(0) no cambia nada, solo dice
			// cuántos núcleos usa el programa; en un contenedor de Linux toma en
			// cuenta el límite de CPU que le pusieron.
			MaxConcurrent: int64(runtime.GOMAXPROCS(0)),
		},
	}
	if port := getenv("PORT"); port != "" {
		cfg.port = port
	}

	if err := readPositiveInt(getenv, "API_MAX_BODY_BYTES", &cfg.api.MaxBodyBytes); err != nil {
		return config{}, err
	}
	if err := readPositiveInt(getenv, "API_MAX_UNITS", &cfg.api.MaxUnits); err != nil {
		return config{}, err
	}

	if err := readPositiveInt(getenv, "API_MAX_CONCURRENT", &cfg.api.MaxConcurrent); err != nil {
		return config{}, err
	}

	if text := getenv("API_OPTIMIZE_TIMEOUT"); text != "" {
		// Go: ParseDuration pide la unidad: "10s", "1m30s", "500ms".
		timeout, err := time.ParseDuration(text)
		if err != nil || timeout <= 0 {
			return config{}, fmt.Errorf("API_OPTIMIZE_TIMEOUT es %q y debe ser una duración mayor que cero, por ejemplo 10s", text)
		}
		cfg.api.OptimizeTimeout = timeout
	}
	return cfg, nil
}

// readPositiveInt guarda en target el entero de la variable name. Si la
// variable está vacía, no cambia target.
func readPositiveInt(getenv func(string) string, name string, target *int64) error {
	text := getenv(name)
	if text == "" {
		return nil
	}
	// Base 10 y 64 bits: un número más grande es error, no da la vuelta.
	value, err := strconv.ParseInt(text, 10, 64)
	if err != nil || value < 1 {
		return fmt.Errorf("%s es %q y debe ser un entero mayor que cero", name, text)
	}
	*target = value
	return nil
}
