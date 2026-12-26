# Changelog

Todos los cambios relevantes del proyecto. Formato basado en
[Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/); versiones con [SemVer](https://semver.org/lang/es/).
Cada versión liberada en `main` lleva su etiqueta de git (ADR-0012).

## [Sin publicar]

### Agregado
- Propuesta de diseño de todas las pantallas e ideas de mejora, en dos maquetas navegables fuera del repositorio. Sin aprobar;
  las decisiones abiertas están en los pendientes P-096 a P-106.
- Equipos con varios tramos: escalonada, doble caída, cama baja y RGN, con hasta tres pisos a distinta altura, uno detrás de
  otro, y un ejemplo de cada uno. Cada pieza queda completa en un tramo. La web todavía no permite elegirlos.
- Peso por eje: con los dos apoyos del equipo (`axleSupports`), ninguno carga más que su máximo; si hace falta, el motor recorre
  la carga completa hacia la puerta. El plan dice cuánto carga cada apoyo (`axleLoads`) y la pieza que no puede ir queda fuera con
  `AXLE_LIMIT_EXCEEDED` (contrato del motor 0.3.0). El validador lo revisa con `AXLE_OVERLOADED`. La web todavía no captura los
  apoyos. El catálogo guarda la posición del perno rey donde hay ficha.
- Orden de descarga: con `deliverySequence`, la carga de cada parada sale sin mover la de las siguientes, por la puerta o,
  sin ella, por los lados. La pieza que no se puede colocar así queda fuera con `DELIVERY_ORDER_BLOCKED` (contrato del
  motor 0.3.0) y el validador lo revisa con `BLOCKS_DELIVERY`. La web todavía no captura la parada. Con paradas, las cargas
  grandes tardan más y algunas pasan de los 10 segundos de la API.
- Diseño de las restricciones del patio (apoyo, apilado, orden de descarga y peso por eje): concepto y ADR-0035. El motor
  ya aplica las cuatro.
- Apilado: ninguna pieza carga encima más de lo que aguanta (`maxLoadOnTopKg`), contando todos los niveles, y lo frágil
  queda arriba. El validador lo revisa con `TOP_LOAD_EXCEEDED`.
- Apoyo mínimo: ninguna pieza queda con menos del 70 % de su base apoyada, o del porcentaje que diga `minSupportPercent`
  (contrato del motor 0.3.0, API 0.4.0). El validador lo revisa con `INSUFFICIENT_SUPPORT`.

### Cambiado
- Un equipo con puerta y más de un tramo se rechaza.
- Una carga con `overhang` que no marque sus piezas como `indivisible` ya no usa el margen: las que no caben salen con
  `EXCEEDS_DIMENSIONS`.
- Una entrada con `schemaVersion` 0.2.0 ya no se acepta: ahora es 0.3.0.
- Con el apoyo mínimo, la ocupación media de las cargas académicas BR baja de 79,83 a 76,96 %.
- La web explica «no queda un hueco donde se pueda apoyar o apilar» donde decía «ya no hay espacio».
- Las pruebas de Go se corren con `-count=1`: sin él se podía repetir un resultado guardado aunque cambiaran los fixtures
  o los contratos.
- Los comandos para publicar una versión van unidos con `&&`: si un paso falla, no se etiqueta ni se sube nada más.

### Corregido
- Una pieza angosta podía quedar completa dentro del margen de sobredimensión, en el aire, a un lado de la plataforma.

## [0.1.0] - 2026-12-25

Primera versión: la prueba de concepto (fase 1). Corre solo en local; todavía no hay una dirección pública.

**Qué se puede hacer**

- Elegir un equipo del catálogo (contenedores marítimos, cajas secas y plataformas), capturar las piezas o pegarlas desde
  una hoja de cálculo y calcular el plan.
- Ver el plan en 3D, girarlo y consultar cuántas piezas entraron, cuáles no y por qué, y la ocupación de volumen y peso.
- Saber si el plan tiene errores: un validador independiente del motor lo revisa antes de mostrarlo.

El motor respeta las medidas del equipo y de su puerta, el peso máximo, los giros permitidos y las piezas que no se pueden
apilar. En 1 500 cargas académicas (BR1 a BR15) ocupa en promedio el 79,83 % del volumen.

**Qué falta: no uses un plan para cargar sin revisarlo antes**

- El motor no revisa el peso por eje, el orden de descarga, cuánto peso aguanta cada pieza encima ni qué parte de la base
  queda apoyada: le basta con algo de contacto (sprint 2.1).
- No se guardan cargas ni hay cuentas de usuario; las piezas no se pueden mover a mano en el 3D (fase 2).
- La web no captura equipos con medidas propias ni el margen de carga sobredimensionada. De los 26 equipos del catálogo, 4
  no se pueden elegir porque ninguna fuente publica sus medidas.
- Las pruebas usan casos simulados, no cargas reales.

**Versiones:** 0.1.0 es la del producto. El motor y su contrato van en la 0.2.0, y la API en la 0.3.0; cada uno lleva su
propio número. La imagen de Docker trae solo la API, sin la web.

### Agregado
- La API calcula a la vez un plan por núcleo; si no hay lugar en 2 s responde 503 `SERVER_BUSY` (API 0.3.0, `API_MAX_CONCURRENT`, sesión 1.7.1b).
- La CI y la publicación de versiones compilan la web: si no empaqueta, el cambio queda en rojo y no se publica (sesión 1.7.1).
- Fase 1 (prueba de concepto) terminada: un caso simulado se acomoda y se muestra en menos de 2 segundos, y el validador no encuentra errores en el banco de pruebas.
- Sprint 1.7 cerrado: la CI revisa Go, la imagen de Docker, TypeScript, la web y el banco de pruebas en cada cambio.
- Sprint 1.6 cerrado: la web captura una carga, la calcula y muestra el plan en 3D, revisado por el validador.
- En la web: cada plan pasa por el validador; si tiene errores se avisa que no se use y se puede descargar un reporte (sesión 1.6.4, ADR-0034).
- En la web: elegir equipo, capturar piezas o pegarlas desde Excel, calcular el plan y verlo en 3D con sus métricas; los errores se marcan en su celda (sesión 1.6.3, ADR-0033).
- Sistema de diseño: campos de texto y de selección, casilla y tabla.
- Visor 3D (`@cargo-3d/viewer-3d`): equipo y piezas con color por tipo, etiqueta con id, peso y medidas, girar, acercar y vistas fijas, con su página de ejemplo (sesión 1.6.2, ADR-0032).
- Sistema de diseño: 8 colores para las piezas del visor (`--piece-1` a `--piece-8`).
- Primera pantalla web (`apps/web`): muestra la versión del motor que responde la API y avisa si no hay conexión; se levanta con `pnpm dev` (sesión 1.6.1, ADR-0031).
- Sprint 1.5 cerrado: `POST /plans/optimize` con sus límites, y tipos y cliente de TypeScript generados desde el contrato.
- Guía de Go: capítulo 10, HTTP con la librería estándar y JSON (sesión 1.5.4).
- Cliente de la API para TypeScript (`@cargo-3d/api-client`) y tipos generados desde `openapi.yaml`; `pnpm generate` regenera todos los tipos y `pnpm test` avisa si no están al día (sesión 1.5.3, ADR-0030).
- `POST /plans/optimize`: la API recibe una carga y devuelve su plan, con topes de tamaño, unidades y tiempo configurables (sesión 1.5.2).
- Contrato de `POST /plans/optimize` (API 0.2.0): recibe la entrada del motor y devuelve el plan, con sus errores 400, 413, 500 y 504 (sesión 1.5.1, ADR-0029).
- Sprint 1.4 cerrado: validador independiente, banco de pruebas de 9 536 planes sin errores y línea base (ocupación media de 79,83 % en BR1 a BR15).
- Guía de Go: capítulo 07 (interfaces) y parte 2 del capítulo 08 (benchmarks y línea base) (sesión 1.4.5).
- Benchmarks del motor y línea base de ocupación y tiempo de los casos y BR1 a BR15 (`go run ./backend/cmd/plans -report`, `engine/baseline/`) (sesión 1.4.4).
- Banco de pruebas, `pnpm bank`: el motor acomoda los 36 casos, las 1 500 instancias académicas BR1 a BR15 (`engine/fixtures/br/`) y 8 000 entradas al azar, y el validador revisa cada plan. Corre en la CI y antes de publicar, junto con los tipos y las pruebas de TypeScript (sesión 1.4.3, ADR-0028).
- Validador independiente de planes, `validatePlan`: aplica el contrato y revisa traslapes, apoyo, tramo y margen, puerta, peso, cuentas, motivos y métricas, y regresa todos los problemas (sesión 1.4.2, ADR-0027).
- Tipos de TypeScript generados desde el contrato del motor (`@cargo-3d/types`) y estructura del validador independiente (`@cargo-3d/validator`), con pruebas en Vitest (sesión 1.4.1, ADR-0026).
- Sprint 1.3 cerrado: primer algoritmo del motor (puntos extremos) con ordenamiento de piezas, límite de peso y métricas del plan; los 36 fixtures de casos dan su resultado esperado (ADR-0025).
- Métricas del plan: `Optimize` llena `LoadPlan.Metrics` (colocadas, no colocadas, sobredimensionadas, peso y volumen cargados y las ocupaciones de volumen y de peso como fracciones); CS-001 coincide con la cuenta a mano. Sección 2.1 del capítulo 02 de la guía de Go sobre fracciones (sesión 1.3.4).
- `Optimize`, el primer algoritmo del motor: colocación por puntos extremos, límite de peso y revisión de que ninguna unidad se pierda; los 36 fixtures de casos dan su resultado esperado. Capítulos 05 y 05b de la guía de Go ampliados (sesión 1.3.3, ADR-0025).
- Ordenamiento de piezas en el motor: expansión de cantidades en unidades y tres estrategias intercambiables (volumen, área de base y peso) con desempate determinista por id y número de unidad; capítulo 05b de la guía de Go sobre funciones como valores (sesión 1.3.2).
- Diseño del algoritmo de puntos extremos: concepto `puntos-extremos.md` con dibujos y un ejemplo a mano de 3 piezas, y ADR-0025 (dos pasadas deterministas, criterio fondo-abajo-izquierda y «no apilable» desde la fase 1); comprobado con un prototipo contra los 29 fixtures de fase 1 (sesión 1.3.1).
- Sprint 1.2 cerrado: geometría de cajas, candidatas por orientación, fuzzing de la geometría y capítulos 05, 06 y 08 (parte 1) de la guía de Go.
- Capítulo 06 de la guía de Go (punteros) con la revisión de los punteros y las copias del motor; no hubo cambios de código (sesión 1.2.4).
- Fuzzing de la geometría: cinco propiedades con `go test -fuzz` (simetría de `Intersects`, caja consigo misma, transitividad de `ContainedIn`, volumen al girar y límites de `Contact`), `MaxGeometryMM` y `Box.InRange` para los límites de la geometría y la parte 1 del capítulo 08 de la guía de Go (sesión 1.2.3).
- Candidatas por orientación en el motor: `CargoItem.Candidates` da las orientaciones permitidas que caben en un punto, sin repetidas (piezas cúbicas), y `Section.Box()` la caja del tramo; capítulo 05 de la guía de Go (sesión 1.2.2).
- Geometría de cajas en el motor: `Box` con `Intersects`, `ContainedIn` y `Contact`, 46 casos límite y el concepto `geometria.md` con dibujos (sesión 1.2.1).
- Sprint 1.1 cerrado: contrato, tipos, lectura y validación de la entrada del motor, fixtures de los casos y capítulos 02 a 04 de la guía.
- 36 fixtures de 26 casos simulados en `engine/fixtures/casos/`, cada uno con su `.expect.json`, y una prueba que los valida con `DecodeInput` y revisa que sus cuentas y sus motivos de dimensión, puerta y peso cuadren con la entrada (sesión 1.1.5).
- Lectura y validación de la entrada del motor: `DecodeInput` y `EngineInput.Validate`, con errores por categoría y la ruta de cada campo, que juntan todos los problemas; rechazan `null`, llaves repetidas y campos obligatorios que faltan (sesión 1.1.4, ADR-0023).
- Capítulo de aprendizaje `04-errores-como-valores.md` y una prueba que compara los tipos y los rangos del motor con `contracts/engine.schema.json`.
- Tipos de salida del motor `Placement`, `LoadPlan`, `UnplacedItem` y `Metrics`; orientaciones con `RotatedDimensions` y `Orientations`; y pruebas que pasan los 27 ejemplos de salida de JSON a Go y de regreso y revisan sus medidas contra la orientación (sesión 1.1.3).
- Capítulo de aprendizaje `03-metodos-y-receptores.md`; `sistema-coordenadas.md` dice ahora dónde vive cada concepto en el código.
- Tipos del motor `EngineInput`, `Container`, `Section`, `Overhang`, `Door`, `CargoItem` y `Orientation` en `backend/internal/engine`, con `Volume()`, `Margin()` e `IsStackable()`, y una prueba que pasa los 27 ejemplos de entrada de JSON a Go y de regreso (sesión 1.1.2).
- Capítulo de aprendizaje `02-structs-y-tipos.md` y ADR-0022: la guía y los comentarios explican Go solo con Go.
- Sección `docs/src/desarrollo/` (ADR-0021): instalación del entorno, servicios, conexión a PostgreSQL con pgAdmin y psql (`entorno/base-de-datos.md`) y guía de ramas, commits y versiones (`flujo/ramas-y-commits.md`).
- Capítulo de aprendizaje `docs/src/aprendizaje/go/01b-modulos-e-imports.md`: por qué los imports `github.com/...` se leen del disco.
- Casos de uso simulados en `docs/src/casos/` (29 casos por categoría, incluida carga sobredimensionada con permiso de la NOM-040) y procedimiento de pruebas con cargas reales
  para la v0.2.0 (ADR-0020).
- Equipos personalizados por empresa: plantilla por clase y versiones de cada equipo (ADR-0019, se construye en la fase 2).
- Imagen `equipo.svg` en cada ejemplo de `contracts/examples/`, generada con `pnpm examples:render`.
- Catálogo canónico de equipos `contracts/equipment.json` (26 equipos, con el ejemplo de cada uno en `examples`) y su página
  `docs/src/catalogos/equipos.md`.
- Índice de la bitácora (`docs/src/bitacora/README.md`).
- Sistema oficial de Voxa v5: diálogo, aviso, barra masiva, botón `danger`, estado en vivo y tres tokens.
- Conceptos: sistema de coordenadas, y equipos y normas (Tablas A-2 y B-2 de la NOM-012 leídas del DOF).
- Formatos para levantar datos en el patio (`docs/plantillas/patio/`) y sesión 2.1.6 (equipos con varios tramos).
- Registro de pendientes `docs/src/pendientes.md` (id `P-NNN`, quién, cuándo y cómo retomarlo): `/cerrar-sesion`
  lo actualiza en cada cierre y `/iniciar-sesion` y `/sesion` lo consultan.
- Contrato del motor `contracts/engine.schema.json`: entrada y salida con milímetros y kilogramos enteros, tramos del
  equipo, puerta opcional, orientaciones, motivos de piezas no colocadas y margen de carga sobredimensionada (OOG).
  27 ejemplos válidos y 17 inválidos en `contracts/examples/`.
- ADR-0015 (geometría del contrato), ADR-0016 (qué rechaza el motor y qué reporta) y ADR-0017 (carga
  sobredimensionada y open top).
- Sistema de diseño Voxa (ADR-0014) en `packages/ui` (`@cargo-3d/ui`): tokens en claro y oscuro con
  `light-dark()` y Tailwind CSS v4 (`tokens.css`, fuente única de verdad), componentes `vx-` (`components.css`),
  logo Vóxel en SVG (componente `Logo` y 6 archivos), íconos con Lucide (`Icon`, `appIcons`) y componentes
  React de presentación: `Button`, `StatusBadge`, `FilterChip`, `ConfirmDialog`, `Toast`/`Toaster` y
  `BulkActionBar`. Vista previa en `packages/ui/preview/`.
- Documentación del sistema de diseño (`docs/src/ux/sistema-diseno.md`) y reglas de diseño en `CLAUDE.md`.
- Estructura del monorepo (Go workspace, pnpm workspaces, Turborepo).
- Backend en Go 1.27 (motor y API en un binario, ADR-0002): servidor con `GET /health`, apagado ordenado y pruebas.
- Docker: `docker-compose.yml` (PostgreSQL 19, API con perfil), `backend/Dockerfile` multi-etapa
  (`golang:1.27` → `distroless/static-debian13`), `.env.example`.
- Contratos en `contracts/` (OpenAPI) y `engine/fixtures/`.
- `CLAUDE.md` con el contexto y las reglas del proyecto, incluidas las reglas para limpiar Docker después de probar.
- Documentación (mdBook): introducción, convenciones, conceptos, ADR 0001–0013,
  guía de Go, plan de trabajo y bitácora.
- ADR-0007: dónde vive el código de PostgreSQL (`backend/internal/store`).
- ADR-0011: versiones de todas las tecnologías (Node.js 26 LTS, pnpm 12, Turborepo 2.11, …).
- ADR-0012: todo se trabaja directo en `develop` (sin ramas de trabajo ni pull requests); `main` solo recibe versiones.
- Docker Compose con nombre de proyecto fijo (`cargo-3d`: un solo grupo con `db` y `api`), sin reinicio automático,
  `.dockerignore` más estricto y scripts `db:down`, `docker:api`, `docker:clean`.
- `scripts/servicios/levantar` y `detener` (Windows y macOS/Linux) y tareas de VS Code: PostgreSQL en Docker
  y la API con `go run` en un solo paso.
- PostgreSQL con ICU `es-MX` para ordenar texto en español.
- PostgreSQL de Docker en el puerto 5433 de la computadora, para no chocar con un PostgreSQL instalado en el sistema.
- Plan: instrucciones de Docker con un solo comando y un solo grupo `cargo-3d`.
- Soporte de desarrollo en Windows, macOS y Linux: `.gitattributes` (LF para todos), guía de instalación por
  sistema en el plan e imagen Docker para `linux/amd64` y `linux/arm64` (compilación cruzada de Go).
- ADR-0013 y GitHub Actions: `ci.yml` (flujo de ramas, `gofmt`, `go vet`, `go test -race`, build de la imagen)
  y `release.yml` (imagen en ghcr.io y GitHub Release con notas del CHANGELOG al subir `vX.Y.Z`).
- Biblioteca de prompts por sesión para las fases 1 a 3 (`docs/src/prompts.md`), con puntos de control y cierre
  en cada sprint y bloque, publicación de versiones (v0.1.0, v0.2.0, v1.0.0) y prompts de apoyo.
- `docs/datos/` fuera de git (datos de clientes) y fixtures reales anonimizados.
- Skills de Claude Code del proyecto en `.claude/skills/` (iniciar-sesion, sesion, cerrar-sesion, revisar, explicar, nuevo-adr, cambiar-contrato, cerrar-sprint, buscador).
- Guía del flujo de trabajo con Claude Code (`docs/src/desarrollo/flujo/claude-code.md`).

### Cambiado
- La demo publicada pasa al sprint 2.6 y la fase 1 se cierra trabajando en local: el criterio de menos de 2 s se mide desde un celular por wifi.
- La web abre con 113 kB de JavaScript en lugar de 364 (comprimidos): el visor 3D se descarga al calcular (sesión 1.7.1b).
- Las fuentes del sistema de diseño las sirve la propia app; ya no dependen de Google ni de internet.
- Los mensajes del validador cuentan las unidades desde 1, como el visor 3D.
- La web dice «servidor» en lugar de «API».
- La API escucha en el puerto 8090 de la computadora en lugar del 8080 (`API_PORT`).
- `Optimize` recibe un `context` y se detiene al cancelarse o acabarse el tiempo.
- El motor prueba cuatro variantes en lugar de dos (también por área de base): la ocupación media en BR1 a BR15 sube de 79,22 a 79,83 %. Con muchas piezas iguales o cuando todo cabe tarda menos que antes; con 1 000 piezas todas distintas tarda el doble, 2 s (sesión 1.4.4).
- **Contrato del motor 0.2.0:** las colocaciones tienen medidas y coordenadas máximas; el motor rechaza entradas con `schemaVersion` 0.1.0.
- Los ejemplos del contrato se revisan con `pnpm test`.
- El límite de peso pasa de la sesión 1.3.4 a la 1.3.3, porque 7 fixtures de fase 1 lo esperan; la 1.3.4 queda con las métricas.
- PostgreSQL de desarrollo sin contraseña (`trust`, solo en `127.0.0.1`); producción siempre con contraseña (ADR-0024).
- CS-010 (módulo ancho solo `LWH`) y CS-026 (panel de 2 490 mm de ancho): corregidos al convertirlos en fixtures.
- Regla 6 de `CLAUDE.md`, skill `/explicar` y guía de Go (capítulos 00, 01 y 01b): se explica Go solo con Go, sin comparaciones con otros lenguajes (ADR-0022).
- La bitácora es un archivo por tema (`AAAA-MM-DD-tema.md`), agrupada por mes en el sitio.
- Las cargas reales del plan se sustituyen por casos simulados hasta la v0.2.0; el sprint 2.6 pasa a ser de pruebas
  con cargas reales.
- Ejemplos del contrato corregidos con fuente (reefers serie Hapag, cajas refrigeradas Alzper, chasis 1 219 mm).

### Corregido
- La API ya no arranca en un puerto que otro programa atiende; antes, en macOS, quedaban los dos encendidos sin aviso.
- Una falla al dibujar el plan ya no deja la página en blanco ni borra lo capturado.
- La web ya no dice «Conectado» cuando el cálculo no llega al servidor.
- Una entrada con miles de tramos ya no pide memoria en proporción al cuadrado, y los errores de lectura del JSON salen en español y con su campo (sesión 1.5.2).
- El motor ya no coloca una pieza no apilable justo debajo de otra ya colocada, que quedaba apoyada en ella (sesión 1.4.3).
- README principal: describía el proyecto como si siguiera en el sprint 1.1.
- Guía de instalación: se quitó la sección de pgAdmin repetida y se agregaron `pnpm install`, `pnpm test` y `pnpm lint`.
- Cuatro ejemplos tenían una descripción de más de 200 caracteres, que el esquema no permite.
