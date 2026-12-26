package httpapi

import (
	"encoding/json" // escribir las respuestas
	"errors"        // clasificar los errores del motor
	"fmt"           // armar mensajes
	"net/http"      // códigos de estado

	"github.com/bayalad7/cargo-3d/backend/internal/engine"
)

// Los valores de ErrorResponse.Code. Son parte del contrato: un programa decide
// con ellos qué hacer, así que no se cambian ni se traducen.
const (
	codeInvalidInput      = "INVALID_INPUT"
	codeBodyTooLarge      = "BODY_TOO_LARGE"
	codeTooManyUnits      = "TOO_MANY_UNITS"
	codeInternalError     = "INTERNAL_ERROR"
	codeServerBusy        = "SERVER_BUSY"
	codeTimeLimitExceeded = "TIME_LIMIT_EXCEEDED"
)

// maxProblems es cuántos problemas se devuelven a lo más (contrato, maxItems).
// Sin tope, una petición con miles de errores daría una respuesta más grande
// que ella misma.
const maxProblems = 100

// ErrorResponse es la forma común de los errores de la API.
type ErrorResponse struct {
	Code    string `json:"code"`    // código fijo, para el programa
	Message string `json:"message"` // explicación en español, para mostrar
}

// InvalidInputResponse es la respuesta 400: un ErrorResponse con la lista de
// problemas de la entrada.
//
// # Nota de aprendizaje: campos embebidos
//
// ErrorResponse va sin nombre de campo: está EMBEBIDO. Sus campos se usan como
// propios (resp.Code) y encoding/json los escribe al mismo nivel que los demás:
// {"code": …, "message": …, "problemCount": …}, sin un objeto intermedio.
type InvalidInputResponse struct {
	ErrorResponse
	ProblemCount int            `json:"problemCount"` // cuántos hay en total
	Problems     []InputProblem `json:"problems"`     // los primeros maxProblems
}

// InputProblem es un problema de un campo de la entrada.
type InputProblem struct {
	Path    string `json:"path"`    // campo: "items[2].weightKg"; vacío si es todo el documento
	Code    string `json:"code"`    // categoría: "OUT_OF_RANGE"
	Message string `json:"message"` // qué pasa, en español
}

// problemCodes dice qué código del contrato corresponde a cada categoría de
// error del motor.
//
// Es una lista y no un mapa porque se busca con errors.Is, que revisa también
// los errores envueltos; un mapa solo encontraría la llave exacta.
var problemCodes = []struct {
	kind error
	code string
}{
	{engine.ErrMalformedJSON, "MALFORMED_JSON"},
	{engine.ErrMissingField, "MISSING_FIELD"},
	{engine.ErrSchemaVersion, "SCHEMA_VERSION_MISMATCH"},
	{engine.ErrInvalidID, "INVALID_ID"},
	{engine.ErrDuplicateID, "DUPLICATE_ID"},
	{engine.ErrOutOfRange, "OUT_OF_RANGE"},
	{engine.ErrTextTooLong, "TEXT_TOO_LONG"},
	{engine.ErrNoItems, "NO_ITEMS"},
	{engine.ErrSectionCount, "INVALID_SECTION_COUNT"},
	{engine.ErrSectionsOverlap, "SECTIONS_OVERLAP"},
	{engine.ErrDoorWithSections, "DOOR_WITH_SECTIONS"},
	{engine.ErrDoorWithOverhang, "DOOR_WITH_OVERHANG"},
	{engine.ErrAxleSupports, "INVALID_AXLE_SUPPORTS"},
	{engine.ErrNoOrientations, "NO_ORIENTATIONS"},
	{engine.ErrUnknownOrientation, "UNKNOWN_ORIENTATION"},
	{engine.ErrDuplicateOrientation, "DUPLICATE_ORIENTATION"},
}

// problemCode regresa el código de una categoría. Una que no esté en la lista
// da INVALID; TestErrorCodesMatchTheContract revisa que no pase.
func problemCode(err error) string {
	for _, known := range problemCodes {
		if errors.Is(err, known.kind) {
			return known.code
		}
	}
	return "INVALID"
}

// newInvalidInputResponse convierte un error de engine.DecodeInput en la
// respuesta 400.
//
// El motor da tres formas de error (ADR-0023): un *ValidationError con todos
// los problemas, un *FieldError suelto si no pudo seguir leyendo, o ninguno de
// los dos si falló la lectura del cuerpo.
func newInvalidInputResponse(err error) InvalidInputResponse {
	var problems []*engine.FieldError
	var validation *engine.ValidationError
	var field *engine.FieldError
	switch {
	case errors.As(err, &validation):
		problems = validation.Problems
	case errors.As(err, &field):
		problems = []*engine.FieldError{field}
	default:
		problems = []*engine.FieldError{{Message: "no se pudo leer la petición", Kind: engine.ErrMalformedJSON}}
	}

	resp := InvalidInputResponse{
		ErrorResponse: ErrorResponse{Code: codeInvalidInput, Message: fmt.Sprintf("La entrada tiene %d problemas", len(problems))},
		ProblemCount:  len(problems),
	}
	if len(problems) == 1 {
		resp.Message = "La entrada tiene 1 problema"
	}

	// min evita pasarse del final cuando hay menos de maxProblems.
	for _, p := range problems[:min(len(problems), maxProblems)] {
		path := p.Path
		if path == engine.RootPath {
			path = "" // así lo pide el contrato
		}
		resp.Problems = append(resp.Problems, InputProblem{Path: path, Code: problemCode(p.Kind), Message: p.Message})
	}
	return resp
}

// writeError responde un error con la forma común.
func (s *server) writeError(w http.ResponseWriter, r *http.Request, status int, code, message string) {
	s.writeJSON(w, r, status, ErrorResponse{Code: code, Message: message})
}

// writeJSON responde body en JSON con ese código de estado.
//
// # Por qué así
//
// Primero se convierte todo a JSON y después se escribe. El código de estado se
// manda antes que el cuerpo y no se puede corregir: si la conversión fallara
// después, el cliente recibiría un 200 con el texto de un error.
func (s *server) writeJSON(w http.ResponseWriter, r *http.Request, status int, body any) {
	data, err := json.Marshal(body)
	if err != nil {
		// No debería pasar: todos los tipos que se responden se pueden escribir.
		s.logger.ErrorContext(r.Context(), "no se pudo escribir la respuesta en JSON", "path", r.URL.Path, "error", err)
		http.Error(w, "no se pudo generar la respuesta", http.StatusInternalServerError)
		return
	}

	// Los encabezados van antes de WriteHeader; después ya no tienen efecto.
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if _, err := w.Write(data); err != nil {
		// Casi siempre es un cliente que cerró la conexión: no hay más que hacer.
		s.logger.InfoContext(r.Context(), "no se pudo enviar la respuesta", "path", r.URL.Path, "error", err)
	}
}
