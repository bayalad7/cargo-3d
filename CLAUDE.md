# CLAUDE.md — Memoria del proyecto Cargo 3D

Este archivo es el punto de partida de cada sesión de trabajo con Claude.
Léelo completo antes de escribir código. Mantenlo actualizado al final de cada sesión.

## Qué es el proyecto

Cargo 3D es un software de **planeación de carga 3D** para contenedores marítimos,
cajas secas y plataformas, similar a EasyCargo, 3D Load Calculator, CargoWizz,
Cargo Optimizer Enterprise, Cube-IQ, CubeMaster, Goodloading, Load!, PackApp,
PackVol y SeaRates pero enfocado en el mercado mexicano (puerto de Manzanillo, Colima):
equipos y reglas de carga mexicanas (NOM-012), precio en pesos, soporte en español.

Eliges (o creas) tu espacio de carga, metes tus datos (peso, medidas, restricciones)
y el motor acomoda todo, los resultados se muestran en una visualización 3D en tiempo real
y las piezas se pueden mover o girar a mano si hace falta.

El corazón es 3D bin packing (empaquetado en contenedores), que es NP-hard.
Nadie lo resuelve de forma exacta; se usan heurísticas:

- Extreme Points o Skyline/Layer building: colocan cajas en “esquinas” disponibles,
  ordenadas por volumen o por base. Son rápidas y dan buenos resultados.
- Metaheurísticas encima de eso (algoritmos genéticos, búsqueda tabú, simulated annealing)
  para mejorar el orden y la rotación de las piezas.
- Restricciones reales, que es donde está el valor: estabilidad (que nada quede “flotando”),
  apilabilidad, carga máxima por eje, centro de gravedad, orden de descarga (LIFO por destino),
  piezas que no se pueden voltear y peso máximo del contenedor (VGM).

## Stack (decidido; ver `docs/src/adr/`)

| Capa | Tecnología | ADR |
|---|---|---|
| Motor de optimización | Go (`backend/internal/engine`), corre en el servidor | 0002 |
| API | Go con la librería estándar (`backend/internal/httpapi`), mismo binario que el motor | 0006 |
| Base de datos | PostgreSQL con pgx y sqlc | 0007 |
| Interfaz web | TypeScript + React + React Three Fiber (`apps/web`) | 0003 |
| Escritorio | Wails v3 (`apps/desktop`), reutiliza `apps/web` | 0004 |
| Móvil (patio) | React Native + Expo (`apps/mobile`) | 0005 |
| Contrato | API-first con OpenAPI (`contracts/openapi.yaml`) | 0008 |
| Contenedores | Docker: PostgreSQL en desarrollo, imagen del backend en producción | 0010 |
| Organización | Monorepo: Go workspace + pnpm + Turborepo | 0001 |
| Versiones | Última estable de cada tecnología (Go 1.27, PostgreSQL 19, Node 26 LTS…) | 0011 |
| Sistema de diseño | Voxa: Tailwind CSS v4 + Lucide en `packages/ui` (`@cargo-3d/ui`) | 0014 |

Principio rector: **Go para todo el backend, TypeScript para todas las pantallas.**

## Reglas de documentación (Acuerdos OBLIGATORIOS)

1. **Idioma:** identificadores de código (variables, funciones, tipos, paquetes, archivos de código) en **inglés**.
   Comentarios, documentación, ADRs, bitácora y mensajes al usuario en **español**.
2. **Go muy explicado al inicio:** comentar casi cada línea del backend, explicando
   conceptos de Go (paquetes, exportado con mayúscula, punteros, structs, interfaces,
   errores como valores, `defer`, goroutines, canales, `context`) la primera vez que aparecen.
   Reducir el detalle de forma gradual conforme el usuario avance; el nivel actual se registra en "Estado".
3. **Nada se da por terminado sin documentar:** todo lo exportado lleva comentario de documentación
   (empieza con el nombre del elemento, como pide `go doc`) y TSDoc en TypeScript,
   con secciones "Cómo funciona" y "Por qué así" cuando aplique.
4. **Cada decisión importante → un ADR** nuevo en `docs/src/adr/` (usar `plantilla.md`) y
   enlazarlo en `docs/src/SUMMARY.md`.
