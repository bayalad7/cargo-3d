package httpapi

import (
	"context" // saber si el cliente se fue
	"errors"  // crear el error de servidor ocupado
	"time"    // cuánto se espera un lugar

	"github.com/bayalad7/cargo-3d/backend/internal/engine"
)

// QueueWait es cuánto espera una petición a que se libere un lugar para
// calcular. Casi todos los planes tardan milisegundos, así que casi siempre
// alcanza. El servidor la suma a sus tiempos límite (backend/cmd/api/main.go).
const QueueWait = 2 * time.Second

// errServerBusy dice que no se liberó un lugar en QueueWait.
var errServerBusy = errors.New("no hay lugar para otro cálculo")

// calculate espera un lugar, calcula el plan con OptimizeTimeout como límite y
// deja el lugar libre.
//
// # Por qué así
//
// Cada cálculo ocupa un núcleo completo. Con más cálculos que núcleos, todos
// van más lento y pueden acabar en 504, también los que solos tardarían poco.
// Con un tope, los que entran terminan a tiempo y los demás reciben una
// respuesta clara (ADR-0029).
//
// Es una función aparte para que el lugar se libere al terminar el CÁLCULO y no
// el handler: mandar la respuesta a un cliente lento no usa el procesador.
func (s *server) calculate(ctx context.Context, in engine.EngineInput) (engine.LoadPlan, error) {
	if err := s.acquireSlot(ctx); err != nil {
		return engine.LoadPlan{}, err
	}
	// Va en un defer para que el lugar se libere también si el motor hace panic.
	// Si no, cada panic quitaría un lugar hasta reiniciar el servidor.
	defer s.releaseSlot()

	// Go: context.WithTimeout crea un contexto hijo de ctx. Se cancela con lo
	// primero que pase: se acaba el tiempo, o el cliente se desconecta (eso
	// cancela el de la petición). cancel libera el temporizador; se llama
	// siempre, por eso va en un defer. El tiempo cuenta desde aquí: lo que se
	// esperó por el lugar no se le quita al cálculo.
	ctx, cancel := context.WithTimeout(ctx, s.cfg.OptimizeTimeout)
	defer cancel()
	return s.optimize(ctx, in)
}

// acquireSlot aparta un lugar para calcular. Regresa errServerBusy si no se
// liberó ninguno en QueueWait, o el error de ctx si el cliente se fue antes.
//
// # Nota de aprendizaje: un canal como semáforo
//
// Un canal pasa valores de una goroutine a otra. Con capacidad N guarda hasta N
// valores; mandar uno más ESPERA a que alguien reciba. Eso es justo un tope:
// apartar un lugar es mandar un valor y liberarlo es recibir uno. El valor no
// importa, por eso es struct{}, un struct sin campos que no ocupa memoria.
//
// # Nota de aprendizaje: select
//
// select espera varias operaciones de canales a la vez y sigue con la primera
// que se pueda hacer. Si se pueden varias, elige una al azar.
func (s *server) acquireSlot(ctx context.Context) error {
	select {
	case s.slots <- struct{}{}: // había lugar, o se liberó mientras esperábamos
		return nil
	case <-time.After(QueueWait): // time.After da un canal que recibe algo al pasar ese tiempo
		return errServerBusy
	case <-ctx.Done(): // el cliente se desconectó
		return ctx.Err()
	}
}

// releaseSlot libera el lugar que apartó acquireSlot. Se llama una vez por cada
// lugar apartado: de más, se quedaría esperando un valor que no existe.
func (s *server) releaseSlot() {
	<-s.slots
}
