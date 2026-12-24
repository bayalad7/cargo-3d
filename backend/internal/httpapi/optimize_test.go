package httpapi

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/bayalad7/cargo-3d/backend/internal/engine"
)

// testConfig son topes amplios: cada prueba baja solo el que le interesa.
func testConfig() Config {
	return Config{MaxBodyBytes: 1 << 20, MaxUnits: 2000, OptimizeTimeout: 30 * time.Second}
}

// testRouter crea la API con esos topes y sin escribir log.
func testRouter(cfg Config) http.Handler {
	return NewRouter(cfg, slog.New(slog.DiscardHandler))
}

// post manda body a POST /plans/optimize, sin red, y regresa la respuesta.
func post(t *testing.T, handler http.Handler, body string) *httptest.ResponseRecorder {
	t.Helper()
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/plans/optimize", strings.NewReader(body)))
	return rec
}

// decodeBody lee una respuesta en JSON. Es estricto: un campo que el tipo no
// tenga hace fallar la prueba.
func decodeBody[T any](t *testing.T, rec *httptest.ResponseRecorder) T {
	t.Helper()
	// Result da los encabezados como los recibiría el cliente. rec.Header()
	// incluye también los que se escribieron tarde, que nunca se enviarían.
	if got := rec.Result().Header.Get("Content-Type"); got != "application/json" {
		t.Errorf("Content-Type = %q, quería application/json", got)
	}
	var body T
	decoder := json.NewDecoder(bytes.NewReader(rec.Body.Bytes()))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&body); err != nil {
		t.Fatalf("la respuesta no es el JSON esperado: %v\n%s", err, rec.Body)
	}
	return body
}

// cargo arma una entrada válida con un tipo de pieza por cada cantidad.
func cargo(quantities ...int) string {
	items := make([]string, len(quantities))
	for i, quantity := range quantities {
		items[i] = fmt.Sprintf(`{"id":"box-%d","lengthMm":500,"widthMm":500,"heightMm":500,"weightKg":1,"quantity":%d}`, i, quantity)
	}
	return cargoWith(strings.Join(items, ","))
}

// cargoWith arma una entrada con esas piezas, escritas en JSON.
func cargoWith(items string) string {
	return `{"schemaVersion":"` + engine.Version + `","container":{"id":"c","sections":[{"id":"main","xMm":0,"yMm":0,"zMm":0,"lengthMm":1000,"widthMm":1000,"heightMm":1000}],"maxPayloadKg":100},"items":[` + items + `]}`
}

// TestOptimizeReturnsThePlan: 200 con el plan del motor. Que una pieza no
// quepa no es un error: en este espacio caben 8 de 9.
func TestOptimizeReturnsThePlan(t *testing.T) {
	rec := post(t, testRouter(testConfig()), cargo(9))
	if rec.Code != http.StatusOK {
		t.Fatalf("código %d, quería 200: %s", rec.Code, rec.Body)
	}
	plan := decodeBody[engine.LoadPlan](t, rec)
	if plan.ContainerID != "c" || len(plan.Placements) != 8 {
		t.Errorf("plan de %q con %d colocadas; quería el de c con 8", plan.ContainerID, len(plan.Placements))
	}
	if len(plan.Unplaced) != 1 || plan.Unplaced[0].Reason != engine.ReasonNoSpaceAvailable {
		t.Errorf("no colocadas = %+v, quería una sin espacio", plan.Unplaced)
	}
}

// TestOptimizeAcceptsTheContractExample manda el ejemplo que cita openapi.yaml.
func TestOptimizeAcceptsTheContractExample(t *testing.T) {
	example, err := os.ReadFile(filepath.Join("..", "..", "..", "contracts", "examples", "maritime", "dry", "20dv-heavy", "input.json"))
	if err != nil {
		t.Fatal(err)
	}
	if rec := post(t, testRouter(testConfig()), string(example)); rec.Code != http.StatusOK {
		t.Errorf("código %d, quería 200: %s", rec.Code, rec.Body)
	}
}

