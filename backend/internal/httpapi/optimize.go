package httpapi

import (
	"context"  // límite de tiempo y cancelación
	"errors"   // reconocer errores envueltos
	"fmt"      // armar mensajes
	"net/http" // códigos de estado, petición y respuesta

	"github.com/bayalad7/cargo-3d/backend/internal/engine"
)

// handleOptimize responde POST /plans/optimize: lee una carga, calcula su plan
// y lo devuelve. No guarda nada. El contrato está en contracts/openapi.yaml.
//
// # Cómo funciona
//
//  1. Lee el cuerpo, sin pasar de MaxBodyBytes (413) y con las reglas del
//     contrato (400).
//  2. Cuenta las unidades y rechaza las que pasan de MaxUnits (413).
//  3. Espera un lugar para calcular (503 si no se libera ninguno) y calcula el
//     plan con OptimizeTimeout como límite (504). Está en slots.go.
//
// # Por qué así
//
// Va de lo más barato a lo más caro: una petición que se va a rechazar no debe
// costar ni memoria ni tiempo. Los topes viven aquí y no en el contrato del
// motor para que cada servidor elija los suyos (ADR-0029).
//
// # Nota de aprendizaje: un método como handler
//
// HandleFunc pide una función func(http.ResponseWriter, *http.Request).
// "s.handleOptimize", sin paréntesis, es un valor método (capítulo 05b): esa
// función, con s ya adentro. Así el handler tiene la configuración y el log sin
// usar variables globales.
func (s *server) handleOptimize(w http.ResponseWriter, r *http.Request) {
	// MaxBytesReader envuelve el cuerpo: al pasar del tope, Read regresa un
	// *http.MaxBytesError en lugar de seguir leyendo, y el servidor cierra la
	// conexión al responder. DecodeInput solo pide un io.Reader (capítulo 07) y
	// no se entera de que hay HTTP.
	in, err := engine.DecodeInput(http.MaxBytesReader(w, r.Body, s.cfg.MaxBodyBytes))
	if err != nil {
		s.writeInputError(w, r, err)
		return
	}

	// Se cuenta ANTES de llamar al motor, que aparta memoria por cada unidad.
	if units := countUnits(in); units > s.cfg.MaxUnits {
		s.writeError(w, r, http.StatusRequestEntityTooLarge, codeTooManyUnits,
			fmt.Sprintf("La carga tiene %d unidades y el máximo es %d", units, s.cfg.MaxUnits))
		return
	}

	// r.Context() se cancela cuando el cliente se desconecta.
	plan, err := s.calculate(r.Context(), in)
	switch {
	case err == nil:
		s.writeJSON(w, r, http.StatusOK, plan)
	case errors.Is(err, errServerBusy):
		// Al log: si sale seguido, el servidor necesita más núcleos.
		s.logger.WarnContext(r.Context(), "sin lugar para otro cálculo", "path", r.URL.Path, "maxConcurrent", s.cfg.MaxConcurrent)
		s.writeError(w, r, http.StatusServiceUnavailable, codeServerBusy, "El servidor está calculando otros planes")
	case errors.Is(err, context.DeadlineExceeded):
		// %v escribe un float64 sin ceros de más: 10 y no 10.000000.
		s.writeError(w, r, http.StatusGatewayTimeout, codeTimeLimitExceeded,
			fmt.Sprintf("El cálculo pasó del máximo de %v segundos", s.cfg.OptimizeTimeout.Seconds()))
	case errors.Is(err, context.Canceled):
		// El cliente ya no está: no hay a quién responder.
		s.logger.InfoContext(r.Context(), "el cliente se desconectó antes de tener el plan", "path", r.URL.Path)
	default:
		// La entrada ya pasó la validación, así que es una falla del motor (por
		// ejemplo, engine.ErrPlanAccounting). El detalle va al log; al cliente
		// no le sirve y podría mostrar cosas internas.
		s.logger.ErrorContext(r.Context(), "el motor falló", "path", r.URL.Path, "error", err)
		s.writeError(w, r, http.StatusInternalServerError, codeInternalError, "No se pudo calcular el plan")
	}
}

// countUnits suma la cantidad de todas las piezas.
//
// in ya pasó la validación: cada cantidad va de 1 a 10 000 y el número de
// piezas lo limita el tamaño del cuerpo, así que la suma no se acerca al máximo
// de int64.
func countUnits(in engine.EngineInput) int64 {
	var units int64
	for _, item := range in.Items {
		units += item.Quantity
	}
	return units
}

// writeInputError responde un error de engine.DecodeInput: 413 si el cuerpo
// pasó del tope, o 400 con la lista de problemas.
func (s *server) writeInputError(w http.ResponseWriter, r *http.Request, err error) {
	// Primero el tope: DecodeInput lo envuelve también como «JSON que no se
	// puede leer», y ese no es el problema de verdad.
	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) {
		s.writeError(w, r, http.StatusRequestEntityTooLarge, codeBodyTooLarge,
			fmt.Sprintf("La petición pasa del tamaño máximo de %d bytes", tooLarge.Limit))
		return
	}
	s.writeJSON(w, r, http.StatusBadRequest, newInvalidInputResponse(err))
}