5. **Cada concepto grande → documento en `docs/src/conceptos/`** con diagrama si ayuda.
6. **Conceptos nuevos de Go → `docs/src/aprendizaje/go/`**, explicados con las
   estructuras reales del proyecto, no con ejemplos genéricos.
   **Solo Go (ADR-0022):** el código, los comentarios, la guía, las skills y los prompts explican Go en términos
   de Go, sin comparar con otros lenguajes ni traer sus ideas. El código es Go idiomático y actual.
   Lo que se dice de Go tiene que ser cierto: si hay duda, se comprueba con un programa o una prueba antes de
   escribirlo. Se explican las trampas reales del lenguaje: copias superficiales, `nil`, valores cero,
   desbordamiento.
7. **Pruebas como documentación:** nombres de prueba que describan el comportamiento
   (ej. `TestDoesNotStackFragileUnderHeavy`), con comentario en español. Preferir pruebas de tabla.
8. **Bitácora y pendientes:** al cerrar cada sesión, agregar `docs/src/bitacora/AAAA-MM-DD-tema.md` (un archivo por
   tema, registrado en el índice `bitacora/README.md` y por mes en `SUMMARY.md`; qué se hizo, decisiones, ids de
   pendientes) y actualizar `CHANGELOG.md` y la sección "Estado".
   **Todo lo que quede abierto va a `docs/src/pendientes.md`** (id `P-NNN`, quién, cuándo, qué falta, por qué
   importa y cómo retomarlo): nada pendiente se queda solo en la conversación. Lo resuelto pasa a «Cerrados».
9. **El contrato va primero:** cualquier cambio de la API empieza en `contracts/openapi.yaml`;
    cualquier cambio de entrada o salida del motor, en `contracts/engine.schema.json`.

## Reglas de Go para este proyecto

- Solo librería estándar salvo que un ADR justifique la dependencia.
- Los errores siempre se revisan (`if err != nil`); nunca se ignoran con `_` sin comentario.
- El motor (`internal/engine`) no importa nada de HTTP ni de base de datos.
- Solo `internal/store` habla con PostgreSQL; `httpapi` lo usa, `engine` nunca.
- Configuración solo por variables de entorno; nada fijo en el código.
- Antes de dar algo por terminado: `gofmt`, `go vet ./backend/...` y `go test -count=1 ./backend/...` sin errores.

## Reglas de Docker (OBLIGATORIAS — el disco duro puede llenarse rápido)

Todo lo que se cree en Docker para correr o probar una implementación (contenedores, imágenes
construidas o descargadas, volúmenes, redes y caché de build) **se elimina al terminar la prueba**,
pase o falle. Nada se queda "por si acaso": imágenes, volúmenes y caché de build se acumulan
y pueden llenar el disco duro rápidamente si no se limpian.

1. **Antes de probar**, anotar lo que ya existe para no borrar recursos ajenos a la prueba:
   `docker system df` y `docker image ls`.
2. **Probar en un proyecto de Compose aparte** (`-p cargo3d-test`), para no tocar el volumen
   `db-data` con la base de datos de desarrollo, con otros puertos y con un **builder temporal**, que guarda su
   propia caché de build:
   ```bash
   export POSTGRES_PORT=15433 API_PORT=18091 # los de desarrollo pueden estar ocupados
   docker compose -p cargo3d-test up -d db   # solo PostgreSQL; con la API:
   docker buildx create --name cargo3d-test --driver docker-container
   BUILDX_BUILDER=cargo3d-test docker compose -p cargo3d-test --profile api up -d --build
   ```
3. **Al terminar, limpiar todo lo creado:**
   ```bash
   docker compose -p cargo3d-test --profile api down -v --rmi local --remove-orphans # local: solo la imagen construida
   docker buildx rm cargo3d-test # borra el builder temporal con toda su caché
   docker image rm moby/buildkit:buildx-stable-1 postgres:19 # cada una, solo si no existía antes
   docker system df # confirmar que quedó como al inicio
   ```
   **Nunca `--rmi all` ni `docker builder prune` en una prueba:** alcanzan imágenes y caché de otros proyectos.
4. **Reportar** en el mensaje final qué se creó, qué se eliminó y cuánto espacio se liberó.
5. Nunca usar `docker system prune -a --volumes` ni borrar recursos que no se crearon en la sesión
   sin preguntar antes.