// TestOptimizeRejectsInvalidInput: 400 con el campo, el código y el mensaje de
// cada problema.
func TestOptimizeRejectsInvalidInput(t *testing.T) {
	const box = `{"id":"a","lengthMm":500,"widthMm":500,"heightMm":500,"weightKg":1,"quantity":1}`
	tests := []struct {
		name string
		body string
		want []InputProblem // Message: basta con que lo contenga
	}{
		{
			name: "dos problemas a la vez",
			body: cargoWith(strings.Replace(box, `"weightKg":1`, `"weightKg":0`, 1) + "," + box),
			want: []InputProblem{
				{Path: "items[0].weightKg", Code: "OUT_OF_RANGE", Message: "es 0 y debe estar entre 1 y 100000"},
				{Path: "items[1].id", Code: "DUPLICATE_ID", Message: `"a" ya se usó en items[0]`},
			},
		},
		{
			name: "un decimal donde va un entero",
			body: cargoWith(strings.Replace(box, `"quantity":1`, `"quantity":1.5`, 1)),
			want: []InputProblem{{Path: "items[0].quantity", Code: "MALFORMED_JSON", Message: "número entero"}},
		},
		{
			name: "faltan campos: la ruta del documento va vacía",
			body: `{"schemaVersion":"` + engine.Version + `"}`,
			want: []InputProblem{{Path: "", Code: "MISSING_FIELD", Message: "container, items"}},
		},
		{
			name: "cuerpo vacío",
			body: ``,
			want: []InputProblem{{Path: "", Code: "MALFORMED_JSON", Message: "vacío"}},
		},
		{
			name: "algo después del documento",
			body: cargo(1) + `{}`,
			want: []InputProblem{{Path: "", Code: "MALFORMED_JSON", Message: "después"}},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			rec := post(t, testRouter(testConfig()), tt.body)
			if rec.Code != http.StatusBadRequest {
				t.Fatalf("código %d, quería 400: %s", rec.Code, rec.Body)
			}
			got := decodeBody[InvalidInputResponse](t, rec)
			if got.Code != "INVALID_INPUT" || got.Message == "" || got.ProblemCount != len(tt.want) || len(got.Problems) != len(tt.want) {
				t.Fatalf("respuesta = %+v; quería INVALID_INPUT con %d problemas", got, len(tt.want))
			}
			for i, want := range tt.want {
				p := got.Problems[i]
				if p.Path != want.Path || p.Code != want.Code || !strings.Contains(p.Message, want.Message) {
					t.Errorf("problema %d = %+v, quería %+v", i, p, want)
				}
			}
		})
	}
}

// TestErrorsAreExactlyTheContractJSON compara los errores con el JSON escrito a
// mano, como en contracts/openapi.yaml.
//
// Las demás pruebas leen la respuesta con los mismos tipos que la escriben: si
// una etiqueta json cambiara de "problemCount" a otra cosa, seguirían pasando y
// el cliente de TypeScript dejaría de encontrar el campo.
func TestErrorsAreExactlyTheContractJSON(t *testing.T) {
	cfg := testConfig()
	cfg.MaxUnits = 9
	tests := []struct {
		name string
		body string
		want string
	}{
		{
			name: "400",
			body: cargo(0),
			want: `{"code":"INVALID_INPUT","message":"La entrada tiene 1 problema","problemCount":1,"problems":[{"path":"items[0].quantity","code":"OUT_OF_RANGE","message":"es 0 y debe estar entre 1 y 10000"}]}`,
		},
		{
			name: "413",
			body: cargo(10),
			want: `{"code":"TOO_MANY_UNITS","message":"La carga tiene 10 unidades y el máximo es 9"}`,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := post(t, testRouter(cfg), tt.body).Body.String(); got != tt.want {
				t.Errorf("respuesta:\n%s\nquería:\n%s", got, tt.want)
			}
		})
	}
}

// TestOptimizeListsAtMost100Problems: con 150 problemas se mandan 100 y se dice
// cuántos son.
func TestOptimizeListsAtMost100Problems(t *testing.T) {
	quantities := make([]int, 150) // todas en 0, que no es válido
	got := decodeBody[InvalidInputResponse](t, post(t, testRouter(testConfig()), cargo(quantities...)))
	if got.ProblemCount != 150 || len(got.Problems) != 100 {
		t.Errorf("%d problemas de %d; quería 100 de 150", len(got.Problems), got.ProblemCount)
	}
}

// TestOptimizeRejectsTooMuch: 413 al pasar un tope, y 200 justo en él.
func TestOptimizeRejectsTooMuch(t *testing.T) {
	body := cargo(6, 4) // 10 unidades
	size := int64(len(body))
	tests := []struct {
		name   string
		change func(cfg *Config)
		status int
		code   string
	}{
		{name: "justo en el tope de bytes", change: func(cfg *Config) { cfg.MaxBodyBytes = size }, status: http.StatusOK},
		{name: "un byte de más", change: func(cfg *Config) { cfg.MaxBodyBytes = size - 1 }, status: http.StatusRequestEntityTooLarge, code: "BODY_TOO_LARGE"},
		{name: "justo en el tope de unidades", change: func(cfg *Config) { cfg.MaxUnits = 10 }, status: http.StatusOK},
		{name: "una unidad de más, sumando las piezas", change: func(cfg *Config) { cfg.MaxUnits = 9 }, status: http.StatusRequestEntityTooLarge, code: "TOO_MANY_UNITS"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			cfg := testConfig()
			tt.change(&cfg)
			rec := post(t, testRouter(cfg), body)
			if rec.Code != tt.status {
				t.Fatalf("código %d, quería %d: %s", rec.Code, tt.status, rec.Body)
			}
			if tt.code == "" {
				return
			}
			if got := decodeBody[ErrorResponse](t, rec); got.Code != tt.code || got.Message == "" {
				t.Errorf("respuesta = %+v, quería el código %s", got, tt.code)
			}
		})
	}
}

