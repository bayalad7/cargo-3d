package main

import (
	"log/slog"
	"runtime"
	"strings"
	"testing"
	"time"

	"github.com/bayalad7/cargo-3d/backend/internal/httpapi"
)

// TestLoadConfig revisa los valores por omisión, los que vienen del entorno y
// que un valor inválido sea un error que nombre la variable.
func TestLoadConfig(t *testing.T) {
	defaults := httpapi.Config{MaxBodyBytes: 1048576, MaxUnits: 2000, OptimizeTimeout: 10 * time.Second, MaxConcurrent: int64(runtime.GOMAXPROCS(0))}
	tests := []struct {
		name    string
		env     map[string]string
		want    config
		wantErr string // variable que debe nombrar el error
	}{
		{name: "sin variables", want: config{port: "8090", api: defaults}},
		{name: "vacías, como en docker-compose", env: map[string]string{"PORT": "", "API_MAX_UNITS": "", "API_OPTIMIZE_TIMEOUT": ""}, want: config{port: "8090", api: defaults}},
		{
			name: "todas",
			env:  map[string]string{"PORT": "9000", "API_MAX_BODY_BYTES": "500", "API_MAX_UNITS": "7", "API_OPTIMIZE_TIMEOUT": "1m30s", "API_MAX_CONCURRENT": "3"},
			want: config{port: "9000", api: httpapi.Config{MaxBodyBytes: 500, MaxUnits: 7, OptimizeTimeout: 90 * time.Second, MaxConcurrent: 3}},
		},
		{name: "con separador de miles", env: map[string]string{"API_MAX_UNITS": "2,000"}, wantErr: "API_MAX_UNITS"},
		{name: "en cero", env: map[string]string{"API_MAX_BODY_BYTES": "0"}, wantErr: "API_MAX_BODY_BYTES"},
		{name: "más grande que int64", env: map[string]string{"API_MAX_BODY_BYTES": "99999999999999999999"}, wantErr: "API_MAX_BODY_BYTES"},
		{name: "ningún cálculo a la vez", env: map[string]string{"API_MAX_CONCURRENT": "0"}, wantErr: "API_MAX_CONCURRENT"},
		{name: "tiempo sin unidad", env: map[string]string{"API_OPTIMIZE_TIMEOUT": "10"}, wantErr: "API_OPTIMIZE_TIMEOUT"},
		{name: "tiempo negativo", env: map[string]string{"API_OPTIMIZE_TIMEOUT": "-5s"}, wantErr: "API_OPTIMIZE_TIMEOUT"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			// Leer de un mapa nil es válido: da "", como una variable que falta.
			got, err := loadConfig(func(name string) string { return tt.env[name] })
			if tt.wantErr != "" {
				if err == nil || !strings.Contains(err.Error(), tt.wantErr) {
					t.Fatalf("error = %v; quería uno que nombre %s", err, tt.wantErr)
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			if got != tt.want {
				t.Errorf("config = %+v, quería %+v", got, tt.want)
			}
		})
	}
}

// TestServerWaitsLongerThanTheCalculation: si WriteTimeout fuera menor que el
// tiempo de esperar un lugar y calcular, la conexión se cerraría y el 504 nunca
// llegaría.
func TestServerWaitsLongerThanTheCalculation(t *testing.T) {
	cfg := config{port: "0", api: httpapi.Config{MaxBodyBytes: 1, MaxUnits: 1, OptimizeTimeout: 5 * time.Minute}}
	srv := newServer(cfg, slog.New(slog.DiscardHandler))
	if srv.WriteTimeout <= srv.ReadTimeout+httpapi.QueueWait+cfg.api.OptimizeTimeout {
		t.Errorf("WriteTimeout = %v no alcanza para leer (%v), esperar un lugar (%v) y calcular (%v)", srv.WriteTimeout, srv.ReadTimeout, httpapi.QueueWait, cfg.api.OptimizeTimeout)
	}
}
