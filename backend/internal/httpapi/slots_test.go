package httpapi

import (
	"context"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"github.com/bayalad7/cargo-3d/backend/internal/engine"
)

// Go: synctest.Test corre la prueba en una "burbuja" con un reloj propio. El
// tiempo ahí solo avanza cuando todas sus goroutines están esperando, y avanza
// de golpe: los 2 segundos de QueueWait no tardan nada y siempre dan lo mismo.
// synctest.Wait espera a que las demás goroutines queden detenidas.

// slowServer crea una API con un solo lugar para calcular, cuyo motor tarda
// duration. Si se cancela antes, regresa el error del contexto, como el de verdad.
func slowServer(duration time.Duration) http.Handler {
	cfg := testConfig()
	cfg.MaxConcurrent = 1
	return newServer(cfg, slog.New(slog.DiscardHandler), func(ctx context.Context, _ engine.EngineInput) (engine.LoadPlan, error) {
		select {
		case <-time.After(duration):
			return engine.LoadPlan{}, nil
		case <-ctx.Done():
			return engine.LoadPlan{}, ctx.Err()
		}
	}).routes()
}

// TestOptimizeWaitsForASlotBeforeAnsweringBusy: con el único lugar ocupado, la
// segunda petición espera; si se libera a tiempo recibe su plan y si no, 503.
func TestOptimizeWaitsForASlotBeforeAnsweringBusy(t *testing.T) {
	tests := []struct {
		name     string
		duration time.Duration // cuánto tarda cada cálculo
		status   int           // de la segunda petición
		elapsed  time.Duration // cuándo se le responde
	}{
		{name: "se libera a tiempo", duration: QueueWait - time.Millisecond, status: http.StatusOK, elapsed: 2 * (QueueWait - time.Millisecond)},
		{name: "no se libera", duration: QueueWait + time.Millisecond, status: http.StatusServiceUnavailable, elapsed: QueueWait},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				api := slowServer(tt.duration)
				first := make(chan int) // el estado de la primera respuesta
				go func() { first <- post(t, api, cargo(1)).Code }()
				synctest.Wait() // la primera ya tiene el lugar

				start := time.Now()
				rec := post(t, api, cargo(1))
				if rec.Code != tt.status || time.Since(start) != tt.elapsed {
					t.Errorf("código %d a los %v, quería %d a los %v", rec.Code, time.Since(start), tt.status, tt.elapsed)
				}
				if tt.status == http.StatusServiceUnavailable {
					if got := decodeBody[ErrorResponse](t, rec); got.Code != "SERVER_BUSY" || got.Message == "" {
						t.Errorf("respuesta = %+v, quería SERVER_BUSY", got)
					}
				}
				if got := <-first; got != http.StatusOK {
					t.Errorf("la primera petición recibió %d, quería 200", got)
				}
			})
		})
	}
}

// TestOptimizeCalculatesUpToMaxConcurrentAtOnce: con tope de 3, tres peticiones
// calculan al mismo tiempo y la cuarta no encuentra lugar.
func TestOptimizeCalculatesUpToMaxConcurrentAtOnce(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		cfg := testConfig()
		cfg.MaxConcurrent = 3
		started := make(chan struct{}, 4) // un valor por cada cálculo que empezó
		finish := make(chan struct{})     // al cerrarlo terminan todos
		api := newServer(cfg, slog.New(slog.DiscardHandler), func(context.Context, engine.EngineInput) (engine.LoadPlan, error) {
			started <- struct{}{}
			<-finish
			return engine.LoadPlan{}, nil
		}).routes()

		codes := make(chan int, 3)
		for range 3 {
			go func() { codes <- post(t, api, cargo(1)).Code }()
		}
		synctest.Wait()
		// Go: len de un canal dice cuántos valores tiene guardados.
		if got := len(started); got != 3 {
			t.Errorf("calculan %d a la vez, quería 3", got)
		}
		if rec := post(t, api, cargo(1)); rec.Code != http.StatusServiceUnavailable {
			t.Errorf("la cuarta recibió %d, quería 503", rec.Code)
		}

		close(finish)
		for range 3 {
			if got := <-codes; got != http.StatusOK {
				t.Errorf("una de las tres recibió %d, quería 200", got)
			}
		}
	})
}

