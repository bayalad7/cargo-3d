# 25 dic 2026 · Preparar la demo

**Sesión:** 1.7.1b · **Área:** api, web, ui, contratos, infra, docs

## Qué se hizo

- **Cálculos simultáneos:** un semáforo en la API (`slots.go`), `API_MAX_CONCURRENT` (uno por núcleo), espera de 2 s y
  503 `SERVER_BUSY`; primero en `openapi.yaml` (API 0.3.0). La web explica qué hacer.
- **Puerto ocupado:** la API intenta conectarse a su puerto antes de abrirlo y no arranca si alguien contesta.
- **Fuentes:** Inter Tight e IBM Plex Mono en `packages/ui/src/fonts/`, con sus licencias, en lugar de Google Fonts.
- **Visor 3D aparte:** se descarga al calcular; formatos y colores en `@cargo-3d/viewer-3d/light`. El JavaScript inicial bajó
  de 364 a 113 kB comprimidos; el del visor pesa 251 kB.
- **Reglas de Docker:** builder temporal y `--rmi local` en lugar de `--rmi all` y `docker builder prune`, en `CLAUDE.md` y
  la guía de servicios.
- **Prompts:** se agregó la sesión 1.7.1b y la 1.7.2 quedó con P-064 y P-065.
- **Documentación:** ADR-0029 y 0032, capítulo 10 de Go (semáforo, `select`, `synctest`, puerto), guías web, servicios y
  sistema de diseño.
- **Revisión (`/revisar`):** sin bloqueantes; uno importante y cuatro menores, los cinco corregidos. El importante: ninguna
  prueba usaba más de un lugar, y un tope fijo en 1 las pasaba todas.

## Decisiones

- ADR-0029 ampliado: esperar 2 s antes del 503; el tiempo de cálculo empieza al tener el lugar.
- ADR-0032 ampliado: el visor se descarga con `import()` y no con `React.lazy`, que recuerda la primera falla.
- La revisión del puerto es conectarse, porque en macOS abrirlo funciona aunque otro programa ya use `127.0.0.1`.

## Verificación

- `gofmt -l backend` sin salida; `go vet`, `go test ./backend/...` (también con `-race`), `pnpm lint`, `pnpm test` (407
  pruebas), `pnpm bank`, `pnpm build` y `mdbook build docs` sin errores. El banco y el build corrieron antes de las
  correcciones de `/revisar`, que no tocaron el motor ni el validador.
- A propósito: sin liberar el lugar tras un `panic`, sin atender al cliente que se va y con el tope fijo en 1, las pruebas
  fallan.
- En Chrome y Firefox sin ventana con la web compilada, con herramientas temporales fuera del repo (P-061): plan, visor,
  fuentes, ninguna petición fuera del sitio y corte de la descarga del visor. **No se probó en Safari** (P-066).
- `levantar.sh --dejar-db` y la API en Docker (proyecto `cargo3d-test`, un solo lugar): 200, 503 a los 2 s, 504 a los 10 s y
  apagado esperando el cálculo en curso. Se crearon dos contenedores, un volumen, una red, un builder y dos imágenes, y se
  borraron; imágenes, volúmenes, redes y caché quedaron como antes.
- `levantar.ps1` no se ejecutó (P-045).

## Pendientes

P-044, P-046, P-049, P-050 y P-053 cerrados. P-064, P-065 (agendados), P-066 y P-067 nuevos. P-045 y P-061 actualizados.