// TestOptimizeChecksUnitsBeforeCallingTheEngine: una carga de más nunca llega al
// motor, que apartaría memoria por cada unidad.
func TestOptimizeChecksUnitsBeforeCallingTheEngine(t *testing.T) {
	s := &server{cfg: testConfig(), logger: slog.New(slog.DiscardHandler), optimize: func(context.Context, engine.EngineInput) (engine.LoadPlan, error) {
		t.Error("llamó al motor")
		return engine.LoadPlan{}, nil
	}}
	if rec := post(t, s.routes(), cargo(10000, 10000)); rec.Code != http.StatusRequestEntityTooLarge {
		t.Errorf("código %d, quería 413", rec.Code)
	}
}

// TestOptimizeStopsAtTheTimeLimit usa el motor de verdad con una carga que tarda
// más de un minuto y un límite corto: 504, y pronto.
func TestOptimizeStopsAtTheTimeLimit(t *testing.T) {
	items := make([]string, 30)
	for i := range items {
		items[i] = fmt.Sprintf(`{"id":"box-%d","lengthMm":%d,"widthMm":%d,"heightMm":%d,"weightKg":1,"quantity":60}`, i, 400+i, 300+i%7, 300+i%5)
	}
	body := strings.Replace(cargoWith(strings.Join(items, ",")), `"lengthMm":1000,"widthMm":1000,"heightMm":1000`, `"lengthMm":16000,"widthMm":2500,"heightMm":2700`, 1)
	body = strings.Replace(body, `"maxPayloadKg":100`, `"maxPayloadKg":20000`, 1)

	cfg := testConfig()
	cfg.OptimizeTimeout = 100 * time.Millisecond
	start := time.Now()
	rec := post(t, testRouter(cfg), body)

	if rec.Code != http.StatusGatewayTimeout {
		t.Fatalf("código %d, quería 504: %s", rec.Code, rec.Body)
	}
	got := decodeBody[ErrorResponse](t, rec)
	if got.Code != "TIME_LIMIT_EXCEEDED" || got.Message != "El cálculo pasó del máximo de 0.1 segundos" {
		t.Errorf("respuesta = %+v", got)
	}
	if elapsed := time.Since(start); elapsed > 5*time.Second {
		t.Errorf("tardó %v con un límite de 100 ms", elapsed)
	}
}

// TestOptimizeHidesEngineFailures: 500 si el motor falla, con el detalle en el
// log y no en la respuesta.
func TestOptimizeHidesEngineFailures(t *testing.T) {
	var log bytes.Buffer
	s := &server{cfg: testConfig(), logger: slog.New(slog.NewTextHandler(&log, nil)), optimize: func(context.Context, engine.EngineInput) (engine.LoadPlan, error) {
		return engine.LoadPlan{}, fmt.Errorf("%w: detalle interno", engine.ErrPlanAccounting)
	}}
	rec := post(t, s.routes(), cargo(1))
	if rec.Code != http.StatusInternalServerError {
		t.Fatalf("código %d, quería 500", rec.Code)
	}
	if got := decodeBody[ErrorResponse](t, rec); got.Code != "INTERNAL_ERROR" || strings.Contains(got.Message, "interno") {
		t.Errorf("respuesta = %+v", got)
	}
	if !strings.Contains(log.String(), "detalle interno") {
		t.Errorf("el log no trae el detalle: %s", log.String())
	}
}

// TestOptimizeStopsWhenTheClientLeaves: si el cliente se desconecta, el motor
// recibe la cancelación y no se responde nada.
func TestOptimizeStopsWhenTheClientLeaves(t *testing.T) {
	ctx, leave := context.WithCancel(t.Context())
	var engineErr error
	s := &server{cfg: testConfig(), logger: slog.New(slog.DiscardHandler), optimize: func(ctx context.Context, _ engine.EngineInput) (engine.LoadPlan, error) {
		leave() // el cliente se va cuando el cálculo ya empezó
		<-ctx.Done()
		engineErr = ctx.Err()
		return engine.LoadPlan{}, fmt.Errorf("se detuvo: %w", engineErr)
	}}
	rec := httptest.NewRecorder()
	s.routes().ServeHTTP(rec, httptest.NewRequestWithContext(ctx, http.MethodPost, "/plans/optimize", strings.NewReader(cargo(1))))

	if !errors.Is(engineErr, context.Canceled) {
		t.Errorf("el motor vio %v, quería context.Canceled", engineErr)
	}
	if rec.Body.Len() != 0 {
		t.Errorf("respondió a un cliente que ya no está: %s", rec.Body)
	}
}

