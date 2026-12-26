# Cargo 3D

Planeación de carga 3D para contenedores marítimos, cajas secas y plataformas,
pensada para el mercado mexicano.

> **Estado:** fase 1 (prueba de concepto) terminada; sigue la fase 2. La web captura una carga, el motor en Go la acomoda
> y el plan se ve en 3D, revisado por un validador independiente. Por ahora corre solo en local.
> Avance al día: sección «Estado» de [`CLAUDE.md`](CLAUDE.md) y [plan](docs/src/plan.md).

## Arquitectura en una frase

Un **backend en Go** (API y motor de acomodo en el mismo binario) con **PostgreSQL**,
y **pantallas en TypeScript** para web, escritorio y móvil, conectadas por un
**contrato OpenAPI**.

```
   apps/web (React + R3F)   apps/desktop (Wails)   apps/mobile (Expo)
            │                       │                      │
            └───────────────┬───────┴──────────────────────┘
                            │  HTTP + JSON (contracts/openapi.yaml)
                            ▼
              ┌──────── backend/ (Go, un binario) ────────┐
              │  internal/httpapi  →  internal/engine     │
              │          └────────→  internal/store       │
              └─────────────────────┬─────────────────────┘
                                    │
                               PostgreSQL
                     (Docker en desarrollo y producción)
```

De ese dibujo hoy existen la web, la API y el motor. El escritorio y el móvil todavía no empiezan, y PostgreSQL ya se
levanta pero el programa aún no lo usa (sprint 2.3).

## Qué funciona hoy (v0.1.0)

- Elegir un equipo del catálogo, capturar las piezas o pegarlas desde una hoja de cálculo, y calcular el plan.
- Ver el plan en 3D con sus métricas y la lista de lo que no cupo, con su motivo.
- Un validador independiente revisa cada plan antes de mostrarlo.

Esta versión no revisa peso por eje, orden de descarga, peso máximo encima de una pieza ni porcentaje de apoyo: **no
uses un plan para cargar sin revisarlo**. Las últimas tres ya están en `develop` y salen en la v0.2.0. La lista completa está en el [CHANGELOG](CHANGELOG.md).

## Arranque rápido

```bash
cp .env.example .env                          # una vez; en desarrollo sin contraseña (ADR-0024)
pnpm install                                  # una vez, y cuando cambien las dependencias
docker compose --profile api up -d --build    # PostgreSQL (5433) y la API (http://localhost:8090/health)
pnpm dev                                      # la web en http://localhost:5173 (Ctrl+C para detenerla)
docker compose --profile api down             # al terminar: apaga PostgreSQL y la API
```

Para programar el backend, en lugar de la API en Docker: `Ctrl+Shift+B` en VS Code o `scripts/servicios/levantar`
(`.ps1`/`.cmd` en Windows, `.sh`/`.command` en macOS y Linux). Levanta PostgreSQL en Docker y la API con `go run`.

## Contrato, equipos y casos de uso

| Qué | Dónde |
|---|---|
| Entrada y salida del motor (JSON Schema) | [`contracts/engine.schema.json`](contracts/engine.schema.json) |
| API (OpenAPI) | [`contracts/openapi.yaml`](contracts/openapi.yaml) |
| Catálogo de equipos (26, con fuente, confianza y su ejemplo) | [`contracts/equipment.json`](contracts/equipment.json) · [página con fotos](docs/src/catalogos/equipos.md) |
| Ejemplos por equipo, cada uno con su dibujo `equipo.svg` | [`contracts/examples/`](contracts/examples/README.md) |
| Casos de uso simulados (marítimo, carretera, restricciones, límites, operación) | [`docs/src/casos/`](docs/src/casos/README.md) |
| Equipos personalizados por empresa | [ADR-0019](docs/src/adr/0019-equipos-personalizados.md) |

```bash
go test -count=1 ./backend/...   # pruebas del motor y de la API
pnpm test               # revisa los ejemplos con el validador (y el resto de los paquetes)
pnpm bank               # corre el motor sobre todo el banco de pruebas y valida cada plan
pnpm examples:render    # vuelve a dibujar equipo.svg de cada ejemplo
```

## Ramas

- `develop`: aquí se trabaja todo, con commits directos (sin ramas de trabajo ni pull requests).
- `main`: solo versiones oficiales liberadas, cada una con su etiqueta (`v0.1.0`, …).

El CI (`.github/workflows/ci.yml`) revisa cada push; subir una etiqueta `vX.Y.Z` en `main`
publica la versión (`.github/workflows/release.yml`). Detalles en el [ADR-0012](docs/src/adr/0012-ramas-y-versiones.md)
y el [ADR-0013](docs/src/adr/0013-ci-y-release.md).

## Documentación

Toda la documentación vive en [`docs/`](docs/src/SUMMARY.md): decisiones (ADR), conceptos, catálogo de equipos,
casos de uso, guía de Go con el código real del proyecto, plan de trabajo, [pendientes](docs/src/pendientes.md) y
[bitácora](docs/src/bitacora/README.md) (un archivo por tema, con índice por fecha y área).
Para verla como sitio web: `mdbook serve docs --open` (requiere mdBook: `winget install Rustlang.mdBook` en Windows, `brew install mdbook` en macOS).

## Requisitos

Funciona en Windows, macOS (incluida Apple Silicon) y Linux. Guía de instalación por sistema en el
[instalación del entorno](docs/src/desarrollo/entorno/instalacion.md); para ver la base de datos con pgAdmin, [Base de datos](docs/src/desarrollo/entorno/base-de-datos.md).

- Go 1.27 o superior
- Docker con Docker Compose
- Node.js 26 LTS y pnpm 12 (la web, el validador y los scripts)

Versiones de todas las tecnologías: [ADR-0011](docs/src/adr/0011-versiones.md).

## Convenciones

Código en inglés, comentarios y documentación en español.
Si usas Docker para probar algo, elimina al terminar todo lo que creaste (ver "Reglas de Docker" en [CLAUDE.md](CLAUDE.md)).
Detalles en [convenciones](docs/src/desarrollo/convenciones.md) y [ramas y commits](docs/src/desarrollo/flujo/ramas-y-commits.md); todo lo de desarrollo, en [docs/src/desarrollo/](docs/src/desarrollo/README.md).
