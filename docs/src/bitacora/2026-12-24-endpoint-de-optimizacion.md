# 24 dic 2026 · Implementación de POST /plans/optimize

**Sesión:** 1.5.2 · **Área:** api, motor, infra, docs

## Qué se hizo

- **`POST /plans/optimize`** en `internal/httpapi`, según `contracts/openapi.yaml`: 200, 400, 413, 500 y 504.
- **El motor se puede detener:** `Optimize(ctx, in)` revisa el `context` antes de cada unidad y no entrega planes a
  medias.
- **Errores de lectura en español y con su campo:** `DecodeInput` traduce los de `encoding/json`.
- **Configuración:** `API_MAX_BODY_BYTES`, `API_MAX_UNITS` y `API_OPTIMIZE_TIMEOUT` en `cmd/api/config.go`, `.env.example`,
  Compose y los scripts de levantar; tiempos del servidor y del apagado ajustados al de cálculo.
- **Puerto de la API: 8090** en la computadora (el 8080 lo ocupa otro proyecto); dentro del contenedor sigue el 8080.
- **Revisión (`/revisar`):** un bloqueante, uno importante y tres menores, todos corregidos. El bloqueante: una petición
  con miles de tramos pedía memoria en proporción al cuadrado (unos 10 GB con 1 MiB, proyectado).

## Decisiones

- Los topes y errores son los del ADR-0029. Un `panic` del motor se recupera y responde 500.
- La validación revisa a lo más 10 tramos, aunque el contrato admita uno.

## Verificación

- `gofmt -l backend` sin salida; `go vet ./backend/...` y `go test ./backend/...` (también con `-race`) sin errores;
  `pnpm test`, `pnpm lint` y `mdbook build docs` sin errores; `pnpm bank` sin problemas y con los mismos planes.
- Con la API levantada y `curl`: cada respuesta del contrato, el 504 a los 2 s con ese límite, la cancelación al
  desconectarse el cliente, el apagado a media operación y las peticiones hostiles de hasta 1 MiB.
- No se probaron `levantar.ps1` (no hay PowerShell aquí), `levantar.sh` completo ni la API dentro de Docker.
- «Terminada cuando»: las pruebas cubren 200, 400, 413 y 504. Cumplido.

## Pendientes

P-034, P-039 y P-042 cerrados; P-024 actualizado. P-044, P-045 y P-046 nuevos.