// brokenReader falla al leer, como un cuerpo que se corta en la red.
type brokenReader struct{}

func (brokenReader) Read([]byte) (int, error) { return 0, io.ErrUnexpectedEOF }

// TestOptimizeAnswersWhenTheBodyCannotBeRead: 400 con un problema, sin lista
// vacía (el contrato pide al menos uno).
func TestOptimizeAnswersWhenTheBodyCannotBeRead(t *testing.T) {
	rec := httptest.NewRecorder()
	testRouter(testConfig()).ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/plans/optimize", brokenReader{}))
	got := decodeBody[InvalidInputResponse](t, rec)
	if rec.Code != http.StatusBadRequest || len(got.Problems) != 1 || got.Problems[0].Code != "MALFORMED_JSON" {
		t.Errorf("código %d, respuesta %+v", rec.Code, got)
	}
}

// TestOptimizeOnlyAcceptsPost: el enrutador contesta 405 a otro método.
func TestOptimizeOnlyAcceptsPost(t *testing.T) {
	rec := httptest.NewRecorder()
	testRouter(testConfig()).ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/plans/optimize", nil))
	if rec.Code != http.StatusMethodNotAllowed {
		t.Errorf("código %d, quería 405", rec.Code)
	}
}

// TestErrorCodesMatchTheContract compara los códigos de errors.go con los que
// lista contracts/openapi.yaml: tienen que ser exactamente los mismos, ni uno
// más en ninguno de los dos lados. También revisa que cada categoría de entrada
// del motor tenga su código.
func TestErrorCodesMatchTheContract(t *testing.T) {
	contract, err := os.ReadFile(filepath.Join("..", "..", "..", "contracts", "openapi.yaml"))
	if err != nil {
		t.Fatal(err)
	}

	var inputCodes []string
	for _, known := range problemCodes {
		inputCodes = append(inputCodes, known.code)
	}
	tests := []struct {
		name       string
		start, end string // el texto del contrato entre los que está la lista
		codes      []string
	}{
		{name: "code de ErrorResponse", start: "enum: [INVALID_INPUT", end: "]", codes: []string{codeInvalidInput, codeBodyTooLarge, codeTooManyUnits, codeInternalError, codeTimeLimitExceeded}},
		{name: "code de InputProblem", start: "Categoría del problema. Hoy:", end: "Puede haber más", codes: inputCodes},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			_, rest, foundStart := strings.Cut(string(contract), tt.start)
			list, _, foundEnd := strings.Cut(rest, tt.end)
			if !foundStart || !foundEnd {
				t.Fatalf("no se encontró la lista entre %q y %q", tt.start, tt.end)
			}
			// Un código son dos letras mayúsculas o más, con guiones bajos.
			want := regexp.MustCompile(`[A-Z][A-Z_]+`).FindAllString(tt.start+list, -1)
			got := slices.Clone(tt.codes)
			slices.Sort(want)
			slices.Sort(got)
			if !slices.Equal(got, want) {
				t.Errorf("en Go: %v\nen el contrato: %v", got, want)
			}
		})
	}

	// Las categorías del motor se leen de su código: si alguien agrega una y
	// olvida su código, la API respondería INVALID.
	source, err := os.ReadFile(filepath.Join("..", "engine", "errors.go"))
	if err != nil {
		t.Fatal(err)
	}
	categories := strings.Count(string(source), "= errors.New(") - 1 // menos ErrPlanAccounting, que no es de la entrada
	if len(problemCodes) != categories {
		t.Errorf("hay %d códigos y el motor tiene %d categorías de entrada", len(problemCodes), categories)
	}
}

// TestOptimizeAnswersWhenTheEnginePanics: un panic también da 500 con la forma
// común, y el log trae la causa y la traza.
func TestOptimizeAnswersWhenTheEnginePanics(t *testing.T) {
	var log bytes.Buffer
	s := &server{cfg: testConfig(), logger: slog.New(slog.NewTextHandler(&log, nil)), optimize: func(context.Context, engine.EngineInput) (engine.LoadPlan, error) {
		panic("índice fuera de rango")
	}}
	rec := post(t, s.routes(), cargo(1))
	if rec.Code != http.StatusInternalServerError {
		t.Fatalf("código %d, quería 500", rec.Code)
	}
	if got := decodeBody[ErrorResponse](t, rec); got.Code != "INTERNAL_ERROR" || strings.Contains(got.Message, "rango") {
		t.Errorf("respuesta = %+v", got)
	}
	if !strings.Contains(log.String(), "índice fuera de rango") || !strings.Contains(log.String(), "optimize_test.go") {
		t.Errorf("el log no trae la causa y la traza:\n%s", log.String())
	}
}