## Reglas de diseño (ver ADR-0014 y `docs/src/ux/sistema-diseno.md`) — OBLIGATORIO

Todas las pantallas (web, escritorio y móvil) usan el sistema de diseño **Voxa** de `packages/ui` (`@cargo-3d/ui`).

- **Fuente única de verdad:** `packages/ui/src/styles/tokens.css` (valores) y `components.css` (clases `vx-`).
  Un valor se cambia ahí **y** en el sistema oficial de claude.ai (`https://claude.ai/artifact/1Daeb4Bq3esqWZXj3KNk3a`),
  en el mismo cambio. Nunca en una pantalla.
- **Nada escrito a mano:** ningún color hex, tamaño de letra, radio ni sombra en una pantalla. Solo tokens
  y utilidades de Tailwind v4 del sistema (`bg-canvas`, `text-ink`, `text-h1`, `rounded-md`, `p-4`…).
  Las paletas de Tailwind (`bg-blue-500`) están desactivadas a propósito. Color nuevo → token nuevo con función.
- **Colores por función, 60 · 30 · 10:** superficies `canvas`/`card` (60 %), tinta `ink` (30 %), amarillo
  `accent` #FFC400 (10 %). En claro el amarillo **solo es relleno** con texto `on-accent` (nunca texto, borde ni
  blanco encima); para líneas y texto de acento, `accent-line`. **Un solo botón `primary` por vista.**
- **Estados** (`success`, `progress`, `warning`, `danger`, `delayed`): nunca amarillo y nunca solo color
  (texto + punto o ícono). Contraste mínimo 4.5:1 en texto, revisado en claro y oscuro.
- **Temas:** `light-dark()` en los tokens; `data-theme="light"|"dark"` fuerza el tema, sin atributo sigue al
  sistema. Casi nunca hace falta `dark:`.
- **Tipografía:** Inter Tight (interfaz) e IBM Plex Mono (pesos, medidas, coordenadas). Solo la escala del
  sistema: `display`, `h1`, `h2`, `body`, `label`, `small`, `pill`, `data`.
- **Íconos:** Lucide con `<Icon>` (trazo 1.5, tamaños 14/16/18) y el vocabulario `appIcons`; un concepto nuevo
  se agrega a `appIcons`, no en la pantalla.
- **Logo:** componente `<Logo />` (cambia de tema solo) o los SVG de `packages/ui/src/brand/`. No girar,
  recolorear, sombrear ni deformar. Mínimo 20 px el logotipo y 24 px la insignia.
- **Componentes solo de presentación:** `@cargo-3d/ui` no importa la API, el motor ni estado global; recibe
  propiedades y avisa con funciones. Cambiar el aspecto de una pantalla nunca toca su lógica, hooks, manejadores
  de eventos ni conexiones.
- **Voz:** español de México, directo; botones con verbo + objeto («Optimizar carga»); `24 310 kg`, `67,4 m³`.
- «Voxa» es el nombre comercial en la interfaz; el proyecto y los paquetes siguen como `cargo-3d` (ADR-0014).

## Datos de clientes (OBLIGATORIO)

- Los datos reales (cargas, catálogos, fotos, nombres de clientes) viven en `docs/datos/`, que **no se sube a git**.
- Lo que sí se sube (`engine/fixtures/`, `docs/src/casos/`, ejemplos, pruebas, documentación) va **anonimizado**: sin nombres
  de clientes ni destinatarios, direcciones, placas ni números de pedido; solo medidas, pesos, cantidades y restricciones.
- Nunca copiar un archivo de `docs/datos/` fuera de esa carpeta tal cual.

## Ramas (ver ADR-0012) — OBLIGATORIO

El proyecto lo trabaja **una sola persona**, así que el flujo es simple:

- **Todo se trabaja directo en `develop`.** No se crean ramas de trabajo (`area/descripcion`, `release/*`,
  `hotfix/*`) ni pull requests. Cada cambio es un commit en `develop` y se sube con `git push`.
- **`main` solo recibe versiones oficiales:** cuando se libera una versión, se une `develop` a `main`
  y se etiqueta `vX.Y.Z` (eso dispara `release.yml`). Nunca se hacen commits directos en `main`.