// TestWaitingForASlotDoesNotShortenTheCalculation: el tiempo de cálculo empieza
// al tener el lugar, no al llegar la petición.
func TestWaitingForASlotDoesNotShortenTheCalculation(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		cfg := testConfig()
		cfg.MaxConcurrent = 1
		cfg.OptimizeTimeout = 1500 * time.Millisecond
		var left []time.Duration // cuánto le quedaba a cada cálculo al empezar
		api := newServer(cfg, slog.New(slog.DiscardHandler), func(ctx context.Context, _ engine.EngineInput) (engine.LoadPlan, error) {
			deadline, _ := ctx.Deadline()
			left = append(left, time.Until(deadline))
			time.Sleep(time.Second)
			return engine.LoadPlan{}, nil
		}).routes()

		first := make(chan int)
		go func() { first <- post(t, api, cargo(1)).Code }()
		synctest.Wait()
		second := post(t, api, cargo(1)).Code
		if got := <-first; got != http.StatusOK || second != http.StatusOK {
			t.Fatalf("códigos %d y %d, quería 200 y 200", got, second)
		}
		if left[0] != cfg.OptimizeTimeout || left[1] != cfg.OptimizeTimeout {
			t.Errorf("tiempo para calcular = %v, quería %v en los dos", left, cfg.OptimizeTimeout)
		}
	})
}

// TestOptimizeFreesTheSlot: pase lo que pase con un cálculo, el siguiente
// encuentra el lugar libre. Un lugar perdido no se recupera hasta reiniciar.
func TestOptimizeFreesTheSlot(t *testing.T) {
	tests := []struct {
		name     string
		optimize func(ctx context.Context) error
		status   int
	}{
		{name: "termina bien", optimize: func(context.Context) error { return nil }, status: http.StatusOK},
		{name: "el motor falla", optimize: func(context.Context) error { return engine.ErrPlanAccounting }, status: http.StatusInternalServerError},
		{name: "el motor hace panic", optimize: func(context.Context) error { panic("índice fuera de rango") }, status: http.StatusInternalServerError},
		{name: "se acaba el tiempo", optimize: func(ctx context.Context) error { <-ctx.Done(); return ctx.Err() }, status: http.StatusGatewayTimeout},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				cfg := testConfig()
				cfg.MaxConcurrent = 1
				api := newServer(cfg, slog.New(slog.DiscardHandler), func(ctx context.Context, _ engine.EngineInput) (engine.LoadPlan, error) {
					return engine.LoadPlan{}, tt.optimize(ctx)
				}).routes()
				// Con un lugar perdido, la segunda recibiría 503.
				for i := range 2 {
					if rec := post(t, api, cargo(1)); rec.Code != tt.status {
						t.Errorf("petición %d: código %d, quería %d", i+1, rec.Code, tt.status)
					}
				}
			})
		})
	}
}

// TestOptimizeStopsWaitingWhenTheClientLeaves: quien se va mientras espera deja
// la fila en ese momento, sin respuesta y sin llegar a calcular.
func TestOptimizeStopsWaitingWhenTheClientLeaves(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		api := slowServer(10 * time.Second)
		first := make(chan int)
		go func() { first <- post(t, api, cargo(1)).Code }()
		synctest.Wait()

		ctx, cancel := context.WithTimeout(t.Context(), time.Minute)
		defer cancel()
		time.AfterFunc(time.Second, cancel) // el cliente se va al segundo
		start := time.Now()
		rec := httptest.NewRecorder()
		api.ServeHTTP(rec, httptest.NewRequestWithContext(ctx, http.MethodPost, "/plans/optimize", strings.NewReader(cargo(1))))

		if waited := time.Since(start); waited != time.Second || rec.Body.Len() != 0 {
			t.Errorf("siguió %v y respondió %q; quería 1s y nada", waited, rec.Body)
		}
		if got := <-first; got != http.StatusOK {
			t.Errorf("la primera petición recibió %d, quería 200", got)
		}
	})
}

// TestRejectedInputDoesNotNeedASlot: un error de captura se contesta aunque el
// servidor esté ocupado, porque no hay nada que calcular.
func TestRejectedInputDoesNotNeedASlot(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		api := slowServer(10 * time.Second)
		first := make(chan int)
		go func() { first <- post(t, api, cargo(1)).Code }()
		synctest.Wait()
		if rec := post(t, api, cargo(0)); rec.Code != http.StatusBadRequest {
			t.Errorf("código %d, quería 400", rec.Code)
		}
		<-first
	})
}