- `main` es la rama por defecto de GitHub. Toda la configuración de CI y publicación vive en
  `.github/workflows/ci.yml` y `.github/workflows/release.yml` (ADR-0013); no en la configuración de GitHub.
- Si un prompt, skill o documento menciona crear una rama o un pull request, esta sección manda.

## Plan de trabajo

El plan completo vive en `docs/src/plan.md`: fases, sprints, criterios de terminado
y el modelo sugerido para cada paso. Antes de empezar un sprint, léelo y confirma
con el usuario en qué sprint estamos. No se pasa de fase sin cumplir su criterio de terminado.

## Cómo se trabaja con Claude Code

- Cada sesión de trabajo tiene su prompt en `docs/src/prompts.md`, identificado por número (`1.1.2`).
- Comandos del proyecto (skills en `.claude/skills/`): `/iniciar-sesion`, `/sesion <número>`, `/revisar`,
  `/cerrar-sesion`, `/cerrar-sprint <sprint>`, `/explicar <algo>`,
  `/nuevo-adr <título>`, `/cambiar-contrato <cambio>` y `/buscador <sprint o tema>` (lanza el agente
  `.claude/agents/investigador-logistico.md`: investiga datos logísticos con fuentes, no escribe archivos;
  es **opcional**, solo cuando el sprint necesita datos que todavía no se tienen).
  Guía completa en `docs/src/desarrollo/flujo/claude-code.md`.
- Siempre se propone un plan y se espera la aprobación del usuario antes de escribir código.
- Claude nunca hace commit ni push: propone el mensaje y el usuario los ejecuta.
- Si cambias una sesión de `prompts.md`, conserva el formato de encabezado `### <número> — <título>`.

## Estructura

```
backend/                 Go — módulo github.com/bayalad7/cargo-3d/backend
  cmd/api/               punto de entrada del servidor (binario "api")
  cmd/plans/             corre el motor sobre el banco de pruebas (ADR-0028); no va en la imagen
  internal/engine/       motor: modelos, algoritmo, restricciones (sin HTTP ni BD)
  internal/httpapi/      rutas y respuestas HTTP
  internal/store/        acceso a PostgreSQL (sprint 2.3; ver ADR-0007): único paquete que importa pgx
    migrations/          cambios al esquema en SQL, versionados
    queries/             consultas SQL escritas a mano (entrada de sqlc)
    sqlcgen/             Go generado por sqlc — no editar a mano
  sqlc.yaml              configuración de sqlc (sprint 2.3)
  Dockerfile             imagen de producción
contracts/               openapi.yaml y engine.schema.json (independientes del lenguaje)
engine/fixtures/         banco de pruebas del motor: casos/ (simulados) y br/ (BR1 a BR15, una entrada por línea)
packages/types           TS — tipos generados desde los contratos
packages/api-client      TS — cliente de la API, con los tipos de openapi.yaml (ADR-0030)
packages/codegen         TS — genera los tipos de la API y revisa openapi.yaml; único con TypeScript 6 (ADR-0030)
packages/viewer-3d       TS — visor 3D con React Three Fiber (ADR-0032); example/ es su página de ejemplo
packages/validator       TS — validador independiente de planes
packages/ui              TS — sistema de diseño Voxa (ADR-0014): tokens, Tailwind v4, logo, íconos y componentes
  src/styles/            tokens.css (fuente única), components.css (clases vx-), fonts.css, index.css (entrada)
  src/fonts/             Inter Tight e IBM Plex Mono, con sus licencias OFL
  src/brand/             logo Vóxel: Logo.tsx y los SVG
  preview/               vista previa en HTML (claro y oscuro)
apps/web                 TS — la web: Vite + React (ADR-0031); src/ (pantalla, hooks, cliente de la API) y test/ (Testing Library)
apps/desktop | mobile    todavía vacías
docs/                    mdBook: plan, prompts, ADRs, conceptos, catálogos, aprendizaje, bitácora; plantillas/ (formatos para las pruebas reales)
  src/desarrollo/        cómo desarrollar: entorno/ (instalación, servicios, base de datos con pgAdmin), flujo/ (Claude Code, ramas y commits), convenciones (ADR-0021)
  src/casos/             casos de uso simulados por categoría (ADR-0020) y procedimiento de pruebas con cargas reales
  src/bitacora/          un archivo por tema (AAAA-MM-DD-tema.md) e índice README.md
.claude/skills/          comandos de Claude Code del proyecto
.claude/agents/          subagentes del proyecto (investigador-logistico)
docker-compose.yml       PostgreSQL (y la API con --profile api)
engine/baseline/          ocupación de cada instancia BR por fecha, para comparar versiones del algoritmo
scripts/contratos/        render-examples.mjs: dibuja equipo.svg en cada ejemplo
scripts/banco/            convert-br.mjs: convierte las instancias BR de docs/datos/br/ en fixtures
scripts/servicios/        levantar y detener el entorno de desarrollo (.ps1/.cmd Windows, .sh/.command macOS/Linux)
.vscode/tasks.json       tareas "Levantar servicios" (Ctrl+Shift+B) y "Detener servicios"
.github/workflows/       ci.yml (revisión de cada cambio) y release.yml (publicación con etiqueta vX.Y.Z)
```

## Comandos

```bash
cp .env.example .env                  # una vez; en desarrollo sin contraseña (ADR-0024)
docker compose --profile api up -d --build   # grupo cargo-3d: PostgreSQL (127.0.0.1:5433) + API
docker compose --profile api down     # apagar el grupo (el volumen se conserva)
docker compose up -d db               # solo PostgreSQL, para trabajar con go run
scripts/servicios/levantar.ps1 | .sh  # PostgreSQL + go run en un paso (Ctrl+Shift+B en VS Code); detener.ps1 | .sh apaga
go run ./backend/cmd/api              # API en http://localhost:8090/health
pnpm dev                              # web en http://localhost:5173, con la API levantada (reenvía /api a API_PORT)
pnpm --filter @cargo-3d/viewer-3d example   # visor 3D con los ejemplos del contrato, sin API (http://localhost:5174)
go test -count=1 ./backend/...        # pruebas; sin -count=1, Go puede dar "ok (cached)" aunque cambien fixtures o contratos (están fuera del módulo)
go vet ./backend/...                  # revisión estática
# Fuzzing de la geometría (capítulo 08 de la guía): UN objetivo por corrida; cambia -fuzztime según el tiempo que tengas.
# Un caso que falla se guarda en backend/internal/engine/testdata/fuzz/ y se sube a git (regresión).
go test ./backend/internal/engine -run '^$' -fuzz '^FuzzIntersectsIsSymmetric$' -fuzztime 1m
go test ./backend/internal/engine -run '^$' -fuzz '^FuzzBoxIntersectsItselfOnlyWithVolume$' -fuzztime 1m
go test ./backend/internal/engine -run '^$' -fuzz '^FuzzContainedInIsTransitive$' -fuzztime 1m
go test ./backend/internal/engine -run '^$' -fuzz '^FuzzRotationKeepsVolume$' -fuzztime 1m
go test ./backend/internal/engine -run '^$' -fuzz '^FuzzContactIsBoundedAndExcludesOverlap$' -fuzztime 1m
gofmt -l backend                      # archivos sin formato (debe salir vacío)
go doc ./backend/internal/engine      # documentación de un paquete
docker compose --profile api up --build   # API dentro de Docker
node scripts/contratos/render-examples.mjs  # regenera equipo.svg de cada ejemplo (o pnpm examples:render)
mdbook serve docs --open              # sitio de documentación
pnpm test                             # pruebas de los paquetes de TypeScript (Vitest); revisa contracts/examples/
pnpm bank                             # motor + validador sobre los 45 casos, 1 500 BR y 8 000 entradas al azar (unos 22 s)
go test -run '^$' -bench . -benchmem ./backend/internal/engine   # benchmarks del motor
go run ./backend/cmd/plans -report -random 1   # tiempo y ocupación de casos y BR en build/bank/ (minuto y medio; línea base en engine/baseline/)
pnpm lint                             # revisa los tipos de todos los paquetes
pnpm generate                         # regenera los tipos del motor y de la API; obligatorio al cambiar contracts/ (ADR-0026 y 0030)
pnpm --filter @cargo-3d/ui lint       # revisa los tipos del sistema de diseño
pnpm --filter @cargo-3d/ui build:preview   # compila la vista previa (abrir packages/ui/preview/index.html)
```

## Estado

- **Fase actual:** 2, sprint 2.2 (metaheurística en paralelo). Sprint 2.1 (restricciones del patio) cerrado el 2026-12-26. La fase 1 (prueba de concepto) **terminó el 2026-12-25** con los tres puntos de su criterio. La versión v0.1.0 se publicó el mismo día (release de GitHub e imagen de la API en ghcr.io, ambos públicos). Sprint 1.7 cerrado el 2026-12-25. Sprints 1.4, 1.5 y 1.6 cerrados el 2026-12-24 (el 1.3, el 2026-12-23; el 1.2, el 2026-11-27; el 1.1, el 2026-11-26). Del 1.6 quedó la web: la sesión 1.6.1 dejó `apps/web` con la versión del motor en pantalla (ADR-0031) y la 1.6.2, el visor 3D en `packages/viewer-3d` (ADR-0032). La 1.6.3 dejó la captura de la carga (tabla y pegar desde Excel), la llamada a `POST /plans/optimize` y el plan en 3D con sus métricas (ADR-0033). La 1.6.4 revisa cada plan con el validador en la web y corrigió fallas de accesibilidad y de errores (ADR-0034). Del 1.5 quedaron `POST /plans/optimize` con sus límites (ADR-0029) y los tipos y el cliente de la API (`packages/api-client` y `packages/codegen`, ADR-0030). Del 1.4 quedaron los tipos generados (`packages/types`, ADR-0026), el validador (`validatePlan`, ADR-0027), el banco de pruebas (`pnpm bank`, 9 536 planes sin errores, ADR-0028) y la línea base (cuatro variantes, ocupación media de BR 79,83 %). Diseño del algoritmo en ADR-0025 y `conceptos/puntos-extremos.md`. Servidor con `/health` y `POST /plans/optimize` (puerto 8090); el motor tiene los tipos, la lectura y la validación de la entrada, la geometría de cajas (`Box`, con pruebas de fuzzing) y las candidatas por orientación; el algoritmo de puntos extremos (`Optimize`, con límite de peso; los 36 fixtures de casos dan su resultado); las métricas del plan (`computeMetrics`: ocupación de volumen y de peso, colocadas y no colocadas) salen en el plan. Del 2.1 quedaron las restricciones: la sesión 2.1.1 dejó el diseño de las restricciones (`conceptos/restricciones.md`, ADR-0035) y la 2.1.2, el apoyo mínimo en el motor (interfaz `constraint`, 70 % por omisión) y en el validador; la ocupación media de BR quedó en 76,96 % (`engine/baseline/2026-12-25-br.csv`). La 2.1.3 dejó el apilado en el motor (`stacking.go`: el peso se acumula entre niveles y lo frágil se coloca al final) y en el validador (`TOP_LOAD_EXCEEDED`). La 2.1.4 dejó el orden de descarga (`delivery.go`: por la puerta o, sin ella, por los lados; hasta ocho variantes con paradas y frágiles) y en el validador (`BLOCKS_DELIVERY`). La 2.1.5 dejó el peso por eje (`axles.go`: dos apoyos con su carga máxima y la carga se recorre hacia la puerta) y en el validador (`AXLE_OVERLOADED`); los límites de la NOM-012 se calculan fuera del motor. La 2.1.5b dejó el margen de sobredimensión solo para la pieza `indivisible`, centrada si es más ancha que el tramo (ADR-0036), y en el validador (`OVERHANG_NOT_ALLOWED`). La 2.1.6 dejó los equipos con varios tramos (hasta tres, uno detrás de otro, con cada pieza completa en uno; ADR-0037) en el motor, el validador y los ejemplos.
- **Nivel de comentarios Go:** medio desde la sesión 2.1.2 (cada función dice qué hace y por qué; dentro, solo lo que no es obvio; los conceptos nuevos se explican completos; no se reescribe lo anterior).
- **Contrato del motor:** `contracts/engine.schema.json` v0.3.0, 33 ejemplos válidos y 22 inválidos en `contracts/examples/` (ADR-0015, 0016, 0017 y 0037).
  Escrito con datos sintéticos; catálogo canónico en `contracts/equipment.json` (26 equipos, cada uno con su ejemplo o la razón de no tenerlo) y `equipo.svg` en cada ejemplo.
- **Datos:** no hay cargas reales; se usan los 32 casos simulados de `docs/src/casos/` (ADR-0020), convertidos en 45 fixtures
  en `engine/fixtures/casos/` (sesión 1.1.5). Las pruebas con cargas reales empiezan con la v0.2.0 (P-022).
- **Siguiente paso:** sesión 2.2.1 (diseño de la metaheurística, sin código; P-041, P-070, P-075, P-080, P-088, P-091, P-092, P-096 y P-102). La demo publicada (1.7.2) pasó a la sesión 2.6.1 el 2026-12-25: hasta entonces se trabaja solo en local (P-068).
- **Sistema de diseño:** base lista en `packages/ui` (2026-11-21, fuera del plan); conectado a `apps/web` en la sesión 1.6.1; colores de piezas en la 1.6.2; campos y tabla en la 1.6.3 (solo en código, P-055).
- **Pendientes:** registro completo en `docs/src/pendientes.md` (P-001 a P-106). El de Benjamín más urgente:
  P-095 (cerrar la prueba del otro planeador antes del 2027-01-02) y
  P-022 (empresa para las pruebas reales, v0.2.0). Para la 2.6.1 están agendados P-048, P-064, P-065 y P-068.
- **Última sesión:** 2026-12-26, fuera del plan (maquetas de Voxa e ideas de mejora, P-096 a P-106). Antes, el mismo día: análisis de la competencia, fuera del plan (P-092 a P-095). Antes, el mismo día: sesión 2.1.7 (cierre del sprint 2.1). Antes, el mismo día: sesión 2.1.6 (equipos con varios tramos). Antes: 2026-12-25, sesión 2.1.5b (carga indivisible y centrada). Antes, el mismo día: sesión 2.1.5 (peso por eje). Antes, el mismo día: sesión 2.1.4 (orden de descarga). Antes, el mismo día: sesión 2.1.3 (apilado). Antes, el mismo día: sesión 2.1.2 (apoyo mínimo) y, fuera del plan, las pruebas de Go sin caché. Antes, el mismo día: sesión 2.1.1 (diseño de las restricciones). Antes, el mismo día: sesión 1.7.4 (versión v0.1.0 publicada). Antes, el mismo día: sesión 1.7.3 (cierre del sprint 1.7 y de la fase 1). Antes, el mismo día: sesión 1.7.2 (la demo publicada pasó al sprint 2.6; no cambió código). Antes, el mismo día: sesión 1.7.1b (la API y la web listas para publicarse: tope de cálculos, puerto ocupado, fuentes propias y visor aparte). Antes, el mismo día: sesión 1.7.1 (build de la web en la CI y en la publicación). Antes: 2026-12-24, sesión 1.6.4 (validador en la web y revisión) y cierre del sprint 1.6. Antes, el mismo día: sesión 1.6.3 (captura de la carga y cálculo), sesión 1.6.2 (paquete del visor 3D), sesión 1.6.1 (estructura de la web), sesión 1.5.4 (capítulo de HTTP y JSON) y cierre del sprint 1.5, sesión 1.5.3 (tipos y cliente de la API), sesión 1.5.2 (implementación del endpoint), sesión 1.5.1 (contrato del endpoint), sesión 1.4.5 (capítulos de interfaces y benchmarks) y cierre del sprint 1.4. Antes, el mismo día: sesión 1.4.4 (benchmarks y línea base), sesión 1.4.3 (banco de pruebas y corrección del motor con piezas no apilables). Antes: 2026-12-23, sesión 1.4.2 (reglas del validador y contrato 0.2.0); el mismo día: sesión 1.4.1 (paquete del validador y tipos generados) y cierre del sprint 1.3 (sesión 1.3.5), tras la sesión 1.3.4 (métricas del plan; sección 2.1 de la guía). Antes, el mismo día: sesión 1.3.3 (`Optimize`: colocación por puntos extremos), sesión 1.3.2 (ordenamiento de piezas, capítulo 05b) y sesión 1.3.1 (diseño del algoritmo de puntos extremos, ADR-0025; el prototipo comprobó los 29 fixtures de fase 1). Antes: 2026-11-27, cierre del sprint 1.2 (tras la sesión 1.2.4: capítulo 06, punteros). Antes, el mismo día: sesión 1.2.3 (fuzzing); el 2026-11-26: sesiones 1.1.2 a 1.2.2, ADR-0022, 0023 y 0024.
